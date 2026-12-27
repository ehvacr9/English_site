"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const root = join(__dirname, "..");
const base = "https://example.test/English_site/";

test("Pages opens the home page and every logo loads a fresh home document", async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  // Serve only files included in the GitHub Pages artifact, under a project subdirectory.
  const workflow = readFileSync(join(root, ".github/workflows/pages.yml"), "utf8");
  const published = new Set(workflow.match(/cp (.+) _site\//)[1].split(/\s+/));
  let homeLoads = 0;
  await page.route("**/*", route => {
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const name = url.slice(base.length).split("?")[0] || "index.html";
    if (!published.has(name)) return route.fulfill({ status: 404 });
    if (name === "index.html") homeLoads++;
    return route.fulfill({ path: join(root, name) });
  });

  const click = selector => page.locator(selector).click();
  const navigate = selector => Promise.all([page.waitForEvent("domcontentloaded"), click(selector)]);
  const home = async () => {
    const before = homeLoads;
    await navigate(".brand");
    assert.equal(page.url(), base + "index.html");
    assert.equal(homeLoads, before + 1);
    assert.equal(await page.locator(".home-intro").isVisible(), true);
    assert.equal(await page.locator("#vocabulary-body, #flashcard, script").count(), 0);
  };

  await page.goto(base);
  assert.equal(await page.locator(".home-intro img").evaluate(img => img.naturalWidth > 0), true);
  const pdfs = await page.locator(".home-lists a").evaluateAll(links => links.map(a => a.href.split("?")[0]));
  assert.deepEqual(pdfs, [base + "The_Oxford_3000.pdf", base + "longman_3000_list.pdf"]);
  for (const url of pdfs) {
    const file = url.slice(base.length);
    assert(published.has(file) && existsSync(join(root, file)));
  }
  await home();
  await home(); // Clicking the logo at index.html must also reload it.

  for (const width of [320, 390, 768, 820, 1350]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    for (const selector of [".brand", ".start-cards", ".browse-words"]) {
      assert.equal(await page.locator(selector).isVisible(), true);
    }
  }
  await navigate(".start-cards");
  assert.equal(page.url(), base + "flashcards.html");
  assert(await page.locator("#card-word").innerText());
  await home();

  await page.setViewportSize({ width: 390, height: 844 });
  await navigate(".browse-words");
  assert.equal(page.url(), base + "library.html");
  assert.equal(await page.locator("#vocabulary-body tr").count(), 50);
  await click("#next-page");
  assert.match(await page.locator("#page-status").innerText(), /^2 \/ 72/);
  await click("#source-filter label:has([value=oxford])");
  assert.match(await page.locator("#list-count").innerText(), /3,000/);
  await click("#source-filter label:has([value=longman])");
  assert.match(await page.locator("#list-count").innerText(), /3,160/);
  await page.locator("#word-search").fill("soil");
  assert.equal(await page.locator("#vocabulary-body th").first().innerText(), "soil");
  await home();

  await navigate("nav a[href='./flashcards.html']");
  await navigate(".footer a[href='./library.html']");
  await navigate(".nav-cards");
  await navigate(".nav-library");
  assert.equal(page.url(), base + "library.html");
  await home();
  await navigate("nav a[href='./library.html']");
  assert.equal(page.url(), base + "library.html");
  assert.deepEqual(errors, []);
});
