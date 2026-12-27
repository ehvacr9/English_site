"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const answers = window.CARD_ANSWERS;
  const pool = window.vocabulary?.lists.all;
  if (!pool || !pool.every(({ word }) => answers?.[word]?.definition)) {
    $("flashcard-error").textContent = "無法載入單字卡資料，請重新整理頁面或檢查網路。";
    $("flashcard-error").hidden = false;
    $("card-status").textContent = "單字卡載入失敗";
    document.querySelectorAll("button, select").forEach((control) => { control.disabled = true; });
    return;
  }

  const { dictionaryLinks, membership, normalize } = window.vocabulary;
  const entries = [...pool];
  function shuffle() {
    for (let i = entries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [entries[i], entries[j]] = [entries[j], entries[i]];
    }
  }

  const reviews = new Map();
  const exampleCache = new Map();
  let pendingExample;
  let currentIndex = 0;
  const speechAvailable = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

  function speak(text) {
    if (!speechAvailable) {
      $("speech-note").textContent = "此瀏覽器不支援語音合成，仍可使用卡片閱讀與翻面功能。";
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const accent = $("speech-accent").value;
    utterance.lang = accent;
    const voices = window.speechSynthesis.getVoices();
    const matchingVoice = voices.find((voice) => voice.lang.toLowerCase() === accent.toLowerCase()) ||
      voices.find((voice) => voice.lang.toLowerCase().startsWith(`${accent.slice(0, 2).toLowerCase()}-`));
    if (matchingVoice) utterance.voice = matchingVoice;
    window.speechSynthesis.speak(utterance);
  }

  function updateSummary() {
    $("reviewed-count").textContent = reviews.size;
    $("remembered-count").textContent = [...reviews.values()].filter((remembered) => remembered).length;
  }

  function setAnswerVisible(visible) {
    $("card-back").hidden = !visible;
    document.querySelector(".flashcard-prompt").hidden = visible;
    $("reveal-answer").hidden = visible;
    $("review-controls").hidden = !visible;
    $("card-status").textContent = visible ? "答案面" : "單字面";
  }

  function showExample(anchor, sentence) {
    const row = document.createElement("div");
    row.className = "dictionary-example";
    const quote = document.createElement("blockquote");
    quote.cite = anchor.href;
    const text = document.createElement("span");
    text.lang = "en";
    text.textContent = sentence;
    const audio = document.createElement("button");
    audio.type = "button";
    audio.className = "example-audio";
    audio.textContent = "▶";
    audio.setAttribute("aria-label", "播放例句：" + sentence);
    audio.disabled = !speechAvailable;
    audio.addEventListener("click", () => speak(sentence));
    quote.append(text, audio);
    row.append(anchor, quote);
    $("card-quotes").append(row);
  }

  function longmanExample(html, entry) {
    // Keep remote markup inert. Only a matching example's plain text leaves this template.
    const template = document.createElement("template");
    template.innerHTML = html;
    const word = normalize(entry.word);
    const aliases = { n: "noun", v: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
      conj: "conjunction", det: "determiner", pron: "pronoun", "modal v": "modal verb",
      exclam: "interjection" };
    const parts = entry.groups.flatMap(({ pos }) => pos.split(/[,/]/)).map((part) => {
      const key = part.trim().replace(/\.$/, "");
      return aliases[key] || key;
    });
    const pattern = new RegExp("\\b" + word.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "\\b");
    for (const section of template.content.querySelectorAll(".ldoceEntry")) {
      if (normalize(section.querySelector(".HWD")?.textContent || "") !== word ||
          !parts.includes(normalize(section.querySelector(".POS")?.textContent || ""))) continue;
      for (const item of section.querySelectorAll(".EXAMPLE")) {
        const sentence = item.textContent.trim().replace(/\s+/g, " ");
        if (sentence.length <= 155 && /^[A-Z].*[.?!]$/.test(sentence) &&
            !sentence.includes("(=") && pattern.test(normalize(sentence))) return sentence;
      }
    }
  }

  async function loadLongman(entry, anchor) {
    const url = anchor.href;
    if (entry.word !== anchor.dataset.longmanTerm || !url.startsWith("https://www.ldoceonline.com/dictionary/") ||
        !window.fetch || !window.AbortController) return;
    if (exampleCache.has(url)) {
      showExample(anchor, exampleCache.get(url));
      return;
    }
    const controller = new AbortController();
    pendingExample = controller;
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", signal: controller.signal });
      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return;
      const html = await response.text();
      if (controller.signal.aborted || !anchor.isConnected) return;
      const sentence = longmanExample(html, entry);
      if (sentence) {
        exampleCache.set(url, sentence);
        showExample(anchor, sentence);
      }
    } catch {
      // The lookup link remains usable when offline, blocked, or navigating away.
    } finally {
      clearTimeout(timer);
      if (pendingExample === controller) pendingExample = undefined;
    }
  }

  function renderLinks(entry) {
    const links = document.createDocumentFragment();
    const examples = answers[entry.word].dictionaryExamples;
    $("card-quotes").replaceChildren();
    for (const link of dictionaryLinks(entry).flat()) {
      const anchor = document.createElement("a");
      anchor.href = link.url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.textContent = link.name + (link.detail ? " · " + link.detail : "") + " ↗";
      anchor.setAttribute("aria-label", anchor.textContent + "（另開分頁）");
      links.append(anchor);
      if (examples?.[link.url]) showExample(anchor, examples[link.url]);
      else if (link.name === "Longman" && entry.terms.length === 1) anchor.dataset.longmanTerm = link.term;
    }
    $("card-lookups").replaceChildren(links);
  }

  function render() {
    pendingExample?.abort();
    if (speechAvailable) window.speechSynthesis.cancel();
    const entry = entries[currentIndex];
    const card = answers[entry.word];
    const included = membership(entry);
    $("card-sources").textContent = [included.oxford && "Oxford 3000", included.longman && "Longman 3000"]
      .filter(Boolean).join(" · ");
    $("card-word").textContent = entry.word.replace(", ", " / ");
    $("card-pos").textContent = entry.groups.map((group) => group.pos).join(" · ");
    $("card-counter").textContent = `${currentIndex + 1} / ${entries.length.toLocaleString("zh-TW")}`;
    $("card-definition").textContent = card.definition;
    $("definition-pos").textContent = card.pos || "";
    renderLinks(entry);
    $("previous-card").disabled = currentIndex === 0;
    $("next-card").disabled = currentIndex === entries.length - 1;
    $("progress-bar").style.width = `${((currentIndex + 1) / entries.length) * 100}%`;
    setAnswerVisible(false);
    updateSummary();
  }

  function moveCard(direction) {
    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= entries.length) return;
    currentIndex = nextIndex;
    render();
    $("card-word").focus({ preventScroll: true });
    $("flashcard").scrollIntoView({ block: "nearest" });
  }

  $("play-word").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("replay-audio").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("reveal-answer").addEventListener("click", () => {
    setAnswerVisible(true);
    const longman = $("card-links").querySelector("[data-longman-term]");
    if (longman) loadLongman(entries[currentIndex], longman);
    $("definition-heading").focus({ preventScroll: true });
    $("card-back").scrollIntoView({ block: "nearest" });
  });
  $("previous-card").addEventListener("click", () => moveCard(-1));
  $("next-card").addEventListener("click", () => moveCard(1));
  $("mark-again").addEventListener("click", () => {
    reviews.set(currentIndex, false);
    updateSummary();
    if (currentIndex < entries.length - 1) moveCard(1);
    else $("card-status").textContent = "已記錄：再複習";
  });
  $("mark-remembered").addEventListener("click", () => {
    reviews.set(currentIndex, true);
    updateSummary();
    if (currentIndex < entries.length - 1) moveCard(1);
    else $("card-status").textContent = "已記錄：記得";
  });
  $("restart-session").addEventListener("click", () => {
    currentIndex = 0;
    reviews.clear();
    shuffle();
    render();
    $("flashcard").scrollIntoView({ block: "nearest" });
  });
  $("replay-audio").disabled = !speechAvailable;
  $("play-word").disabled = !speechAvailable;
  $("speech-accent").disabled = !speechAvailable;
  if (!speechAvailable) $("speech-note").textContent = "此瀏覽器不支援語音合成，仍可使用卡片閱讀與翻面功能。";
  shuffle();
  render();
})();
