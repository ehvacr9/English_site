"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");
const { chromium } = require("playwright");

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

test("flashcards match dictionary examples, preserve links and cancel stale lookups", async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://**", (route) => route.abort());
  await page.addInitScript(() => {
    // Keep the site's actual entries, definitions and links, in a short fixed deck.
    let vocabulary;
    Object.defineProperty(window, "vocabulary", {
      get: () => vocabulary,
      set(value) {
        vocabulary = value;
        const words = ["bank (money)", "bank (river)", "study", "ice cream", "ability"];
        value.lists.all = words.map((word) => value.lists.all.find((entry) => entry.word === word));
        Math.random = () => 0.999999;
      }
    });
    window.calls = [];
    window.latest = {};
    window.fetch = (url, options) => new Promise((resolve) => {
      const name = url.includes("ldoceonline.com") ? "longman" : "cambridge";
      window.latest[name] = { url, signal: options.signal, resolve };
      window.calls.push(url);
    });
    speechSynthesis.speak = (utterance) => { window.spoken = [utterance.text, utterance.lang]; };
  });
  await page.goto(pathToFileURL(join(__dirname, "..", "flashcards.html")).href);
  const click = (selector) => page.locator(selector).evaluate((element) => element.click());
  const next = () => click("#next-card");
  const previous = () => click("#previous-card");
  const respond = (provider, data, status = 200) => page.evaluate(([name, body, code]) => {
    const type = name === "longman" ? "text/html" : "application/json";
    latest[name].resolve({
      ok: code === 200, headers: new Headers({ "Content-Type": type }),
      json: async () => body, text: async () => body
    });
  }, [provider, data, status]);
  const quotes = () => page.locator("#card-quotes blockquote span").allTextContents();
  const lookup = page.locator('#card-lookups a[href^="https://dictionary.cambridge.org/"]');
  assert.equal(await lookup.count(), 1);
  assert.equal(await page.evaluate(() => latest.cambridge.url), "https://dictionary-api.eliaschen.dev/api/dictionary/en/bank");
  await respond("longman", '<div class="ldoceEntry"><span class="HWD">bank</span><span class="POS">noun</span>' +
    '<div class="Sense"><span class="DEF">money</span><span class="EXAMPLE">Our bank opens early.</span></div></div>');
  await respond("cambridge", bank);
  await page.waitForFunction(() => document.querySelectorAll("blockquote").length === 2);
  assert.deepEqual(await quotes(), ["The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.locator("blockquote").first().getAttribute("cite"),
    "https://dictionary.cambridge.org/dictionary/english/bank");
  await click('input[value="en-GB"]');
  await click(".dictionary-example:first-child button");
  assert.deepEqual(await page.evaluate(() => window.spoken), ["The bank is closed.", "en-GB"]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

  await next();
  await respond("cambridge", bank);
  await respond("longman", "", 503);
  await page.waitForSelector("#card-quotes blockquote");
  assert.deepEqual(await quotes(), ["We sat on the bank."]);
  await previous();
  assert.deepEqual(await quotes(), ["The bank is closed.", "Our bank opens early."]);
  assert.equal(await page.evaluate(() => calls.length), 4);

  await next(); // Retry only the failed Longman lookup.
  assert.equal(await page.evaluate(() => calls.length), 5);
  await page.evaluate(() => { window.retry = latest.longman; });
  await next();
  assert.equal(await page.evaluate(() => retry.signal.aborted), true);
  await respond("cambridge", { word: "study", definition: [
    { pos: "verb", text: "a detailed critical inspection", example: [{ text: "I study math." }] },
    { pos: "noun", text: "a quiet room", example: [{ text: "My study is upstairs." }] },
    { pos: "noun", text: "a detailed critical inspection", example: [{ text: "A study of plants" }] }
  ] });
  await respond("longman", "", 429);
  assert.deepEqual(await quotes(), []);
  assert.equal(await lookup.count(), 1);

  await next();
  assert.equal(await page.evaluate(() => latest.cambridge.url.split("/").pop()), "ice-cream");
  await next();
  assert.equal(await page.evaluate(() => calls.length), 9);
  assert.equal(await page.evaluate(() => Object.values(latest).every((call) => call.signal.aborted)), true);
  await respond("cambridge", { word: "ice cream", definition: [
    { pos: "noun", text: "a frozen dessert", example: [{ text: "I like ice cream." }] }
  ] });
  assert.equal((await quotes()).length, 5);
  assert.deepEqual(errors, []);
});
