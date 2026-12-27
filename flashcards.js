"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const answers = window.CARD_ANSWERS;
  const pool = window.vocabulary?.lists.all;
  if (!pool || !pool.every(({ word }) => answers?.[word]?.definition)) {
    $("flashcard-error").textContent = "無法載入單字卡資料，請重新整理頁面或檢查網路。";
    $("flashcard-error").hidden = false;
    $("card-status").textContent = "單字卡載入失敗";
    document.querySelectorAll("button, input").forEach((control) => { control.disabled = true; });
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
    if (!speechAvailable) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const accent = document.querySelector('input[name="speech-accent"]:checked').value;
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
    const reviewed = reviews.get(currentIndex);
    $("card-status").textContent = reviewed === undefined ? "尚未評估" : (reviewed ? "已記錄：記得" : "已記錄：再複習");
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

  // Some distinct cards share a headword and even the same part of speech.
  // For these cards, require evidence in the dictionary's own sense heading or definition.
  const senseHints = new Map([
    ["bank (money)", /\b(money|financial|loans?)\b/],
    ["bank (river)", /\b(river|stream|canal|lake)\b/],
    ["bear (deal with)", /\b(accept|deal with|endure|unpleasant|painful)\b/],
    ["bear (animal)", /\banimal\b/],
    ["lie1", /\b(flat|horizontal|lying down)\b/],
    ["lie2 (tell a lie)", /\b(untrue|not true|false|truth)\b/],
    ["light (from the sun/a lamp)", /\b(sun|lamp|see|brightness)\b/],
    ["light (not heavy)", /\b(weight|weighs?|heavy)\b/],
    ["match (contest/correspond)", /\b(game|competition|contest|teams?|correspond)\b/],
    ["mine (hole in the ground)", /\b(ground|coal|minerals?|metals?)\b/],
    ["minute1", /\b(time|seconds?|hour)\b/],
    ["race (competition)", /\b(competition|compete|contest|fastest)\b/],
    ["race (people)", /\b(origin|racial|ethnic|skin|ancestry)\b/],
    ["rest (remaining part)", /\b(remaining|remainder|other|left)\b/],
    ["rest (sleep/relax)", /\b(relax|relaxing|sleep|tired|break)\b/],
    ["ring1", /\b(finger|jewellery|jewelry)\b/],
    ["ring2", /\b(sound|noise|bell|telephone)\b/],
    ["rock (stone)", /\b(stone|earth|mineral|ground)\b/],
    ["rock (music)", /\bmusic\b/],
    ["row1", /\b(line|next to each other|side by side)\b/],
    ["second1 (unit of time)", /\b(time|minute)\b/],
    ["stick (piece of wood)", /\b(wood|branch|tree)\b/],
    ["tear1", /\b(rip|pull|hole|damage)\b/],
    ["tear2", /\b(eyes?|cry|crying)\b/],
    ["used1", /\b(familiar|accustomed|normal)\b/],
    ["used2", /\b(owned|second-hand|not new|previously)\b/]
  ]);

  function longmanExample(html, entry, term) {
    // Keep remote markup inert. Only a matching example's plain text leaves this template.
    const template = document.createElement("template");
    template.innerHTML = html;
    const word = normalize(term);
    const hint = senseHints.get(entry.word);
    const aliases = { n: "noun", v: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
      conj: "conjunction", det: "determiner", pron: "pronoun", "modal v": "modal verb",
      exclam: "interjection", modal: "modal verb", "auxiliary v": "auxiliary verb" };
    const parts = entry.groups.flatMap(({ pos }) => pos.split(/[,/]/)).map((part) => {
      const key = part.trim().replace(/\.$/, "");
      return aliases[key] || key;
    });
    const pattern = new RegExp("\\b" + word.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "\\b");
    for (const section of template.content.querySelectorAll(".ldoceEntry")) {
      const headword = section.querySelector(".HWD")?.textContent || "";
      const pos = normalize(section.querySelector(".POS")?.textContent || "").split(/,\s*/);
      if (normalize(headword) !== word || !pos.some((part) => parts.includes(part))) continue;
      if (/^[A-Z]/.test(term) && headword.trim() !== term) continue;
      for (const item of section.querySelectorAll(".EXAMPLE")) {
        if (item.closest(".ldoceEntry") !== section) continue;
        if (hint) {
          const sense = item.closest(".Sense");
          const signpost = sense?.querySelector(".SIGNPOST")?.textContent || "";
          const definition = sense?.querySelector(".DEF")?.textContent || "";
          if (!hint.test(normalize(signpost + " " + definition))) continue;
        }
        const sentence = item.textContent.trim().replace(/\s+/g, " ");
        if (sentence.length <= 155 && /^[A-Z].*[.?!]$/.test(sentence) &&
            !sentence.includes("(=") && pattern.test(normalize(sentence))) return sentence;
      }
    }
  }

  async function loadLongman(entry, anchor, term) {
    const url = anchor.href;
    if (!url.startsWith("https://www.ldoceonline.com/dictionary/") ||
        !window.fetch || !window.AbortController) return;
    if (exampleCache.has(entry.word)) {
      showExample(anchor, exampleCache.get(entry.word));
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
      const sentence = longmanExample(html, entry, term);
      if (sentence) {
        exampleCache.set(entry.word, sentence);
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
    let longman;
    $("card-quotes").replaceChildren();
    for (const group of dictionaryLinks(entry)) {
      const selected = group.find((link) => examples?.[link.url]);
      for (const link of group) {
        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.textContent = link.name + (link.detail ? " · " + link.detail : "") + " ↗";
        anchor.setAttribute("aria-label", anchor.textContent + "（另開分頁）");
        if (link === selected) {
          showExample(anchor, examples[link.url]);
        } else {
          links.append(anchor);
          if (!selected && link.name === "Longman" && !longman) longman = { anchor, term: link.term };
        }
      }
    }
    $("card-lookups").replaceChildren(links);
    if (longman) loadLongman(entry, longman.anchor, longman.term);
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
    updateSummary();
  }

  function goToCard(nextIndex) {
    if (nextIndex < 0 || nextIndex >= entries.length) return;
    currentIndex = nextIndex;
    render();
    $("card-word").focus({ preventScroll: true });
    document.querySelector(".flashcard-panel").scrollIntoView({ block: "start" });
  }

  function review(remembered) {
    reviews.set(currentIndex, remembered);
    if (currentIndex < entries.length - 1) goToCard(currentIndex + 1);
    else updateSummary();
  }

  $("play-word").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("replay-audio").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("previous-card").addEventListener("click", () => goToCard(currentIndex - 1));
  $("next-card").addEventListener("click", () => goToCard(currentIndex + 1));
  $("mark-again").addEventListener("click", () => review(false));
  $("mark-remembered").addEventListener("click", () => review(true));
  $("restart-session").addEventListener("click", () => {
    reviews.clear();
    shuffle();
    goToCard(0);
  });
  if (!speechAvailable) {
    document.querySelectorAll(".audio-button, .speech-settings input").forEach((control) => { control.disabled = true; });
    $("speech-note").textContent = "此瀏覽器不支援語音合成，仍可閱讀單字卡及記錄熟悉程度。";
  }
  shuffle();
  render();
})();
