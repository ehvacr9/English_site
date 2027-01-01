"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");
const oxford = "https://www.oxfordlearnersdictionaries.com/definition/english/";
const oxfordSearch = "https://www.oxfordlearnersdictionaries.com/search/english/?q=";
const longman = "https://www.ldoceonline.com/dictionary/";
const longmanClock = longman + "one-o-clock-two-o-clock-etc";
const longmanSearch = "https://www.ldoceonline.com/search/english/direct/?q=";
const proxy = "https://proxy.cors.dev/";
const webster = "https://www.merriam-webster.com/dictionary/";
const collins = proxy + "https://dict.youdao.com/jsonapi?";

function collinsGroup(headword, ...senses) {
  return { headword, entries: { entry: senses.map(([pos, tran, ...examples]) => ({
    tran_entry: [{
      pos_entry: { pos }, tran,
      exam_sents: { sent: examples.map(eng_sent => ({ eng_sent, chn_sent: "unused" })) }
    }]
  })) } };
}

const collinsBank = { collins: { collins_entries: [
  collinsGroup("bank", ["V-T", "to deposit money", "We bank online."],
    ["N-COUNT", "A <b>bank</b> holds money.", "...a bank.", "My bank is open."]),
  collinsGroup("bank", ["N-COUNT", "the edge of a river", "I walked along the bank."])
] } };

function websterEntry(id, word, pos, text, example = "", extra = "") {
  return `<div class="entry-word-section-container" id="dictionary-entry-${id}">
    <div class="entry-header"><h1 class="hword">${word}</h1><h2 class="parts-of-speech">${pos}</h2></div>
    <div class="vg"><div class="sense"><span class="dt"><span class="dtText"><strong>: </strong>${text}</span>
      <div class="sub-content-thread"><span class="ex-sent">${example}</span></div>${extra}
    </span></div></div>
  </div>`;
}

const websterBank = `<link rel="canonical" href="${webster}bank">` +
  websterEntry(1, "bank", "noun (1)", "land along a river", "We stood on the <em>bank</em>.") +
  websterEntry(2, "bank", "verb (1)", "to deposit money", "We bank here.") +
  websterEntry(3, "bank", "noun (2)", "a company that lends money", "My bank opens at nine.");

function oxfordResponse(slug, headword, pos, senses) {
  return `
    <link rel="canonical" href="${oxford + slug}">
    <div class="entry" id="${slug}">
      <div class="webtop"><h1 class="headword">${headword}</h1><span class="pos">${pos}</span></div>
      <ol class="senses_multiple">${senses.map(([heading, definition, sentence]) => `
        <span class="shcut-g"><h2 class="shcut">${heading}</h2>
          <li class="sense"><span class="sensetop"><span class="def">${definition}</span></span>
            <ul class="examples"><li><span class="x">${sentence}</span></li></ul>
          </li>
        </span>`).join("")}</ol>
    </div>`;
}

const oxfordBank = oxfordResponse("bank_1", "bank", "noun", [
  ["of a river", "the edge of a waterway", "We walked along the <b>bank</b>."],
  ["for money", "a financial institution", "I called the bank."]
]);

const bank = {
  word: "bank", pos: ["noun", "verb"],
  definition: [
    { pos: "verb", text: "to keep money", example: [{ text: "We bank online." }] },
    { pos: "noun", text: "a financial institution", example: [
      { text: "Near the bank" }, { text: "A banker arrived." },
      { text: "The bank is closed.", translation: "unused" }
    ] },
    { pos: "noun", text: "the side of a river", example: [{ text: "We sat on the bank." }] }
  ]
};

async function openDeck(t, words, accents = ["en-US", "en-GB"]) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, offline: true });
  await context.route(/^https?:/, route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: "text/plain", body: "test" }) : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(({ words, accents }) => {
    // Keep the site's actual entries, definitions and links, in a short fixed deck.
    let vocabulary;
    Object.defineProperty(window, "vocabulary", {
      get: () => vocabulary,
      set(value) {
        vocabulary = value;
        value.lists.all = words.map((word) => value.lists.all.find((entry) => entry.word === word));
        Math.random = () => 0.999999;
      }
    });
    window.calls = [];
    window.latest = {};
    window.fetch = (url, options) => new Promise((resolve) => {
      const host = new URL(url.replace("https://proxy.cors.dev/", "")).hostname;
      const name = { "www.ldoceonline.com": "longman", "www.oxfordlearnersdictionaries.com": "oxford",
        "dictionary-api.eliaschen.dev": "cambridge", "dict.youdao.com": "collins",
        "www.merriam-webster.com": "webster" }[host];
      window.latest[name] = { url, signal: options.signal, credentials: options.credentials, resolve };
      window.calls.push(url);
    });
    // Do not rely on the voices installed on the machine running the tests.
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
    Object.defineProperty(window, "speechSynthesis", { value: accents && {
      getVoices: () => accents.map(lang => ({ lang })),
      speak(utterance) {
        window.lastUtterance = utterance;
        window.spoken = [utterance.text, utterance.lang];
        utterance.onstart();
      },
      cancel() { window.lastUtterance?.onerror(); }
    } });
    window.clips = [];
    window.Audio = class {
      constructor(src) {
        this.src = src;
        this.plays = 0;
        clips.push(this);
      }
      play() { this.plays++; return Promise.resolve(); }
      pause() { this.paused = true; }
      removeAttribute(key) { delete this[key]; }
      load() {}
    };
  }, { words, accents });
  await page.goto(pathToFileURL(join(__dirname, "..", "flashcards.html")).href);
  const click = (selector) => page.locator(selector).evaluate((element) => element.click());
  const next = () => click("#next-card");
  const previous = () => click("#previous-card");
  const respond = (provider, data, status = 200, headers = {}) => page.evaluate(([name, body, code, extra]) => {
    const type = ["cambridge", "collins"].includes(name) ? "application/json;charset=utf-8" : "text/html;charset=UTF-8";
    latest[name].resolve({
      status: code, ok: code === 200, headers: new Headers({ "Content-Type": type, ...extra }),
      json: async () => body, text: async () => body
    });
  }, [provider, data, status, headers]);
  const quotes = () => page.locator("#card-quotes blockquote span").allTextContents();
  const oxfordLookup = page.locator('#card-lookups a[href*="oxfordlearnersdictionaries.com"]');
  return { page, click, next, previous, respond, quotes, oxfordLookup, errors };
}

test("speech uses the exact installed accent or plays the requested online word and example", async (t) => {
  const { page, click, respond, errors } = await openDeck(t, ["o’clock"], ["en-AU", "en_US"]);
  const sentence = "It’s seven o'clock & time for dinner.";
  await respond("oxford", oxfordResponse("o-clock", "o’clock", "adverb", [["", "the exact hour", sentence]]));
  await click("#play-word");
  assert.deepEqual(await page.evaluate(() => spoken), ["o'clock", "en-US"]);
  assert.equal(await page.evaluate(() => lastUtterance.voice.lang), "en_US");
  await click('input[value="en-GB"]');
  assert.equal(await page.evaluate(() => clips.length), 0);
  await click("#play-word");
  const base = "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=";
  assert.equal(await page.evaluate(() => clips[0].src), base + "en-GB&q=o%27clock");
  await page.evaluate(() => { clips[0].onplaying(); clips[0].onended(); });
  await click("#replay-audio");
  assert.deepEqual(await page.evaluate(() => clips.map(clip => clip.plays)), [2]);
  await click(".example-audio");
  assert.equal(await page.evaluate(() => clips[0].paused), true);
  const example = new URL(await page.evaluate(() => clips[1].src));
  assert.equal(example.searchParams.get("tl"), "en-GB");
  assert.equal(example.searchParams.get("q"), sentence);
  assert.equal(await page.locator('meta[name="referrer"]').getAttribute("content"), "no-referrer");
  await click('input[value="en-US"]');
  assert.equal(await page.evaluate(() => clips[1].paused), true);
  await click(".example-audio");
  assert.deepEqual(await page.evaluate(() => spoken), [sentence, "en-US"]);
  await page.evaluate(() => lastUtterance.onerror());
  assert.equal(await page.evaluate(() => new URL(clips[2].src).searchParams.get("tl")), "en-US");
  assert.deepEqual(errors, []);
});

