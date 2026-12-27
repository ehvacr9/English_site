"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");
const oxford = "https://www.oxfordlearnersdictionaries.com/definition/english/";
const proxy = "https://proxy.cors.dev/";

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

async function openDeck(t, words) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://**", (route) => route.abort());
  await page.addInitScript((words) => {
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
      const name = { "www.ldoceonline.com": "longman", "proxy.cors.dev": "oxford",
        "dictionary-api.eliaschen.dev": "cambridge" }[new URL(url).hostname];
      window.latest[name] = { url, signal: options.signal, credentials: options.credentials, resolve };
      window.calls.push(url);
    });
    speechSynthesis.speak = (utterance) => { window.spoken = [utterance.text, utterance.lang]; };
  }, words);
  await page.goto(pathToFileURL(join(__dirname, "..", "flashcards.html")).href);
  const click = (selector) => page.locator(selector).evaluate((element) => element.click());
  const next = () => click("#next-card");
  const previous = () => click("#previous-card");
  const respond = (provider, data, status = 200, headers = {}) => page.evaluate(([name, body, code, extra]) => {
    const type = name === "cambridge" ? "application/json" : "text/html;charset=UTF-8";
    latest[name].resolve({
      status: code, ok: code === 200, headers: new Headers({ "Content-Type": type, ...extra }),
      json: async () => body, text: async () => body
    });
  }, [provider, data, status, headers]);
  const quotes = () => page.locator("#card-quotes blockquote span").allTextContents();
  const oxfordLookup = page.locator('#card-lookups a[href*="oxfordlearnersdictionaries.com"]');
  return { page, click, next, previous, respond, quotes, oxfordLookup, errors };
}

test("flashcards match dictionary examples, preserve links and cancel stale lookups", async (t) => {
  const { page, click, next, previous, respond, quotes, oxfordLookup, errors } =
    await openDeck(t, ["bank (money)", "bank (river)", "study", "ice cream", "ability"]);
  const lookup = page.locator('#card-lookups a[href^="https://dictionary.cambridge.org/"]');
  assert.equal(await lookup.count(), 1);
  assert.equal(await oxfordLookup.count(), 1);
  assert.equal(await page.evaluate(() => latest.oxford.url), proxy + oxford + "bank_1");
  assert.equal(await page.evaluate(() => latest.oxford.credentials), "omit");
  assert.equal(await page.evaluate(() => latest.cambridge.url), "https://dictionary-api.eliaschen.dev/api/dictionary/en/bank");
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">bank</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">money</span><span class="EXAMPLE">Our bank opens early.</span></div></div>');
  await respond("cambridge", bank);
  await page.waitForFunction(() => document.querySelectorAll("blockquote").length === 2);
  assert.deepEqual(await quotes(), ["The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.locator("blockquote").first().getAttribute("cite"),
    "https://dictionary.cambridge.org/dictionary/english/bank");
  await respond("oxford", oxfordBank);
  assert.deepEqual(await quotes(), ["I called the bank.", "The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.locator("blockquote").first().getAttribute("cite"), oxford + "bank_1");
  await click('input[value="en-GB"]');
  await click(".dictionary-example:first-child button");
  assert.deepEqual(await page.evaluate(() => window.spoken), ["I called the bank.", "en-GB"]);
  await click(".dictionary-example:nth-child(2) button");
  assert.deepEqual(await page.evaluate(() => window.spoken), ["The bank is closed.", "en-GB"]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

  await next();
  await respond("oxford", oxfordBank);
  await respond("cambridge", bank);
  await respond("longman", "", 503);
  await page.waitForSelector("#card-quotes blockquote");
  assert.deepEqual(await quotes(), ["We walked along the bank.", "We sat on the bank."]);
  assert.equal(await page.locator("blockquote b").count(), 0);
  await previous();
  assert.deepEqual(await quotes(), ["I called the bank.", "The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.evaluate(() => calls.length), 6);

  await next(); // Retry only the failed Longman lookup.
  assert.equal(await page.evaluate(() => calls.length), 7);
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
  assert.equal(await lookup.count(), 1);
  assert.equal(await oxfordLookup.count(), 2);

  await next();
  assert.equal(await page.evaluate(() => latest.cambridge.url.split("/").pop()), "ice-cream");
  await next();
  assert.equal(await page.evaluate(() => calls.length), 13);
  assert.equal(await page.evaluate(() => Object.values(latest).every((call) => call.signal.aborted)), true);
  await respond("oxford", oxfordResponse("ice-cream", "ice cream", "noun", [
    ["dessert", "frozen dessert", "I like ice cream."]
  ]));
  await respond("cambridge", { word: "ice cream", definition: [
    { pos: "noun", text: "a frozen dessert", example: [{ text: "I like ice cream." }] }
  ] });
  assert.equal((await quotes()).length, 5);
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

  await next();
  const wrongSource = oxfordResponse("rock_1", "rock", "noun", [["music", "popular music", "I like rock."]]);
  await respond("oxford", wrongSource.replace(oxford + "rock_1", oxford + "rock_2"));
  assert.deepEqual(await quotes(), []);
  assert.equal(await oxfordLookup.count(), 1);

  await next();
  assert.equal(await request(), proxy + oxford + "march_3");
  assert.deepEqual(errors, []);
});

test("Oxford respects Retry-After without blocking other dictionaries or losing links", async (t) => {
  const { page, next, previous, respond, quotes, oxfordLookup, errors } =
    await openDeck(t, ["bank (money)", "bank (river)"]);
  const requests = () => page.evaluate((prefix) => calls.filter(url => url.startsWith(prefix)).length, proxy);
  await respond("oxford", null, 429, { "Retry-After": "60" });
  await next();
  assert.equal(await requests(), 1);
  await respond("cambridge", bank);
  assert.deepEqual(await quotes(), ["We sat on the bank."]);
  assert.equal(await oxfordLookup.getAttribute("href"), oxford + "bank_1");

  await page.evaluate(() => {
    const later = Date.now() + 61000;
    Date.now = () => later;
  });
  await previous();
  assert.equal(await requests(), 2);
  await respond("oxford", oxfordBank);
  assert.deepEqual(await quotes(), ["I called the bank."]);
  assert.deepEqual(errors, []);
});
