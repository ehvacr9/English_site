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
  const pendingExamples = new Set();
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

  function showExample(anchor, sentence, source = anchor.href) {
    const row = document.createElement("div");
    row.className = "dictionary-example";
    const quote = document.createElement("blockquote");
    quote.cite = source;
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
    // Preserve dictionary order even when the requests finish out of order.
    const quotes = $("card-quotes");
    row.dataset.order = anchor.dataset.order;
    const next = [...quotes.children].find((other) => Number(other.dataset.order) > Number(row.dataset.order));
    quotes.insertBefore(row, next || null);
  }

  // Some distinct cards share a headword and even the same part of speech.
  // For these cards, require evidence in the dictionary's own sense heading or definition.
  const senseHints = new Map([
    ["bank (money)", /\b(money|financial|loans?)\b/],
    ["bank (river)", /\b(river|stream|canal|lake)\b/],
    ["bear (deal with)", /\b(accept|deal with|endure|unpleasant|painful)\b/],
    ["bear (animal)", /\b(animal|mammal)\b/],
    ["kind (type)", /\b(types?|sorts?|categor(?:y|ies)|group|class)\b/],
    ["kind (caring)", /\b(gentle|caring|helpful|considerate|generous|friendly)\b/],
    ["lie1", /\b(flat|horizontal|lying down)\b/],
    ["lie2 (tell a lie)", /\b(untrue|not true|false|truth)\b/],
    ["light (from the sun/a lamp)", /\b(sun|lamp|see|brightness)\b/],
    ["light (not heavy)", /\b(weight|weighs?|weighing|heavy)\b/],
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

  const aliases = { n: "noun", v: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
    conj: "conjunction", det: "determiner", pron: "pronoun", "modal v": "modal verb",
    exclam: "interjection", exclamation: "interjection", modal: "modal verb", "auxiliary v": "auxiliary verb" };

  function partsOfSpeech(pos) {
    if (typeof pos !== "string") return [];
    return normalize(pos).split(/[,/]/).map((part) => {
      const key = part.trim().replace(/\.$/, "");
      return aliases[key] || key;
    });
  }

  function exampleCriteria(entry, term, definitionPos) {
    const word = normalize(term);
    const parts = entry.groups.flatMap(({ pos }) => partsOfSpeech(pos))
      .filter((part) => !definitionPos || partsOfSpeech(definitionPos).includes(part));
    const pattern = new RegExp("\\b" + word.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "\\b");
    return {
      hint: senseHints.get(entry.word),
      matchesWord: (headword) => typeof headword === "string" && normalize(headword) === word &&
        (!/^[A-Z]/.test(term) || headword.trim() === term),
      matchesPos: (pos) => partsOfSpeech(pos).some((part) => parts.includes(part)),
      sentence(text) {
        if (typeof text !== "string") return;
        const sentence = text.trim().replace(/\s+/g, " ");
        if (sentence.length <= 155 && /^[A-Z].*[.?!]$/.test(sentence) &&
            !/[<>]|\(=/.test(sentence) && pattern.test(normalize(sentence))) return sentence;
      }
    };
  }

  function longmanExample(html, entry, term) {
    // Keep remote markup inert. Only a matching example's plain text leaves this template.
    const template = document.createElement("template");
    template.innerHTML = html;
    const criteria = exampleCriteria(entry, term);
    for (const section of template.content.querySelectorAll(".ldoceEntry")) {
      if (!criteria.matchesWord(section.querySelector(".HWD")?.textContent) ||
          !criteria.matchesPos(section.querySelector(".POS")?.textContent)) continue;
      for (const item of section.querySelectorAll(".EXAMPLE")) {
        if (item.closest(".ldoceEntry") !== section) continue;
        if (criteria.hint) {
          const sense = item.closest(".Sense");
          const signpost = sense?.querySelector(".SIGNPOST")?.textContent || "";
          const definition = sense?.querySelector(".DEF")?.textContent || "";
          if (!criteria.hint.test(normalize(signpost + " " + definition))) continue;
        }
        const sentence = criteria.sentence(item.textContent);
        if (sentence) return sentence;
      }
    }
  }

  const commonWords = new Set(("the and but for with from into about that this which when where what who how " +
    "are was were has have had having been being can may will would not used you your they their them its " +
    "other some such often usually especially very more something someone somebody things thing person people").split(" "));

  function keywords(definition) {
    return new Set((normalize(definition).match(/[a-z]{3,}/g) || [])
      .filter((word) => !commonWords.has(word))
      .map((word) => word.replace(/^([a-z]{3,})(ed|s)$/, "$1")));
  }

  function matchExample(entry, term, headword, senses) {
    const card = answers[entry.word];
    const criteria = exampleCriteria(entry, term, card.pos);
    if (!criteria.matchesWord(headword) || !Array.isArray(senses)) return;
    const words = keywords(card.definition);
    for (const word of keywords(term)) words.delete(word);
    let bestScore = 0;
    let bestSentence;
    for (const sense of senses) {
      if (!criteria.matchesPos(sense?.pos) || typeof sense.text !== "string") continue;
      const score = criteria.hint ? Number(criteria.hint.test(normalize(sense.text))) :
        [...keywords(sense.text)].filter((word) => words.has(word)).length;
      // A better match without a full sentence should leave the link, not a weaker sense.
      if (!score || score < bestScore || (score === bestScore && bestSentence)) continue;
      bestScore = score;
      bestSentence = undefined;
      if (!Array.isArray(sense.example)) continue;
      for (const example of sense.example) {
        bestSentence = criteria.sentence(example?.text);
        if (bestSentence) break;
      }
    }
    return bestSentence;
  }

  const oxfordBase = "https://www.oxfordlearnersdictionaries.com/definition/english/";
  const oxfordParts = { "linking verb": "verb", "ordinal number": "number" };

  function liveLink(entry, group) {
    if (["Cambridge", "Longman", "Collins"].includes(group[0]?.name)) return group[0];
    if (group[0]?.name !== "Oxford") return;

    // Oxford has separate pages for parts of speech and some numbered homonyms.
    const criteria = exampleCriteria(entry, entry.terms[0], answers[entry.word].pos);
    const links = group.filter(({ name, url, pos }) => {
      if (name !== "Oxford" || !url.startsWith(oxfordBase) || !/^[a-z0-9_-]+$/.test(url.slice(oxfordBase.length))) return false;
      const part = pos.replace(/ \d+$/, "");
      return criteria.matchesPos(oxfordParts[part] || part);
    });
    const numbered = entry.word.match(/^[a-z]+\d+\b/i)?.[0];
    if (numbered) {
      const match = links.find(({ url }) => url.startsWith(oxfordBase + numbered + "_"));
      if (match) return match;
    }
    if (entry.word === "March") return links.find(({ url }) => url === oxfordBase + "march_3");
    return links[0];
  }

  function oxfordExample(html, entry, link) {
    // The proxy can follow redirects. Only accept the exact Oxford page we requested.
    const template = document.createElement("template");
    template.innerHTML = html;
    const canonical = template.content.querySelector('link[rel="canonical"]');
    if (canonical?.getAttribute("href") !== link.url) return;
    const page = template.content.querySelector(".entry");
    if (!page || page.id !== link.url.slice(oxfordBase.length)) return;
    const word = page.querySelector(".webtop .headword");
    word?.querySelector(".hm")?.remove();
    const pos = normalize(page.querySelector(".webtop .pos")?.textContent || "");
    if (pos !== link.pos.replace(/ \d+$/, "")) return;

    const senses = [];
    // Restrict each example to the entry's main senses, excluding idioms and related words.
    for (const sense of page.querySelectorAll(":scope > :is(.sense_single, .senses_multiple) .sense")) {
      const definition = sense.querySelector(":scope > .def, :scope > .sensetop > .def");
      if (!definition) continue;
      const heading = sense.closest(".shcut-g")?.querySelector(".shcut")?.textContent || "";
      const examples = sense.querySelectorAll(":scope > .examples > li > .x");
      senses.push({
        pos: oxfordParts[pos] || pos,
        text: heading + " " + definition.textContent,
        example: Array.from(examples, (node) => ({ text: node.textContent }))
      });
    }
    return matchExample(entry, link.term, word?.textContent, senses);
  }

  const proxy = "https://proxy.cors.dev/";
  const collinsFields = encodeURIComponent(JSON.stringify({ count: 99, dicts: [["collins"]] }));
  const collinsParts = {
    N: "noun", V: "verb", ADJ: "adjective", ADV: "adverb", PREP: "preposition",
    CONJ: "conjunction", DET: "determiner", PRON: "pronoun", MODAL: "modal verb",
    AUX: "auxiliary verb", NUM: "number", ORD: "number", EXCLAM: "interjection"
  };

  function collinsExample(data, entry, { term }) {
    // Only use English examples attached to an individual Collins sense.
    const groups = data?.collins?.collins_entries;
    if (!Array.isArray(groups)) return;
    const headword = groups.find((group) => group?.headword === term)?.headword ?? groups[0]?.headword;
    if (typeof headword !== "string") return;
    const senses = [];
    for (const group of groups) {
      if (group?.headword !== headword || !Array.isArray(group?.entries?.entry)) continue;
      for (const item of group.entries.entry) {
        if (!Array.isArray(item?.tran_entry)) continue;
        for (const sense of item.tran_entry) {
          const tag = sense?.pos_entry?.pos;
          if (typeof tag !== "string" || typeof sense.tran !== "string") continue;
          // N-COUNT and V-T/V-I describe subtypes. PHRASE and PHRASAL VERB are separate uses.
          const pos = collinsParts[tag.split(/[- /]/, 1)[0]];
          if (!pos) continue;
          const text = sense.tran.replace(/<[^>]*>/g, " ").split(/[\u3400-\u9fff]/, 1)[0];
          const sentences = sense.exam_sents?.sent;
          const example = Array.isArray(sentences) ? sentences
            .map((s) => s?.eng_sent)
            .filter((s) => typeof s === "string" && !/[\u3400-\u9fff…]|\.{3}/.test(s))
            .map((s) => ({ text: s })) : [];
          senses.push({ pos, text, example });
        }
      }
    }
    return matchExample(entry, term, headword, senses);
  }

  const providers = {
    Oxford: {
      url: (link) => proxy + link.url,
      type: "text/html",
      parse: oxfordExample
    },
    Cambridge: {
      url: (link) => "https://dictionary-api.eliaschen.dev/api/dictionary/en/" +
        encodeURIComponent(link.term.replaceAll(" ", "-")),
      type: "application/json",
      parse: (data, entry, link) => matchExample(entry, link.term, data?.word, data?.definition)
    },
    Longman: {
      url: (link) => link.url.startsWith("https://www.ldoceonline.com/dictionary/") && link.url,
      type: "text/html",
      parse: (html, entry, link) => longmanExample(html, entry, link.term)
    },
    Collins: {
      url: ({ term }) => proxy + "https://dict.youdao.com/jsonapi?q=" + encodeURIComponent(term) +
        "&dicts=" + collinsFields,
      source: ({ term }) => "https://dict.youdao.com/w/eng/" + encodeURIComponent(term) + "/#collinsResult",
      type: "application/json",
      parse: collinsExample
    }
  };

  async function loadExample(entry, anchor, link) {
    if (!window.fetch || !window.AbortController) return;
    const provider = providers[link.name];
    const url = provider.url(link);
    if (!url) return;
    const key = link.name + ":" + entry.word;
    const source = provider.source?.(link);
    if (exampleCache.has(key)) {
      showExample(anchor, exampleCache.get(key), source);
      return;
    }
    if (provider.retryAt > Date.now()) return;
    const controller = new AbortController();
    pendingExamples.add(controller);
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", signal: controller.signal });
      if (response.status === 429 || response.status === 503) {
        const delay = response.headers.get("retry-after");
        if (delay) provider.retryAt = /^\d+$/.test(delay) ? Date.now() + Number(delay) * 1000 : Date.parse(delay);
        return;
      }
      if (!response.ok) return;
      const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (type !== provider.type) return;
      const body = type === "application/json" ? await response.json() : await response.text();
      if (controller.signal.aborted || !anchor.isConnected) return;
      const sentence = provider.parse(body, entry, link);
      if (sentence) {
        exampleCache.set(key, sentence);
        showExample(anchor, sentence, source);
      }
    } catch {
      // The lookup link remains usable when offline, blocked, or navigating away.
    } finally {
      clearTimeout(timer);
      pendingExamples.delete(controller);
    }
  }

  function renderLinks(entry) {
    const links = document.createDocumentFragment();
    const examples = answers[entry.word].dictionaryExamples;
    const lookups = [];
    $("card-quotes").replaceChildren();
    for (const [index, group] of dictionaryLinks(entry).entries()) {
      const selected = group.find((link) => examples?.[link.url]);
      const lookup = selected ? null : liveLink(entry, group);
      for (const link of group) {
        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.dataset.order = index;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.textContent = link.name + (link.detail ? " · " + link.detail : "") + " ↗";
        anchor.setAttribute("aria-label", anchor.textContent + "（另開分頁）");
        if (link === selected) {
          showExample(anchor, examples[link.url]);
        } else {
          links.append(anchor);
          if (link === lookup) lookups.push({ anchor, link });
        }
      }
    }
    $("card-lookups").replaceChildren(links);
    for (const { anchor, link } of lookups) loadExample(entry, anchor, link);
  }

  function render() {
    for (const controller of pendingExamples) controller.abort();
    pendingExamples.clear();
    if (speechAvailable) window.speechSynthesis.cancel();
    const entry = entries[currentIndex];
    const card = answers[entry.word];
    const included = membership(entry);
    $("collins-source").href = providers.Collins.source({ term: entry.terms[0] });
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