test("speech works without Web Speech, cancels stale loads and reports failures without switching accents", async (t) => {
  const { page, click, next, errors } = await openDeck(t, ["o’clock", "soil"], null);
  const status = page.locator("#speech-status");
  await page.clock.install();
  assert.equal(await page.locator(".audio-button:disabled, .speech-settings input:disabled").count(), 0);
  await click("#play-word");
  assert.equal(await page.evaluate(() => new URL(clips[0].src).searchParams.get("tl")), "en-US");
  await click('input[value="en-GB"]');
  await click("#play-word");
  await page.evaluate(() => clips[0].onerror());
  assert.equal(await status.textContent(), "");
  await page.clock.fastForward(400);
  assert.match(await status.textContent(), /載入英式/);
  await page.clock.fastForward(8000);
  assert.match(await status.textContent(), /英式語音暫時無法播放/);
  assert.equal(await page.evaluate(() => clips[1].paused), true);
  await click("#play-word");
  await page.evaluate(() => clips[2].onerror());
  assert.match(await status.textContent(), /英式語音暫時無法播放/);
  await click("#play-word");
  await next();
  await page.evaluate(() => { clips[3].onerror(); clips[3].onended(); });
  assert.equal(await status.textContent(), "");
  assert.equal(await page.evaluate(() => clips.length === 4 && clips.every(clip => clip.paused)), true);
  assert.deepEqual(errors, []);
});

test("speech rechecks late voices and recovers if a matching device voice never starts", async (t) => {
  const { page, click, errors } = await openDeck(t, ["soil"], []);
  await page.clock.install();
  await click('input[value="en-GB"]');
  await click("#play-word");
  assert.equal(await page.evaluate(() => clips.length), 1);
  await page.evaluate(() => {
    speechSynthesis.getVoices = () => [{ lang: "en-GB" }, { lang: "en-GB", localService: true }];
    speechSynthesis.speak = utterance => { window.pendingSpeech = utterance; };
  });
  await click("#replay-audio");
  assert.equal(await page.evaluate(() => pendingSpeech.voice.localService), true);
  await page.clock.fastForward(4100);
  assert.equal(await page.evaluate(() => new URL(clips[1].src).searchParams.get("tl")), "en-GB");
  await page.evaluate(() => { pendingSpeech.onerror(); clips[1].onplaying(); });
  await page.clock.fastForward(9000);
  assert.equal(await page.evaluate(() => clips.length), 2);
  assert.equal(await page.locator("#speech-status").textContent(), "");
  assert.deepEqual(errors, []);
});

test("lookup preserves English text, addresses, pronunciation and existing source links", async (t) => {
  const { page, respond, quotes, errors } = await openDeck(t, ["bank (money)"]);
  const definition = "A financial institution for IT in May. Visit https://example.org/path?q=bank, www.example.org or info@example.org.";
  const sentence = "I can’t visit the bank at five o'clock — I'll try a well-known café.";
  await respond("cambridge", { word: "bank", definition: [
    { pos: "noun", text: definition, example: [{ text: sentence }] }
  ] });
  assert.equal(await page.locator("h2#card-word").textContent(), "bank (money)");
  const meaning = page.locator("#card-definitions dd");
  assert.equal(await meaning.textContent(), definition);
  assert.deepEqual(await quotes(), [sentence]);
  assert.deepEqual(await meaning.locator(".lookup-word").allTextContents(),
    ["A", "financial", "institution", "for", "IT", "in", "May", "Visit", "or"]);
  assert.equal(await page.locator("a .lookup-word, button .lookup-word, dt .lookup-word, h3 .lookup-word").count(), 0);
  const example = page.locator("blockquote");
  const links = page.locator("#lookup-links a");
  const before = await page.evaluate(() => calls.length);
  for (const [container, value, encoded, oxfordSlug, longmanSlug] of [
    [meaning, "May", "May", "may_3", "may"], [meaning, "IT", "IT", "it_2", "it"],
    [example, "can’t", "can%27t"], [example, "o'clock", "o%27clock", "o-clock", "o-clock"],
    [example, "I'll", "I%27ll"],
    [example, "well-known", "well-known"], [example, "café", "caf%C3%A9"]
  ]) {
    const button = container.getByRole("button", { name: value, exact: true });
    await button.click();
    assert.equal(await page.locator("#lookup-term").textContent(), value);
    const urls = await links.evaluateAll(nodes => nodes.map(node => node.href));
    assert.deepEqual(urls, [
      oxfordSlug ? oxford + oxfordSlug : oxfordSearch + encoded,
      "https://dictionary.cambridge.org/search/english/direct/?q=" + encoded,
      longmanSlug ? longman + longmanSlug : longmanSearch + encoded,
      "https://www.collinsdictionary.com/dictionary/english/" + encoded,
      "https://www.merriam-webster.com/dictionary/" + encoded
    ]);
    await page.keyboard.press("Escape");
    assert(await button.evaluate(el => el === document.activeElement));
  }
  assert.equal(await page.evaluate(() => calls.length), before);
  await page.locator(".example-audio").click();
  assert.deepEqual(await page.evaluate(() => spoken), [sentence, "en-US"]);
  const source = page.locator("#card-quotes a");
  assert.equal(await source.getAttribute("href"), "https://dictionary.cambridge.org/dictionary/english/bank");
  assert.equal(await source.getAttribute("target"), "_blank");
  assert.deepEqual(errors, []);
});

test("lookup uses the card's Oxford sense and Longman's entry without confusing annotations or word forms", async (t) => {
  const cases = [
    ["bear (animal)", "bear", "bear_2", "bear"], ["bear (deal with)", "bear", "bear_1", "bear"],
    ["lie2 (tell a lie)", "lie", "lie2_1", "lie"], ["May", "May", "may_3", "may"],
    ["may", "may", "may_1", "may"], ["IT", "IT", "it_2", "it"], ["it", "it", "it_1", "it"],
    ["March", "March", "march_3", "march"], ["o’clock", "o’clock", "o-clock", "o-clock"],
    ["a, an", "an", "an_1", "an"], ["advert", "advert", null, "advert"], ["soil", "soil", "soil_1", "soil"]
  ];
  const { page, next, respond, errors } = await openDeck(t, cases.map(row => row[0]));
  const links = page.locator("#lookup-links a");
  const check = async (button, oxfordUrl, longmanUrl) => {
    await button.click();
    assert.equal(await links.nth(0).getAttribute("href"), oxfordUrl);
    assert.equal(await links.nth(2).getAttribute("href"), longmanUrl);
    await page.keyboard.press("Escape");
  };
  for (const [i, [card, term, ox, ld]] of cases.entries()) {
    if (i) await next();
    for (const provider of ["oxford", "longman", "collins", "webster"]) await respond(provider, null, 404);
    await respond("cambridge", card === "soil" ? { word: "soil", definition: [
      { pos: "noun", text: "Earth for growing plants in boxes. See stories, days, arms and maths." }
    ] } : null);
    const heading = page.locator("#card-word");
    assert.equal(await heading.textContent(), card.replace(", ", " / "));
    const buttons = heading.getByRole("button", { name: term, exact: true });
    await check(buttons.first(), ox ? oxford + ox : oxfordSearch + term, longman + ld);
    if (card === "lie2 (tell a lie)") {
      await check(buttons.nth(1), oxfordSearch + "lie", longman + "lie");
    }
    if (card === "bear (animal)") {
      await check(heading.getByRole("button", { name: "animal" }), oxford + "animal_1", longman + "animal");
    }
    if (card === "o’clock") {
      assert.equal(await page.locator('#card-lookups a[href*="ldoceonline"]').getAttribute("href"), longman + ld);
      assert.equal(await page.evaluate(() => latest.longman.url), longmanClock);
    }
  }
  for (const [word, singular] of [["plants", "plant"], ["boxes", "box"], ["stories", "story"], ["days", "day"]]) {
    await check(page.locator("#card-definitions").getByRole("button", { name: word, exact: true }),
      oxfordSearch + word, longman + singular);
  }
  const definition = page.locator("#card-definitions");
  await check(definition.getByRole("button", { name: "arms" }), oxford + "arms", longmanSearch + "arms");
  await check(definition.getByRole("button", { name: "maths" }), oxford + "maths", longman + "maths");
  assert.deepEqual(errors, []);
});

test("lookup supports keyboard focus, five independent new tabs and the original citation", async (t) => {
  const { page, errors } = await openDeck(t, ["ability"]);
  const trigger = page.getByRole("heading", { level: 2 }).getByRole("button", { name: "ability" });
  const panel = page.getByRole("dialog", { name: "查詢 ability" });
  const links = panel.getByRole("link");
  await trigger.focus();
  await page.keyboard.press("Enter");
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  assert.equal(await panel.isVisible(), true);
  assert.deepEqual(await links.allTextContents(), ["Oxford Learner's Dictionaries", "Cambridge Dictionary",
    "Longman Dictionary", "Collins Dictionary", "Merriam-Webster Dictionary"]);
  const focused = locator => locator.evaluate(el => el === document.activeElement);
  assert(await focused(links.first()));
  await page.keyboard.press("ArrowDown");
  assert(await focused(links.nth(1)));
  await page.keyboard.press("Tab");
  assert(await focused(links.nth(2)));
  await page.keyboard.press("Escape");
  assert(await focused(trigger));
  assert(await trigger.evaluate(el => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await page.keyboard.press("Space");
  await page.locator("#lookup-close").click();
  assert(await focused(trigger));
  await trigger.click();
  await page.locator(".flashcard-toolbar").click({ position: { x: 5, y: 8 } });
  assert.equal(await panel.isVisible(), false);

  const originalURL = page.url();
  const verifyTab = async link => {
    const expected = await link.getAttribute("href");
    const opened = page.context().waitForEvent("page", { timeout: 5000 });
    await link.click();
    const tab = await opened;
    await tab.waitForLoadState("domcontentloaded");
    assert.equal(tab.url(), expected);
    assert.equal(await tab.evaluate(() => window.opener), null);
    await tab.close();
    assert.equal(page.url(), originalURL);
    assert.equal(await panel.isVisible(), false);
  };
  for (let i = 0; i < 5; i++) {
    await trigger.click();
    const link = links.nth(i);
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    await verifyTab(link);
  }
  await verifyTab(page.locator("#card-quotes a").first());
  assert.deepEqual(errors, []);
});

test("lookup stays within the viewport, follows moving words and closes on card changes", async (t) => {
  const { page, next, previous, respond, errors } = await openDeck(t, ["ability", "ice cream"]);
  const panel = page.locator("#word-lookup");
  const button = page.locator("blockquote .lookup-word").first();
  const checkBounds = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const rect = await panel.boundingBox();
    const viewport = page.viewportSize();
    assert(rect && rect.x >= 0 && rect.y >= 0);
    assert(rect.x + rect.width <= viewport.width + 1 && rect.y + rect.height <= viewport.height + 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  };
  for (const [width, height] of [[320, 640], [390, 844], [430, 900], [740, 340], [1366, 900]]) {
    await page.setViewportSize({ width, height });
    await button.evaluate(el => el.scrollIntoView({ block: "center" }));
    await button.click();
    await checkBounds();
    await page.evaluate(() => window.scrollBy(0, 40));
    await checkBounds();
    await page.setViewportSize({ width: width + 10, height: height + 5 });
    await checkBounds();
    await page.keyboard.press("Escape");
  }
  await button.click();
  await next();
  assert.equal(await panel.isVisible(), false);
  for (const name of ["oxford", "cambridge", "longman", "collins", "webster"]) await respond(name, null, 404);
  await page.locator("#card-word .lookup-word").click();
  const links = panel.getByRole("link");
  assert.equal(await links.nth(0).getAttribute("href"), oxford + "ice-cream");
  assert.equal(await links.nth(2).getAttribute("href"), longman + "ice-cream");
  assert.equal(await links.nth(1).getAttribute("href"), "https://dictionary.cambridge.org/search/english/direct/?q=ice%20cream");
  assert.equal(await links.nth(3).getAttribute("href"), "https://www.collinsdictionary.com/dictionary/english/ice-cream");
  assert.equal(await links.nth(4).getAttribute("href"), webster + "ice%20cream");
  await previous();
  assert.equal(await panel.isVisible(), false);
  assert.deepEqual(errors, []);
});

test("flashcards match dictionary examples, preserve links and cancel stale lookups", async (t) => {
  const { page, click, next, previous, respond, quotes, oxfordLookup, errors } =
    await openDeck(t, ["bank (money)", "bank (river)", "study", "ice cream", "ability"]);
  const lookup = page.locator('#card-links a[href^="https://dictionary.cambridge.org/"]');
  const headings = () => page.locator("#card-links h3:visible").evaluateAll(nodes => nodes.map(n => n.id));
  assert.equal(await page.locator("#card-definition, #definition-heading, #definition-pos, .flashcard-definition").count(), 0);
  assert.equal(await page.locator(".flashcard-audio + #card-links #definitions-heading").count(), 1);
  assert.deepEqual(await headings(), ["lookups-heading"]);
  assert.equal(await lookup.count(), 1);
  assert.equal(await oxfordLookup.count(), 1);
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "bank_1");
  assert.equal(await page.evaluate(() => latest.oxford.credentials), "omit");
  const query = new URL(await page.evaluate(() => latest.collins.url));
  assert(query.href.startsWith(collins));
  assert.equal(query.searchParams.get("q"), "bank");
  assert.deepEqual(JSON.parse(query.searchParams.get("dicts")).dicts, [["collins"]]);
  assert.equal(await page.evaluate(() => latest.cambridge.url), "https://dictionary-api.eliaschen.dev/api/dictionary/en/bank");
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">bank</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">money</span><span class="EXAMPLE">Our bank opens early.</span></div></div>');
  await respond("cambridge", bank);
  await page.waitForFunction(() => document.querySelectorAll("blockquote").length === 2);
  assert.deepEqual(await quotes(), ["The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.locator("blockquote").first().getAttribute("cite"),
    "https://dictionary.cambridge.org/dictionary/english/bank");
  await respond("collins", collinsBank);
  await respond("oxford", oxfordBank);
  assert.equal(await page.evaluate(() => latest.webster.url), proxy + webster + "bank");
  await respond("webster", websterBank);
  const moneyQuotes = ["I called the bank.", "The bank is closed.", "Our bank opens early.", "My bank is open.", "My bank opens at nine."];
  const definitions = () => page.locator("#card-definitions .dictionary-definition").allTextContents();
  const moneyDefinitions = ["a financial institution", "a financial institution", "money", "A bank holds money.", "a company that lends money"];
  assert.deepEqual(await definitions(), moneyDefinitions);
  assert.deepEqual(await quotes(), moneyQuotes);
  assert.deepEqual(await headings(), ["definitions-heading", "examples-heading"]);
  const names = ["Oxford", "Cambridge", "Longman", "Collins", "Merriam-Webster"];
  assert.deepEqual(await page.locator("#card-definitions dt").allTextContents(), names);
  assert.deepEqual(await page.locator("#card-quotes a").allTextContents(), names.map(name => name + " ↗"));
  assert.equal(await page.locator("#card-quotes .dictionary-definition, #card-definitions blockquote, #card-definitions .example-audio").count(), 0);
  assert.ok(await page.evaluate(() => document.querySelector("#card-definitions").getBoundingClientRect().bottom <=
    document.querySelector("#examples-heading").getBoundingClientRect().top));
  const collinsQuote = page.locator('.dictionary-example:has(a[href*="www.collinsdictionary.com"]) blockquote');
  assert.equal(await collinsQuote.getAttribute("cite"), "https://dict.youdao.com/w/eng/bank/#collinsResult");
  assert.equal(await page.locator("#collins-source").getAttribute("href"), await collinsQuote.getAttribute("cite"));
  assert.equal(await page.locator("blockquote").first().getAttribute("cite"), oxford + "bank_1");
  await click('input[value="en-GB"]');
  await click(".dictionary-example:first-child .example-audio");
  assert.deepEqual(await page.evaluate(() => window.spoken), ["I called the bank.", "en-GB"]);
  await click(".dictionary-example:nth-child(2) .example-audio");
  assert.deepEqual(await page.evaluate(() => window.spoken), ["The bank is closed.", "en-GB"]);
  await click('.dictionary-example:has(a[href*="www.collinsdictionary.com"]) .example-audio');
  assert.deepEqual(await page.evaluate(() => window.spoken), ["My bank is open.", "en-GB"]);
  await click('.dictionary-example:has(a[href*="www.merriam-webster.com"]) .example-audio');
  assert.deepEqual(await page.evaluate(() => window.spoken), ["My bank opens at nine.", "en-GB"]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

  await next();
  await respond("collins", collinsBank);
  await respond("oxford", oxfordBank);
  await respond("cambridge", bank);
  await respond("longman", "", 503);
  await respond("webster", websterBank);
  assert.deepEqual(await definitions(), ["the edge of a waterway", "the side of a river", "the edge of a river", "land along a river"]);
  assert.deepEqual(await headings(), ["definitions-heading", "examples-heading", "lookups-heading"]);
  await page.waitForSelector("#card-quotes blockquote");
  assert.deepEqual(await quotes(), ["We walked along the bank.", "We sat on the bank.", "I walked along the bank.", "We stood on the bank."]);
  assert.equal(await page.locator("blockquote b").count(), 0);
  await previous();
  assert.deepEqual(await quotes(), moneyQuotes);
  assert.equal(await collinsQuote.getAttribute("cite"), "https://dict.youdao.com/w/eng/bank/#collinsResult");
  assert.deepEqual(await definitions(), moneyDefinitions);
  assert.equal(await page.evaluate(() => calls.length), 10);

  await next(); // Retry only the failed Longman lookup.
  assert.equal(await page.evaluate(() => calls.length), 11);
  await page.evaluate(() => { window.retry = latest.longman; });
  await next();
  assert.equal(await page.evaluate(() => retry.signal.aborted), true);
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "study_1");
  await respond("oxford", oxfordResponse("study_1", "study", "verb", [
    ["research", "a detailed critical inspection", "They study together."]
  ]));
  await respond("cambridge", { word: "study", definition: [
    { pos: "verb", text: "a detailed critical inspection", example: [{ text: "I study math." }] },
    { pos: "noun", text: "a quiet room", example: [{ text: "My study is upstairs." }] },
    { pos: "noun", text: "a detailed critical inspection", example: [{ text: "A study of plants" }] }
  ] });
  await respond("longman", "", 429);
  assert.deepEqual(await quotes(), []);
  assert.deepEqual(await headings(), ["definitions-heading", "lookups-heading"]);
  assert.equal(await lookup.count(), 1);
  assert.equal(await oxfordLookup.count(), 2);

  await next();
  assert.equal(await page.evaluate(() => latest.cambridge.url.split("/").pop()), "ice-cream");
  assert.equal(await page.evaluate(() => new URL(latest.collins.url).searchParams.get("q")), "ice cream");
  assert.equal(await page.locator("#collins-source").getAttribute("href"), "https://dict.youdao.com/w/eng/ice%20cream/#collinsResult");
  assert.equal(await page.evaluate(() => latest.webster.url), proxy + webster + "ice%20cream");
  await page.evaluate(() => { window.iceRequests = latest; window.latest = {}; });
  await next();
  // Even a fully offline card should request live definitions for the five saved examples.
  const saved = await quotes();
  assert.equal(saved.length, 5);
  assert.equal(await page.locator("#card-links a").count(), 5);
  assert.deepEqual(await headings(), ["examples-heading"]);
  assert.equal(await page.evaluate(() => calls.length), 26);
  assert.equal(await page.evaluate(() => Object.values(iceRequests).every((call) => call.signal.aborted)), true);
  await page.evaluate(() => { window.abilityRequests = latest; window.latest = iceRequests; });
  await respond("oxford", oxfordResponse("ice-cream", "ice cream", "noun", [
    ["dessert", "frozen dessert", "I like ice cream."]
  ]));
  await respond("cambridge", { word: "ice cream", definition: [
    { pos: "noun", text: "a frozen dessert", example: [{ text: "I like ice cream." }] }
  ] });
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("ice cream", ["N-MASS", "a frozen dessert", "I like ice cream."])
  ] } });
  await respond("webster", `<link rel="canonical" href="${webster}ice-cream">` +
    websterEntry(1, "ice cream", "noun", "a frozen dessert", "I like ice cream."));
  assert.deepEqual(await definitions(), []);
  await page.evaluate(() => { window.latest = abilityRequests; });
  await respond("webster", `<link rel="canonical" href="${webster}ability">` +
    websterEntry(1, "ability", "noun", "a skill or power", "He has ability."));
  assert.deepEqual(await definitions(), ["a skill or power"]);
  assert.deepEqual(await headings(), ["definitions-heading", "examples-heading"]);
  assert.deepEqual(await quotes(), saved);
  assert.equal(await page.locator("#card-links a").count(), 5);
  assert.equal(await page.locator("#review-controls,#card-status,.flashcard-summary,#mark-again,#mark-remembered").count(), 0);
  await click("#restart-session");
  assert.equal(await page.locator("#card-word").innerText(), "bank (money)");
  assert.deepEqual(errors, []);
});

function longmanClockPage(senses, pos = "") {
  return `<link rel="canonical" href="${longmanClock}">
    <span class="ldoceEntry Entry">
      <span class="Head"><span class="HWD">one o'clock/two o’clock etc</span>${pos}</span>
      ${senses.map(([def, sentence]) => `<span class="Sense"><span class="DEF">${def}</span>
        <span class="EXAMPLE"><span class="speaker">&nbsp;</span>${sentence}</span>
        <span class="Hint"><span class="EXAMPLE">The hint says five o'clock.</span></span>
      </span>`).join("")}
      <span class="Tail"><a class="crossRef" href="/dictionary/o-clock"><span class="REFHWD">o’clock</span></a></span>
    </span>`;
}

test("o’clock matches the time adverb, preserves apostrophes and cites the verified Longman phrase", async (t) => {
  const { page, next, previous, respond, quotes, errors } = await openDeck(t, ["o’clock", "soil"]);
  const sentence = "The train leaves at seven o’clock.";
  const other = "It’s nearly 8 o'clock.";
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "o-clock");
  assert.equal(await page.evaluate(() => latest.longman.url), longmanClock);
  await respond("oxford", oxfordResponse("o-clock", "o‘clock", "adverb", [
    ["direction", "a position on a dial", "Look at three o'clock."],
    ["", "used when telling the time", sentence]
  ]));
  await respond("longman", longmanClockPage([
    ["a position relative to a person", "The hill is at eleven o'clock."],
    ["at the <b>exact</b> hour", other]
  ]));
  assert.deepEqual(await page.locator("#card-definitions dd").allTextContents(),
    ["used when telling the time", "at the exact hour"]);
  assert.deepEqual(await quotes(), [sentence, other]);
  const citations = () => page.locator("#card-quotes a").evaluateAll(nodes =>
    nodes.map(a => [a.href, a.parentElement.querySelector("blockquote").cite]));
  const expected = [oxford + "o-clock", longmanClock].map(url => [url, url]);
  assert.deepEqual(await citations(), expected);
  assert.equal(await page.locator("#card-lookups a").count(), 3);
  assert.equal(await page.evaluate(() => calls.length), 5);
  await page.locator(".example-audio").nth(1).click();
  assert.deepEqual(await page.evaluate(() => spoken), [other, "en-US"]);
  await page.locator("#card-quotes").getByRole("button", { name: "o'clock", exact: true }).click();
  assert.equal(await page.locator("#lookup-links a").nth(2).getAttribute("href"), longman + "o-clock");
  await page.keyboard.press("Escape");
  await next();
  await previous();
  assert.deepEqual(await quotes(), [sentence, other]);
  assert.deepEqual(await citations(), expected);
  assert.equal(await page.evaluate(() => calls.filter(url => url.includes("o-clock")).length), 2);
  assert.deepEqual(errors, []);
});

test("o’clock filters figurative uses and keeps only complete time examples across providers", async (t) => {
  const { page, respond, quotes, errors } = await openDeck(t, ["o’clock"]);
  await respond("cambridge", { word: "o’clock", definition: [
    { pos: "noun", text: "the exact hour", example: [{ text: "It is six o'clock." }] },
    { pos: "adverb", text: "a suitable time for an activity", example: [{ text: "It's coffee o'clock." }] },
    { pos: "adv.", text: "used to say the time", example: [
      { text: "It's coffee o'clock." }, { text: "It’s almost twelve o＇clock." }
    ] }
  ] });
  await respond("collins", { collins: { collins_entries: [collinsGroup("oʼclock",
    ["ADV", "Use it to say what time it is. …點鐘", "Meet me at two o'clock."])] } });
  await respond("webster", `<link rel="canonical" href="${webster}o%27clock">` +
    websterEntry(1, "o'clock", "adverb", "on the hour", "three o'clock"));
  assert.deepEqual(await page.locator("#card-definitions dd").allTextContents(),
    ["used to say the time", "Use it to say what time it is.", "on the hour"]);
  assert.deepEqual(await quotes(), ["It’s almost twelve o＇clock.", "Meet me at two o'clock."]);
  assert.equal(await page.locator('#card-lookups a[href*="merriam-webster"]').count(), 1);
  await page.locator("#card-quotes").getByRole("button", { name: "o＇clock", exact: true }).click();
  assert.equal(await page.locator("#lookup-links a").nth(0).getAttribute("href"), oxford + "o-clock");
  assert.equal(await page.locator("#lookup-links a").nth(2).getAttribute("href"), longman + "o-clock");
  assert.deepEqual(errors, []);
});

test("o’clock rejects a mismatched phrase or POS and keeps lookup links for missing examples", async (t) => {
  const { page, next, previous, respond, quotes, errors } = await openDeck(t, ["o’clock", "soil"]);
  const phrase = longmanClockPage([["the exact hour", "It is six o'clock."]]);
  const wrong = [
    phrase.replace(longmanClock, longman + "clock"),
    phrase.replace("one o'clock/two o’clock etc", "around the clock"),
    phrase.replace("/dictionary/o-clock", "/dictionary/clock"),
    longmanClockPage([["the exact hour", "It is six o'clock."]], '<span class="POS">noun</span>'),
    longmanClockPage([["a direction on a map", "It is six o'clock."]])
  ];
  for (const html of wrong) {
    await respond("oxford", oxfordResponse("o-clock", "o'clock", "noun", [["", "the exact hour", "It is six o'clock."]]));
    await respond("longman", html);
    assert.equal(await page.locator("#card-definitions dd").count(), 0);
    assert.deepEqual(await quotes(), []);
    assert.equal(await page.locator("#card-lookups a").count(), 5);
    await next();
    await previous();
  }
  await respond("oxford", oxfordResponse("o-clock", "oʼclock", "adverb", [
    ["", "used when telling the time", "at eight o'clock"],
    ["", "a direction", "Look at nine o'clock."]
  ]));
  await respond("longman", longmanClockPage([["the exact hour", "It is six."], ["a direction", "Look at nine o'clock."]]));
  assert.equal(await page.locator("#card-definitions dd").count(), 2);
  assert.deepEqual(await quotes(), []);
  assert.equal(await page.locator("#card-lookups a").count(), 5);
  assert.equal(await page.locator('#card-lookups a[href*="ldoceonline"]').getAttribute("href"), longman + "o-clock");
  assert.deepEqual(errors, []);
});

test("single-sense examples accept inflected verbs and keep extra links next to complete results", async t => {
  const { page, respond, quotes } = await openDeck(t, ["play"]);
  const def = "participate in games or sport";
  await respond("webster", `<link rel="canonical" href="${webster}play">` +
    websterEntry(1, "play", "verb", def) +
    '<div id="examples"><div class="in-sentences"><span class="ex-sent no-aq">They played chess.</span></div></div>');
  await respond("longman", `<div class="ldoceEntry"><b class="HWD">play</b><i class="POS">verb</i>
    <div class="Sense"><span class="DEF">${def}</span></div>
    <div class="Tail"><div class="ColloBox"><div class="Collocate">
    <span class="EXAMPLE">She plays tennis.</span></div></div></div></div>`);
  await respond("cambridge", { word: "play", definition: [{ pos: "verb", text: def,
    example: [{ text: "The player won." }, { text: "“We are playing cards.”" }] }] });
  assert.deepEqual(await quotes(), ["“We are playing cards.”", "She plays tennis.", "They played chess."]);
  const slug = await page.evaluate(() => latest.oxford.url.split("/").pop());
  await respond("oxford", oxfordResponse(slug, "play", "verb", [["", def, "They play chess."]]));
  await respond("collins", { collins: { collins_entries: [collinsGroup("play", ["V", def, "We play cards."])] } });
  assert.equal((await quotes()).length, 5);
  assert.equal(await page.locator("#card-lookups a").count(), 0);
  assert.ok(await page.locator(".alternate-links a").count());
});

test("beer only uses supplementary examples with evidence of the brewed drink", async t => {
  const { respond, quotes, page, errors } = await openDeck(t, ["beer"]);
  const def = "an alcoholic drink made with barley";
  await respond("longman", `<div class="ldoceEntry"><b class="HWD">beer</b><i class="POS">noun</i>
    <div class="Sense"><span class="DEF">${def}</span><span class="EXAMPLE">a pint of beer</span></div>
    <div class="Tail"><div class="ColloBox"><div class="Collocate">
    <span class="EXAMPLE">They serve alcohol-free draft beer.</span>
    <span class="EXAMPLE">This inn serves draught beer.</span></div></div></div></div>`);
  await respond("webster", `<link rel="canonical" href="${webster}beer">` +
    websterEntry(1, "beer", "noun", def) +
    `<div id="examples"><div class="on-web"><span class="ex-sent no-aq">We brew beer.</span></div>
    <div class="in-sentences"><span class="ex-sent no-aq">We brew ginger beer.</span>
    <span class="ex-sent no-aq">They brew their own beer.</span></div></div>`);
  assert.deepEqual(await quotes(), ["This inn serves draught beer.", "They brew their own beer."]);
  assert.equal(await page.locator("#card-lookups a").count(), 3);
  assert.deepEqual(errors, []);
});

test("beer keeps links for incorrect parts of speech or unrelated examples", async t => {
  const { respond, quotes, page } = await openDeck(t, ["beer"]);
  await respond("longman", '<div class="ldoceEntry"><b class="HWD">beer</b><i class="POS">verb</i>' +
    '<div class="Sense"><span class="DEF">an alcoholic drink made with barley</span></div></div>');
  await respond("webster", `<link rel="canonical" href="${webster}beer">` +
    websterEntry(1, "beer", "noun", "an alcoholic beverage made with hops") +
    websterEntry(2, "beer", "noun", "a non-alcoholic drink", "We sell root beer.") +
    '<div id="examples"><div class="in-sentences"><span class="ex-sent no-aq">They brew birch beer.</span></div></div>');
  assert.equal(await page.locator("#card-definitions dd").count(), 1);
  assert.deepEqual(await quotes(), []);
  assert.equal(await page.locator("#card-lookups a").count(), 5);
});

test("soil uses the growing medium in all five dictionaries, with only same-sense examples", async (t) => {
  const { page, respond, quotes, oxfordLookup, errors } = await openDeck(t, ["soil"]);
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "soil_1");
  await respond("webster", '<link rel="canonical" href="' + webster + 'soil">' +
    websterEntry(1, "soil", "verb (1)", "to stain with earth", "The boots soil the floor.") +
    websterEntry(2, "soil", "noun (1)", "an unclean stain", "Remove the soil from the fabric.") +
    websterEntry(3, "soil", "noun (2)", "the upper layer of earth supporting plants", "fertile soil") +
    websterEntry(4, "soil", "noun (2)", "a country", "They stood on foreign soil."));
  await respond("collins", { collins: { collins_entries: [collinsGroup("soil",
    ["V-T", "to cover with earth from plants", "The roots soil the floor."],
    ["N-UNCOUNT", "Earth in which crops grow.", "We tested the soil."])] } });
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">soil</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">a surface layer of earth for plants</span>' +
    '<span class="EXAMPLE">The soil is dry.</span></div></div>');
  await respond("cambridge", { word: "soil", definition: [
    { pos: "noun", text: "a country", example: [{ text: "He returned to his native soil." }] },
    { pos: "noun [U]", text: "ground in which plants grow", example: [{ text: "sandy soil" }] },
    { pos: "noun [C/U]", text: "a layer of earth where plants grow", example: [{ text: "The soil needs water." }] }
  ] });
  await respond("oxford", oxfordResponse("soil_1", "soil", "noun", [
    ["territory", "the land of a country", "It was my first day on foreign soil."],
    ["gardening", "the layer of earth plants grow in", "Mix the soil well."]
  ]));
  assert.deepEqual(await page.locator("#card-definitions dt").allTextContents(),
    ["Oxford", "Cambridge", "Longman", "Collins", "Merriam-Webster"]);
  assert.deepEqual(await page.locator("#card-definitions dd").allTextContents(), [
    "the layer of earth plants grow in", "a layer of earth where plants grow", "a surface layer of earth for plants",
    "Earth in which crops grow.", "the upper layer of earth supporting plants"
  ]);
  assert.deepEqual(await quotes(), ["Mix the soil well.", "The soil needs water.", "The soil is dry.", "We tested the soil."]);
  assert.equal(await oxfordLookup.count(), 0);
  assert.equal(await page.locator("#card-lookups a").getAttribute("href"), webster + "soil");
  assert.deepEqual(errors, []);
});

test("a fixed sense cannot be overridden by unrelated nouns, verbs or examples", async (t) => {
  const { page, next, respond, quotes, errors } = await openDeck(t, ["soil", "plant", "cake"]);
  await respond("oxford", oxfordResponse("soil_1", "soil", "noun", [
    ["country", "a nation's territory", "They visited foreign soil."]
  ]));
  await respond("cambridge", { word: "soil", definition: [
    { pos: "verb", text: "cover plants with earth", example: [{ text: "I soil the plants." }] },
    { pos: "noun", text: "a nation's territory", example: [{ text: "She returned to native soil." }] }
  ] });
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("soil", ["N", "a nation's territory", "The team won on home soil."])
  ] } });
  for (const name of ["webster", "longman"]) await respond(name, "", 404);
  assert.equal(await page.locator("#card-definitions dd").count(), 0);
  assert.equal(await page.locator("#card-lookups a").count(), 5);
  await next();
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "plant_1");
  await respond("cambridge", { word: "plant", definition: [
    { pos: "verb [T]", text: "put roots into soil to grow leaves", example: [{ text: "Please plant these bulbs." }] },
    { pos: "noun", text: "an industrial building", example: [{ text: "The plant closed." }] },
    { pos: "n.", text: "a living thing with roots and leaves", example: [
      { text: "Our plantation is green." }, { text: "These plants need sunshine." }
    ] }
  ] });
  assert.deepEqual(await quotes(), ["These plants need sunshine."]);
  await next();
  await respond("cambridge", { word: "cake", definition: [
    { pos: "noun", text: "a block of soap", example: [{ text: "I bought a cake of soap." }] },
    { pos: "noun", text: "a sweet food containing flour and sugar", example: [{ text: "I love this cake." }] },
    { pos: "noun", text: "a sweet baked food containing flour, sugar and eggs", example: [{ text: "a cake" }] }
  ] });
  assert.deepEqual(await quotes(), ["I love this cake."]);
  assert.equal(await page.locator("#card-definitions dd").innerText(), "a sweet food containing flour and sugar");
  assert.deepEqual(errors, []);
});

test("unmatched first senses require three agreeing dictionaries of the right part of speech", async (t) => {
  const { page, respond, quotes, next, previous, errors } = await openDeck(t, ["monkey", "soil"]);
  await respond("cambridge", { word: "monkey", definition: [
    { pos: "noun", text: "an animal that climbs trees", example: [{ text: "We saw monkeys." }] }
  ] });
  await respond("oxford", oxfordResponse("monkey_1", "monkey", "noun", [
    ["", "an animal that lives in trees", "A monkey jumped."]
  ]));
  await respond("webster", '<link rel="canonical" href="' + webster + 'monkey">' +
    websterEntry(1, "monkey", "verb", "an animal that lives in trees", "Do not monkey around."));
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">monkey</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">a mischievous child</span><span class="EXAMPLE">You little monkey!</span></div></div>');
  assert.deepEqual(await quotes(), []);
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("monkey", ["N-COUNT", "an animal often seen in a tree", "A monkey took the fruit."])
  ] } });
  assert.deepEqual(await page.locator("#card-definitions dt").allTextContents(), ["Oxford", "Cambridge", "Collins"]);
  assert.deepEqual(await quotes(), ["A monkey jumped.", "We saw monkeys.", "A monkey took the fruit."]);
  assert.equal(await page.locator("#card-lookups a").count(), 2);
  await next();
  const before = await page.evaluate(() => calls.length);
  await previous();
  assert.equal(await page.evaluate(() => calls.length), before + 2);
  assert.deepEqual(await quotes(), ["A monkey jumped.", "We saw monkeys.", "A monkey took the fruit."]);
  assert.deepEqual(errors, []);
});

test("two weak matches or a conflict with a confirmed sense keep the lookup links", async (t) => {
  const { page, respond, quotes, next, previous, errors } = await openDeck(t, ["monkey", "horse"]);
  const weakPair = async () => {
    await respond("cambridge", { word: "monkey", definition: [
      { pos: "noun", text: "a mischievous child", example: [{ text: "You little monkey!" }] }
    ] });
    await respond("oxford", oxfordResponse("monkey_1", "monkey", "noun", [
      ["", "a mischievous child", "He is a little monkey."]
    ]));
    await respond("longman", "", 404);
  };
  await weakPair();
  await respond("webster", "", 404);
  await respond("collins", null, 404);
  assert.deepEqual(await quotes(), []);
  assert.equal(await page.locator("#card-lookups a").count(), 5);
  await next();
  // The scientific gloss and the learner dictionaries agree on animal + ride/riding.
  await respond("webster", '<link rel="canonical" href="' + webster + 'horse">' +
    websterEntry(1, "horse", "noun", "a domesticated hoofed animal for riding"));
  await respond("cambridge", { word: "horse", definition: [
    { pos: "noun", text: "an animal that people ride", example: [{ text: "We rode horses." }] }
  ] });
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("horse", ["N-COUNT", "an animal you can ride", "They own a horse."])
  ] } });
  for (const name of ["oxford", "longman"]) await respond(name, "", 404);
  assert.deepEqual(await quotes(), ["We rode horses.", "They own a horse."]);
  assert.equal(await page.locator("#card-definitions dd").count(), 3);
  await previous();
  await weakPair();
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("monkey", ["N-COUNT", "a mischievous child", "What a monkey!"])
  ] } });
  await respond("webster", '<link rel="canonical" href="' + webster + 'monkey">' +
    websterEntry(1, "monkey", "noun", "a primate with a tail", "A monkey climbed the tree."));
  assert.deepEqual(await quotes(), ["A monkey climbed the tree."]);
  assert.equal(await page.locator("#card-lookups a").count(), 4);
  assert.deepEqual(errors, []);
});

test("drawing a card blocks the background only while its own requests are outstanding", async (t) => {
  const { page, previous, respond, errors } = await openDeck(t, ["study", "bank (money)", "ability"]);
  const loading = page.locator("#card-loading");
  const draw = () => page.locator("#next-card").click();
  assert.equal(await loading.isVisible(), false);
  await page.evaluate(() => { window.oldLookup = latest.webster; });
  await draw();
  assert.equal(await loading.isVisible(), true);
  assert.equal(await loading.evaluate(el => el.matches(":modal")), true);
  assert.equal(await page.locator("#flashcard").getAttribute("aria-busy"), "true");
  assert.equal(await page.locator(".loading-spinner").evaluate(el => el.getAnimations().length), 1);
  await page.evaluate(() => oldLookup.resolve({ status: 404, ok: false }));
  await respond("oxford", oxfordBank);
  await respond("cambridge", bank);
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">bank</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">money</span></div></div>');
  await respond("collins", collinsBank);
  assert.equal(await loading.isVisible(), true);
  await respond("webster", websterBank);
  assert.equal(await loading.isVisible(), false);
  assert.equal(await page.locator("#flashcard").getAttribute("aria-busy"), null);
  assert.equal(await page.evaluate(() => document.activeElement.id), "card-word");

  await previous();
  await draw();
  assert.equal(await loading.isVisible(), false);
  assert.equal(await page.locator(".dictionary-definition").count(), 5);
  await draw();
  assert.equal(await loading.isVisible(), true);
  for (const name of ["oxford", "cambridge", "longman", "collins", "webster"]) await respond(name, null, 503);
  assert.equal(await loading.isVisible(), false);
  assert.equal(await page.locator("#card-quotes blockquote").count(), 5);
  assert.deepEqual(errors, []);
});

test("a stalled lookup times out and releases the loading dialog", async (t) => {
  const { page, next, errors } = await openDeck(t, ["study", "bank (money)"]);
  const loading = page.locator("#card-loading");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await next();
  assert.equal(await loading.isVisible(), true);
  assert.equal(await page.locator(".loading-spinner").evaluate(el => el.getAnimations().length), 0);
  await loading.waitFor({ state: "hidden", timeout: 10000 });
  assert.equal(await page.evaluate(() => Object.values(latest).every(call => call.signal.aborted)), true);
  assert.equal(await page.locator("#card-lookups a").count(), 5);
  await page.locator("#previous-card").click();
  assert.equal(await page.locator("#card-word").innerText(), "study");
  assert.deepEqual(errors, []);
});

test("Oxford selects the right official entry or keeps the lookup links", async (t) => {
  const { page, next, respond, quotes, oxfordLookup, errors } =
    await openDeck(t, ["advert", "across", "lie2 (tell a lie)", "bank (river)", "rock (music)", "March"]);
  const request = () => page.evaluate(() => latest.oxford?.url);
  assert.equal(await request(), undefined);
  assert.match(await oxfordLookup.getAttribute("href"), /search\/english\/\?q=advert/);

  await next();
  assert.equal(await request(), proxy + oxford + "across_2");
  await respond("oxford", null, 429);
  assert.equal(await oxfordLookup.count(), 2);

  await next();
  assert.equal(await request(), proxy + oxford + "lie2_1");
  await respond("oxford", oxfordResponse("lie2_1", 'lie<span class="hm">2</span>', "verb", [
    ["position", "to rest horizontally", "I lie down."],
    ["truth", "to say something untrue", "I never lie."]
  ]));
  assert.deepEqual(await quotes(), ["I never lie."]);
  assert.equal(await page.locator("blockquote").getAttribute("cite"), oxford + "lie2_1");
  assert.equal(await oxfordLookup.count(), 2);

  await next();
  await respond("oxford", oxfordResponse("bank_1", "bank", "noun", [
    ["money", "a financial institution", "Our bank is beside the river."],
    ["of a river", "land beside water", "On the bank"]
  ]));
  assert.deepEqual(await quotes(), []);
  assert.equal(await oxfordLookup.getAttribute("href"), oxford + "bank_1");
  assert.equal(await page.locator(".dictionary-definition").innerText(), "land beside water");

  await next();
  const wrongSource = oxfordResponse("rock_1", "rock", "noun", [["music", "popular music", "I like rock."]]);
  await respond("oxford", wrongSource.replace(oxford + "rock_1", oxford + "rock_2"));
  assert.deepEqual(await quotes(), []);
  assert.equal(await oxfordLookup.count(), 1);

  await next();
  assert.equal(await request(), proxy + oxford + "march_3");
  assert.deepEqual(errors, []);
});

test("Oxford and Collins respect their own Retry-After delays and preserve lookup links", async (t) => {
  const { page, next, previous, respond, quotes, oxfordLookup, errors } =
    await openDeck(t, ["bank (money)", "bank (river)"]);
  const requests = (prefix) => page.evaluate((url) => calls.filter(call => call.startsWith(url)).length, prefix);
  await respond("oxford", null, 429, { "Retry-After": "60" });
  await respond("collins", null, 429, { "Retry-After": "120" });
  await next();
  assert.equal(await requests(proxy + oxford), 1);
  assert.equal(await requests(collins), 1);
  await respond("cambridge", bank);
  assert.deepEqual(await quotes(), ["We sat on the bank."]);
  assert.equal(await oxfordLookup.getAttribute("href"), oxford + "bank_1");
  assert.equal(await page.locator('#card-lookups a[href*="www.collinsdictionary.com"]').count(), 1);

  const advanceMinute = () => page.evaluate(() => {
    const later = Date.now() + 61000;
    Date.now = () => later;
  });
  await advanceMinute();
  await previous();
  assert.equal(await requests(proxy + oxford), 2);
  assert.equal(await requests(collins), 1);
  await respond("oxford", oxfordBank);
  assert.deepEqual(await quotes(), ["I called the bank."]);
  await advanceMinute();
  await next();
  assert.equal(await requests(collins), 2);
  await respond("collins", collinsBank);
  assert.deepEqual(await quotes(), ["We sat on the bank.", "I walked along the bank."]);
  assert.deepEqual(errors, []);
});

test("Collins requires a matching headword, POS, definition and complete English example", async (t) => {
  const { page, next, respond, quotes, errors } =
    await openDeck(t, ["study", "rock (music)", "bear (animal)", "kind (caring)", "kind (type)", "ice cream"]);
  const lookup = page.locator('#card-links a[href^="https://www.collinsdictionary.com/"]');
  const expectLookup = async (term) => {
    assert.deepEqual(await quotes(), []);
    assert.equal(await lookup.getAttribute("href"), "https://www.collinsdictionary.com/dictionary/english/" + term);
  };
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("study", ["V-T/V-I", "a detailed critical inspection", "I study daily."],
      ["N-COUNT", "a quiet room", "We met in my study."]),
    collinsGroup("studies", ["N-COUNT", "a detailed critical inspection", "We began a study."])
  ] } });
  await expectLookup("study");
  await next();
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("rock", ["N-COUNT", "a stone", "I picked up a rock."],
      ["N-UNCOUNT", "a style of music", "...a rock concert.", "I play <b>rock</b>.", "I play rock..."]),
  ] } });
  await expectLookup("rock");
  await next();
  await respond("collins", {
    collins: { collins_entries: [collinsGroup("bear", ["N-COUNT", "a wild animal"])] },
    blng_sents_part: { "sentence-pair": [{ sentence: "I saw a bear." }] }
  });
  await expectLookup("bear");
  await next();
  const kind = { collins: { collins_entries: [
    collinsGroup("kind", ["PHRASE", "a type of thing", "I feel kind of tired."],
      ["N-COUNT", "a type or sort", "I like this kind."],
      ["ADJ", "considerate and helpful", "She was very kind to us."])
  ] } };
  await respond("collins", kind);
  assert.deepEqual(await quotes(), ["She was very kind to us."]);
  await next();
  await respond("collins", kind);
  assert.deepEqual(await quotes(), ["I like this kind."]);
  await next();
  await respond("collins", null, 503);
  await expectLookup("ice-cream");
  assert.deepEqual(errors, []);
});

test("Merriam-Webster keeps examples with their own sense and rejects mismatched pages", async (t) => {
  const { page, next, respond, quotes, errors } =
    await openDeck(t, ["bear (deal with)", "bear (animal)", "rock (music)", "kind (type)", "May", "ice cream", "study"]);
  const def = page.locator(".dictionary-definition");
  const link = page.locator('#card-links a[href*="www.merriam-webster.com/"]');
  const serve = (slug, entries) => respond("webster", `<link rel="canonical" href="${webster + slug}">` + entries);
  const bear = websterEntry(1, "bear", "noun", "a large mammal", "A bear cub",
    '<span class="sdsense"><span class="dtText">a trader</span><div class="sub-content-thread">' +
    '<span class="ex-sent">A bear sells stocks.</span></div></span>') +
    websterEntry(2, "bear", "verb (2)", "to <em>endure</em> something difficult", "I cannot bear this heat.") +
    '<section class="examples-on-web"><span class="ex-sent">A bear is nearby.</span></section>';
  await serve("bear", bear);
  assert.deepEqual(await quotes(), ["I cannot bear this heat."]);
  assert.equal(await def.innerText(), "to endure something difficult");
  assert.equal(await page.locator("blockquote").getAttribute("cite"), webster + "bear");
  await next();
  await serve("bear", bear);
  assert.deepEqual(await quotes(), []);
  assert.equal(await def.innerText(), "a large mammal");
  assert.equal(await link.getAttribute("href"), webster + "bear");
  await next();
  await serve("rocky", websterEntry(1, "rock", "noun", "a style of music", "We play rock."));
  assert.equal(await def.count(), 0);
  await next();
  await serve("kind", websterEntry(1, "kind", "adjective", "a type", "They were kind.") +
    websterEntry(2, "kindly", "noun", "a type", "I like this kind."));
  assert.equal(await def.count(), 0);
  await next();
  await serve("may", websterEntry(1, "may", "noun", "a month", "It is May.") +
    websterEntry(2, "May", "noun (2)", "the fifth month", "We arrived in May."));
  assert.equal(await def.innerText(), "the fifth month");
  assert.deepEqual(await quotes(), ["We arrived in May."]);
  await next();
  await serve("ice-cream", websterEntry(1, "ice cream", "noun", "a frozen dessert", "I like ice cream."));
  assert.deepEqual(await quotes(), ["I like ice cream."]);
  await next();
  await serve("study", websterEntry(1, "study", "noun", "a room", "She has a study.") +
    websterEntry(2, "study", "noun", "a detailed critical inspection", "A careful study"));
  assert.equal(await def.innerText(), "a detailed critical inspection");
  assert.deepEqual(await quotes(), []);
  assert.equal(await link.getAttribute("href"), webster + "study");
  assert.deepEqual(errors, []);
});

test("Capitalized terms use their own definitions and retain lookup links on failures", async (t) => {
  const { page, next, respond, quotes, errors } = await openDeck(t, ["May", "March"]);
  assert.equal(await page.evaluate(() => latest.longman.url), "https://www.ldoceonline.com/dictionary/may");
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">may</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">wrong month</span><span class="EXAMPLE">We may go.</span></div></div>' +
    '<div class="ldoceEntry"><span class="HWD">May</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">a month after April</span><span class="EXAMPLE">We may go.</span></div></div>');
  await respond("collins", { collins: { collins_entries: [
    collinsGroup("May", ["N-VAR", "<b>May</b> is a month. 5月", "It is May."])
  ] } });
  await respond("webster", "", 429, { "Retry-After": "60" });
  assert.deepEqual(await page.locator(".dictionary-definition").allTextContents(), ["a month after April", "May is a month."]);
  assert.deepEqual(await quotes(), ["It is May."]);
  await respond("cambridge", { word: "may", definition: [
    { pos: "modal verb", text: "permission", example: [{ text: "May we leave?" }] },
    { pos: "noun", text: "flowers seen in the month of May", example: [{ text: "May flowers bloom." }] },
    { pos: "noun", text: "the fifth month", example: [{ text: "It may rain." }, { text: "We leave in May." }] }
  ] });
  assert.equal(await page.locator(".dictionary-definition").first().innerText(), "the fifth month");
  assert.deepEqual(await quotes(), ["We leave in May.", "It is May."]);
  await next();
  await respond("cambridge", { word: "may", definition: [
    { pos: "noun", text: "the fifth month", example: [{ text: "March is earlier than May." }] }
  ] });
  assert.equal(await page.evaluate(() => calls.filter(url => url.includes("www.merriam-webster.com")).length), 1);
  assert.equal(await page.locator('#card-lookups a[href*="www.merriam-webster.com"]').getAttribute("href"), webster + "March");
  assert.equal(await page.locator(".dictionary-definition").count(), 0);
  assert.deepEqual(errors, []);
});
