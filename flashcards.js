"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const answers = window.CARD_ANSWERS;
  const pool = window.vocabulary?.lists.all;
  if (!pool || !pool.every(({ word }) => answers?.[word]?.definition)) {
    $("flashcard-error").textContent = "無法載入單字卡資料，請重新整理頁面或檢查網路。";
    $("flashcard-error").hidden = false;
    document.querySelectorAll("button, input").forEach((control) => { control.disabled = true; });
    return;
  }

  const { dictionaryLinks, membership, normalize, normalizeApostrophes, regularPlural } = window.vocabulary;
  const wordLookup = window.wordLookup || {
    setText(element, text) { element.textContent = text; },
    close() {}
  };
  const entries = [...pool];
  function shuffle() {
    for (let i = entries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [entries[i], entries[j]] = [entries[j], entries[i]];
    }
  }

  const senseCache = new Map();
  const pendingLookups = new Set();
  const loading = $("card-loading");
  let currentIndex = 0;
  const synth = window.SpeechSynthesisUtterance && window.speechSynthesis;
  const speechStatus = $("speech-status");
  let playback;
  let lastClip;
  let noticeTimer;

  function deviceVoices() {
    try {
      return synth?.getVoices() || [];
    } catch {
      return [];
    }
  }

  // Some browsers populate the voice list asynchronously. Check it again on every click.
  deviceVoices();

  function stopSpeech() {
    clearTimeout(noticeTimer);
    speechStatus.textContent = "";
    const previous = playback;
    playback = null;
    if (!previous) return;
    clearTimeout(previous.timeout);
    previous.stop();
  }

  function playOnline(text, accent) {
    const query = encodeURIComponent(text).replaceAll("'", "%27");
    const url = "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=" + accent + "&q=" + query;
    // Reuse only a fully played clip with the same accent and text on this card.
    const audio = lastClip?.src === url ? lastClip : new Audio(url);
    lastClip = null;
    const current = {
      stop() {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    };
    playback = current;
    const label = accent === "en-GB" ? "英式" : "美式";
    function failed() {
      if (playback !== current) return;
      stopSpeech();
      speechStatus.textContent = label + "語音暫時無法播放，請檢查網路後再試。";
      noticeTimer = setTimeout(() => { speechStatus.textContent = ""; }, 6000);
    }
    function waiting() {
      if (playback !== current) return;
      clearTimeout(noticeTimer);
      clearTimeout(current.timeout);
      noticeTimer = setTimeout(() => { speechStatus.textContent = "正在載入" + label + "語音…"; }, 350);
      current.timeout = setTimeout(failed, 8000);
    }
    function ready() {
      if (playback !== current) return;
      clearTimeout(noticeTimer);
      clearTimeout(current.timeout);
      speechStatus.textContent = "";
    }
    audio.onwaiting = waiting;
    audio.onplaying = ready;
    audio.onended = () => {
      if (playback !== current) return;
      ready();
      playback = null;
      lastClip = audio;
    };
    audio.onerror = failed;
    // Start the media element in the tap handler, including on mobile browsers.
    waiting();
    audio.play().catch(failed);
  }

  function speak(text) {
    stopSpeech();
    const accent = document.querySelector('input[name="speech-accent"]:checked').value;
    // Never substitute a different English accent when the selected voice is missing.
    const matches = deviceVoices().filter(voice => voice.lang.replace("_", "-").toLowerCase() === accent.toLowerCase());
    const voice = matches.find(voice => voice.localService) || matches[0];
    if (!voice) return playOnline(text, accent);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.voice = voice;
    const current = { stop: () => synth.cancel() };
    playback = current;
    function fallback() {
      if (playback !== current) return;
      stopSpeech();
      playOnline(text, accent);
    }
    current.timeout = setTimeout(fallback, 4000);
    utterance.onstart = () => clearTimeout(current.timeout);
    utterance.onend = () => {
      clearTimeout(current.timeout);
      if (playback === current) playback = null;
    };
    utterance.onerror = fallback;
    try {
      synth.speak(utterance);
    } catch {
      fallback();
    }
  }

  function exampleQuote(sentence, source) {
    const quote = document.createElement("blockquote");
    quote.cite = source;
    const text = document.createElement("span");
    text.lang = "en";
    wordLookup.setText(text, sentence);
    const audio = document.createElement("button");
    audio.type = "button";
    audio.className = "example-audio";
    audio.textContent = "▶";
    audio.setAttribute("aria-label", "播放例句：" + sentence);
    audio.addEventListener("click", () => speak(sentence));
    quote.append(text, audio);
    return quote;
  }

  // Each list follows dictionary order even when the responses arrive out of order.
  function insertDictionaryRow(list, order, label, content) {
    const row = document.createElement("div");
    row.className = list.id === "card-quotes" ? "dictionary-example" : "dictionary-meaning";
    row.dataset.order = order;
    row.append(label, content);
    const next = [...list.children].find((other) => Number(other.dataset.order) > Number(order));
    list.insertBefore(row, next || null);
  }

  function showSense(anchor, { definition, sentence, exampleUrl }, source = anchor.href) {
    if (definition) {
      const label = document.createElement("dt");
      label.textContent = anchor.dataset.label;
      const meaning = document.createElement("dd");
      meaning.className = "dictionary-definition";
      meaning.lang = "en";
      wordLookup.setText(meaning, definition);
      insertDictionaryRow($("card-definitions"), anchor.dataset.order, label, meaning);
    }
    // Keep a saved example and its original citation when the definition arrives.
    if (sentence && !anchor.closest("#card-quotes")) {
      if (exampleUrl) anchor.href = exampleUrl;
      insertDictionaryRow($("card-quotes"), anchor.dataset.order, anchor, exampleQuote(sentence, exampleUrl || source));
      groupAlternateLinks();
    }
  }

  function groupAlternateLinks() {
    const rows = $("card-quotes").children;
    if (rows.length !== 5) return;
    for (const row of rows) {
      const extra = $("card-lookups").querySelectorAll('a[data-order="' + row.dataset.order + '"]');
      if (!extra.length) continue;
      const links = document.createElement("div");
      links.className = "alternate-links";
      links.setAttribute("role", "group");
      links.setAttribute("aria-label", "其他詞條");
      links.append(...extra);
      row.append(links);
    }
  }

  // Require sense-specific wording for homonyms and allow common synonyms of short glosses.
  const senseHints = new Map([
    ["bank (money)", /\b(money|financial|loans?)\b/],
    ["bank (river)", /\b(river|stream|canal|lake)\b/],
    ["bear (deal with)", /\b(accept|deal with|endure|unpleasant|painful)\b/],
    ["bear (animal)", /\b(animals?|mammals?)\b/],
    ["beer", /^(?!.*\b(?:non[- ]?|slightly )alcoholic\b).*\balcoholic (?:drink|beverage)\b/],
    ["beautiful", /\b(beauty|attractive|aesthetic|pleasure to the senses)\b/],
    ["cake", /\b(flour|sweet|sugar|baked|baking)\b/],
    ["cloud", /\b(water|vapou?r|ice|rain|sky)\b/],
    ["fish", /\b(fins?|gills?|aquatic|vertebrates?|scales|lives? in (?:the )?water)\b/],
    ["friend", /\b(know|like|affection|esteem|enjoy)\b/],
    ["map", /\b(drawing|diagram|earth|flat surface)\b/],
    ["music", /\b(sounds?|melody|rhythm|instruments?)\b/],
    ["o'clock", /\b((?:tell(?:ing)?|say|state) (?:the )?time|say what time it is|exact hour|on the hour|according to the clock)\b/],
    ["plant", /\b(roots?|leaves|stems?|living (?:thing|organism)|vegetable kingdom|plantae)\b/],
    ["quickly", /\b(fast|rapidly|speedily|speed)\b/],
    ["salt", /\b(sodium chloride|nacl|seasoning|flavou?r|added to food|preserv(?:e|ing) food)\b/],
    ["school", /\b(children|teaching|educat(?:ed|ion|ional)|instruction)\b/],
    ["seed", /\b(plants?|germinat\w*|ovule)\b/],
    ["sleep", /\b(rest|asleep|sleep|eyes closed|unconscious)\b/],
    ["soil", /\b(plants?|crops?|topsoil|(?:top|upper|surface) layer|cultivat\w*|gardening|earth for growing)\b/],
    ["star", /\b(celestial|luminous|gas(?:es)?|night sky|in space|heavenly body)\b/],
    ["student", /\b(learn(?:er|ing)|studying|school|university|college|enrolled)\b/],
    ["study", /\b(research|examin(?:e|es|ing|ation)|inspection|analysis|critical|consider .+ carefully)\b/],
    ["kind (type)", /\b(types?|sorts?|categor(?:y|ies)|group|class)\b/],
    ["kind (caring)", /\b(gentle|care|caring|helpful|considerate|generous|friendly)\b/],
    ["lie1", /\b(flat|horizontal|lying down)\b/],
    ["lie2 (tell a lie)", /\b(untrue|not true|false|truth)\b/],
    ["light (from the sun/a lamp)", /\b(sun|lamp|see|brightness|vision)\b/],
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
    exclam: "interjection", exclamation: "interjection", modal: "modal verb", "auxiliary v": "auxiliary verb",
    "transitive verb": "verb", "intransitive verb": "verb", "linking verb": "verb", "ordinal number": "number" };

  function partsOfSpeech(pos) {
    if (typeof pos !== "string") return [];
    // Remove usage labels before splitting, e.g. "noun [C/U]" or "verb (2)".
    return normalize(pos).replace(/\s*\[[^\]]*\]/g, "").split(/[,/]/).map((part) => {
      const key = part.trim().replace(/\s*\(\d+\)$/, "").replace(/\.$/, "");
      return aliases[key] || key;
    });
  }

  const clockTime = /\b(?:1[0-2]|[1-9]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) o'clock\b/;

  function verbForms(word) {
    if (!/^[a-z]+$/.test(word)) return [];
    const third = /[^aeiou]y$/.test(word) ? word.slice(0, -1) + "ies" :
      word + (/(s|sh|ch|x|z|o)$/.test(word) ? "es" : "s");
    const stem = /[^aeiou]ie$/.test(word) ? word.slice(0, -2) + "y" : word.replace(/([^eoy])e$/, "$1");
    const past = /[^aeiou]y$/.test(word) ? word.slice(0, -1) + "ied" : word + (word.endsWith("e") ? "d" : "ed");
    const forms = [third, stem + "ing", past];
    if (/^[^aeiou]*[aeiou][bdgmnprt]$/.test(word)) forms.push(word + word.slice(-1) + "ing", word + word.slice(-1) + "ed");
    return forms;
  }

  function senseCriteria(entry, term) {
    const definitionPos = partsOfSpeech(answers[entry.word].pos);
    const spelling = normalizeApostrophes(term);
    const word = normalize(term);
    const parts = entry.groups.flatMap(({ pos }) => partsOfSpeech(pos))
      .filter((part) => !definitionPos.length || definitionPos.includes(part));
    const capitalized = /^[A-Z]/.test(term);
    const plural = parts.includes("noun") && regularPlural(term);
    const pluralPattern = plural && new RegExp("\\b" + plural + "\\b");
    const forms = parts.includes("verb") && !capitalized ? verbForms(word) : [];
    const verbPattern = forms.length && new RegExp("\\b(?:" + forms.join("|") + ")\\b");
    const pattern = new RegExp("\\b" + (capitalized ? spelling : word).replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "\\b");
    return {
      hint: senseHints.get(normalizeApostrophes(entry.word)),
      matchesWord: (headword) => typeof headword === "string" && normalize(headword) === word &&
        (!capitalized || normalizeApostrophes(headword.trim()) === spelling),
      matchesPos: (pos) => partsOfSpeech(pos).some((part) => parts.includes(part)),
      sentence(text, pos) {
        if (typeof text !== "string") return;
        const sentence = text.trim().replace(/\s+/g, " ");
        if (sentence.length > 155 || !/^["“‘']?[A-Z].*[.?!]["”’']?$/.test(sentence) || /[<>…]|\.{3}|\(=/.test(sentence)) return;
        const normalized = capitalized ? normalizeApostrophes(sentence) : normalize(sentence);
        if (word === "o'clock" && !clockTime.test(normalized)) return;
        if (pattern.test(normalized) ||
            (verbPattern && verbPattern.test(normalized) && partsOfSpeech(pos).includes("verb")) ||
            (pluralPattern && pluralPattern.test(normalized) && partsOfSpeech(pos).includes("noun"))) return sentence;
      }
    };
  }

  // These supplementary sections are not numbered by sense. Require evidence
  // of the brewed drink in both the selected definition and the sentence.
  function beerExample(match, entry, criteria, container, selector) {
    if (entry.word !== "beer" || !match || match.sentence || !criteria.matchesPos("noun") ||
        !/\b(?:malt(?:ed)?|hops|barley|grain)\b/i.test(match.definition)) return;
    for (const node of container.querySelectorAll(selector)) {
      const sentence = criteria.sentence(node.textContent, "noun");
      if (!sentence || /\b(?:root|birch|ginger|non-?alcoholic|alcohol-free)\b/i.test(sentence)) continue;
      if (/\b(?:brew(?:s|ed|ing)? (?:its own |their own |the )?|draught |draft |pints? of (?:strong )?)beer\b/i.test(sentence)) {
        match.sentence = sentence;
        return;
      }
    }
  }

  // Entry-level editorial examples are only unambiguous for a single main sense.
  function singleSenseExample(match, entry, criteria, senses, container, selector) {
    if (!match || match.sentence || match.needsSupport || senses.length !== 1 ||
        entry.word !== entry.terms[0] || entry.terms.length !== 1 || criteria.hint) return;
    for (const node of container.querySelectorAll(selector)) {
      const sentence = criteria.sentence(node.textContent, senses[0].pos);
      if (sentence) {
        match.sentence = sentence;
        return;
      }
    }
  }

  const longmanBase = "https://www.ldoceonline.com/dictionary/";
  const clockPhraseUrl = longmanBase + "one-o-clock-two-o-clock-etc";

  function longmanSource({ term, url }) {
    // The adverb page only points to this expression. Never follow arbitrary links from the HTML.
    if (normalize(term) === "o'clock" && url === longmanBase + "o-clock") return clockPhraseUrl;
    return url.startsWith(longmanBase) && url;
  }

  function longmanSense(html, entry, link) {
    const { term } = link;
    const template = document.createElement("template");
    template.innerHTML = html;
    const criteria = senseCriteria(entry, term);
    const clockPhrase = longmanSource(link) === clockPhraseUrl;
    const beerEntries = [];
    if (clockPhrase && template.content.querySelector('link[rel="canonical"]')?.getAttribute("href") !== clockPhraseUrl) return;
    const senses = [];
    for (const section of template.content.querySelectorAll(".ldoceEntry")) {
      const headword = section.querySelector(".HWD")?.textContent;
      let pos = section.querySelector(".POS")?.textContent;
      if (clockPhrase) {
        const back = section.querySelector('.Tail a.crossRef[href="/dictionary/o-clock"] .REFHWD');
        if (normalize(headword || "") !== "one o'clock/two o'clock etc" || !criteria.matchesWord(back?.textContent)) continue;
        // Only this verified phrase can inherit the POS of the parent adverb.
        pos ??= "adverb";
      } else if (!criteria.matchesWord(headword)) continue;
      if (!criteria.matchesPos(pos)) continue;
      if (entry.word === "beer" && partsOfSpeech(pos).includes("noun")) beerEntries.push(section);
      const definitions = clockPhrase ? ":scope > .Sense > .DEF" : ".Sense .DEF";
      for (const node of section.querySelectorAll(definitions)) {
        const group = node.closest(".Subsense, .Sense");
        if (group.closest(".ldoceEntry") !== section) continue;
        const examples = [...group.querySelectorAll(clockPhrase ? ":scope > .EXAMPLE" : ".EXAMPLE")].filter((item) =>
          item.closest(".Subsense, .Sense") === group);
        senses.push({
          pos, text: node.textContent,
          heading: group.closest(".Sense").querySelector(".SIGNPOST")?.textContent,
          example: examples.map((item) => ({ text: item.textContent }))
        });
      }
    }
    const match = matchSense(entry, term, senses);
    const single = template.content.querySelectorAll(".ldoceEntry");
    if (single.length === 1 && single[0].querySelectorAll(".Sense .DEF").length === 1) {
      singleSenseExample(match, entry, criteria, senses, single[0], ":scope > .Tail > .ColloBox .Collocate > .EXAMPLE");
    }
    if (beerEntries.length === 1) {
      beerExample(match, entry, criteria, beerEntries[0], ":scope > .Tail > .ColloBox .Collocate > .EXAMPLE");
    }
    if (clockPhrase && match?.sentence) match.exampleUrl = clockPhraseUrl;
    return match;
  }

  const commonWords = new Set(("the and but for with from into about that this which when where what who how " +
    "are was were has have had having been being can may will would not used you your they their them its " +
    "other some such often usually especially very more something someone somebody things thing person people").split(" "));

  function keywordRoot(word) {
    const singular = word.replace(/([^aeiou])i(?:es|ed)$/, "$1y").replace(/(ss|sh|ch|x|z|gas)es$/, "$1")
      .replace(/^([a-z]{2,}[^s])s$/, "$1");
    const stem = singular.replace(/^([a-z]{3,})(?:ed|ing)$/, "$1");
    if (stem === singular) return singular;
    // Common spelling changes, e.g. running -> run, riding -> ride, growing -> grow.
    if (/([bdgmnprt])\1$/.test(stem)) return stem.slice(0, -1);
    if (/^[^aeiou]+[aeiou][^aeiouwxy]$/.test(stem)) return stem + "e";
    return stem;
  }

  function keywords(definition) {
    return new Set((normalize(definition).match(/[a-z]{3,}/g) || [])
      .filter((word) => !commonWords.has(word))
      .map(keywordRoot));
  }

  function matchSense(entry, term, senses) {
    if (!Array.isArray(senses)) return;
    const criteria = senseCriteria(entry, term);
    const words = keywords(answers[entry.word].definition);
    for (const word of keywords(term)) words.delete(word);
    let bestScore = 0;
    let best;
    let first;
    for (const sense of senses) {
      if (!criteria.matchesPos(sense?.pos) || typeof sense.text !== "string") continue;
      const definition = sense.text.replace(/\s+/g, " ").trim().replace(/\s*:$/, "");
      if (!definition || /[<>]/.test(definition)) continue;
      const context = (sense.heading || "") + " " + definition;
      if (criteria.hint && !criteria.hint.test(normalize(context))) continue;
      if (entry.word === "bank (money)" && /\b(gambling|games?|chips|casino)\b/i.test(definition)) continue;
      const overlap = [...keywords(context)].filter((word) => words.has(word)).length;
      // Prefer a complete sense/example pair over a wordier version of the same strong match.
      const score = criteria.hint ? 1 + Math.min(4, overlap) : overlap;
      // Never borrow an example from a weaker sense just to fill a gap.
      if ((!score && first) || score < bestScore || (score === bestScore && best?.sentence)) continue;
      let sentence;
      if (Array.isArray(sense.example)) {
        for (const example of sense.example) {
          sentence = criteria.sentence(example?.text, sense.pos);
          if (sentence) break;
        }
      }
      // A WordNet gloss may describe a rare sense. Never accept a first sense on its own.
      if (!score) {
        first = { definition, sentence, needsSupport: true };
        continue;
      }
      if (score === bestScore && !sentence) continue;
      bestScore = score;
      best = { definition, sentence };
    }
    if (best) return best;
    const answer = answers[entry.word];
    const spelling = normalizeApostrophes(term);
    if (answer.pos && !answer.dictionaryExamples && !criteria.hint &&
        normalizeApostrophes(entry.word) === spelling && /^[a-z]+(?:[-'][a-z]+)*$/.test(spelling)) {
      return first;
    }
  }

  const oxfordBase = "https://www.oxfordlearnersdictionaries.com/definition/english/";

  function liveLink(entry, group) {
    if (["Cambridge", "Longman", "Collins", "Merriam-Webster"].includes(group[0]?.name)) return group[0];
    if (group[0]?.name !== "Oxford") return;

    // Oxford has separate pages for parts of speech and some numbered homonyms.
    const criteria = senseCriteria(entry, entry.terms[0]);
    const links = group.filter(({ name, url, pos }) => {
      if (name !== "Oxford" || !url.startsWith(oxfordBase) || !/^[a-z0-9_-]+$/.test(url.slice(oxfordBase.length))) return false;
      const part = pos.replace(/ \d+$/, "");
      return criteria.matchesPos(part);
    });
    const numbered = entry.word.match(/^[a-z]+\d+\b/i)?.[0];
    if (numbered) {
      const match = links.find(({ url }) => url.startsWith(oxfordBase + numbered + "_"));
      if (match) return match;
    }
    if (entry.word === "March") return links.find(({ url }) => url === oxfordBase + "march_3");
    return links[0];
  }

  function oxfordSense(html, entry, link) {
    // The proxy can follow redirects. Only accept the exact Oxford page we requested.
    const template = document.createElement("template");
    template.innerHTML = html;
    const canonical = template.content.querySelector('link[rel="canonical"]');
    if (canonical?.getAttribute("href") !== link.url) return;
    const page = template.content.querySelector(".entry");
    if (!page || page.id !== link.url.slice(oxfordBase.length)) return;
    const word = page.querySelector(".webtop .headword");
    word?.querySelector(".hm")?.remove();
    if (!senseCriteria(entry, link.term).matchesWord(word?.textContent)) return;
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
        pos,
        heading, text: definition.textContent,
        example: Array.from(examples, (node) => ({ text: node.textContent }))
      });
    }
    return matchSense(entry, link.term, senses);
  }

  const proxy = "https://proxy.cors.dev/";
  const collinsFields = encodeURIComponent(JSON.stringify({ count: 99, dicts: [["collins"]] }));
  const collinsParts = {
    N: "noun", V: "verb", ADJ: "adjective", ADV: "adverb", PREP: "preposition",
    CONJ: "conjunction", DET: "determiner", PRON: "pronoun", MODAL: "modal verb",
    AUX: "auxiliary verb", NUM: "number", ORD: "number", EXCLAM: "interjection"
  };

  function collinsSense(data, entry, { term }) {
    // Only use English examples attached to an individual Collins sense.
    const groups = data?.collins?.collins_entries;
    if (!Array.isArray(groups)) return;
    const headword = groups.find((group) => group?.headword === term)?.headword ?? groups[0]?.headword;
    if (!senseCriteria(entry, term).matchesWord(headword)) return;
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
          const text = sense.tran.replace(/<[^>]*>/g, "").split(/(?:\s+(?:\d+|…))?[\u3400-\u9fff（【]/, 1)[0];
          const sentences = sense.exam_sents?.sent;
          const example = Array.isArray(sentences) ? sentences
            .map((s) => s?.eng_sent)
            .filter((s) => typeof s === "string" && !/[\u3400-\u9fff…]|\.{3}/.test(s))
            .map((s) => ({ text: s })) : [];
          senses.push({ pos, text, example });
        }
      }
    }
    return matchSense(entry, term, senses);
  }

  const websterBase = "https://www.merriam-webster.com/dictionary/";

  function websterSense(html, entry, { term }) {
    // Keep remote markup inert and exclude related pages, news and supplementary dictionaries.
    const template = document.createElement("template");
    template.innerHTML = html;
    const page = template.content;
    const canonical = page.querySelector('link[rel="canonical"]')?.getAttribute("href");
    if (!canonical?.startsWith(websterBase)) return;
    const slug = (word) => normalize(word).replaceAll(" ", "-");
    if (slug(decodeURIComponent(canonical.slice(websterBase.length))) !== slug(term)) return;

    const criteria = senseCriteria(entry, term);
    const senses = [];
    for (const section of page.querySelectorAll('.entry-word-section-container[id^="dictionary-entry-"]')) {
      if (!criteria.matchesWord(section.querySelector(".entry-header .hword")?.textContent)) continue;
      const pos = section.querySelector(".entry-header .parts-of-speech")?.textContent;
      if (!criteria.matchesPos(pos)) continue;
      // A .dt can contain a more specific .sdsense with its own definition and examples.
      for (const node of section.querySelectorAll(".vg .sense :is(.dt, .sdsense) > .dtText")) {
        const text = node.textContent.trim().replace(/^:\s*/, "");
        if (/^(see|compare)\b/i.test(text) || /:\s*such as$/i.test(text)) continue;
        const examples = node.parentElement.querySelectorAll(":scope > .sub-content-thread > .ex-sent");
        senses.push({
          pos, text,
          example: Array.from(examples, (item) => ({ text: item.textContent }))
        });
      }
    }
    const match = matchSense(entry, term, senses);
    const main = page.querySelectorAll('.entry-word-section-container[id^="dictionary-entry-"]');
    if (main.length === 1 && main[0].querySelectorAll(".vg .dtText").length === 1) {
      singleSenseExample(match, entry, criteria, senses, page, "#examples .in-sentences > .ex-sent.no-aq");
    }
    beerExample(match, entry, criteria, page, "#examples .in-sentences > .ex-sent.no-aq");
    return match;
  }

  const providers = {
    Oxford: {
      url: (link) => proxy + link.url,
      type: "text/html",
      parse: oxfordSense
    },
    Cambridge: {
      url: (link) => "https://dictionary-api.eliaschen.dev/api/dictionary/en/" +
        encodeURIComponent(link.term.replaceAll(" ", "-")),
      type: "application/json",
      parse(data, entry, { term }) {
        if (senseCriteria(entry, term).matchesWord(data?.word)) return matchSense(entry, term, data?.definition);
        // Cambridge groups May with "may", including the modal verb and a flower.
        if (term === "May" && data?.word === "may" && Array.isArray(data.definition)) {
          const month = data.definition.filter((sense) => sense?.pos === "noun" && /\bfifth month\b/i.test(sense.text));
          return matchSense(entry, term, month);
        }
      }
    },
    Longman: {
      url: longmanSource,
      type: "text/html",
      parse: longmanSense
    },
    Collins: {
      url: ({ term }) => proxy + "https://dict.youdao.com/jsonapi?q=" + encodeURIComponent(term) +
        "&dicts=" + collinsFields,
      source: ({ term }) => "https://dict.youdao.com/w/eng/" + encodeURIComponent(term) + "/#collinsResult",
      type: "application/json",
      parse: collinsSense
    },
    "Merriam-Webster": {
      url: (link) => link.url.startsWith(websterBase) && proxy + link.url,
      type: "text/html",
      parse: websterSense
    }
  };

  function finishLookup(controller) {
    // A canceled request may finish after a new card has started loading.
    if (!pendingLookups.delete(controller) || pendingLookups.size) return;
    $("flashcard").removeAttribute("aria-busy");
    if (loading.open) loading.close();
  }

  function publishSense(entry, anchor, link, { definition, sentence, exampleUrl }) {
    const sense = { definition, sentence, exampleUrl };
    senseCache.set(link.name + ":" + entry.word, sense);
    showSense(anchor, sense, providers[link.name].source?.(link));
  }

  async function loadSense(entry, anchor, link) {
    if (!window.fetch || !window.AbortController) return;
    const provider = providers[link.name];
    const url = provider.url(link);
    if (!url) return;
    const cached = senseCache.get(link.name + ":" + entry.word);
    if (cached) {
      showSense(anchor, cached, provider.source?.(link));
      return cached;
    }
    if (provider.retryAt > Date.now()) return;
    const controller = new AbortController();
    pendingLookups.add(controller);
    controller.signal.addEventListener("abort", () => finishLookup(controller), { once: true });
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
      const result = provider.parse(body, entry, link);
      if (result && !result.needsSupport) publishSense(entry, anchor, link, result);
      return result;
    } catch {
      // The lookup link remains usable when offline, blocked, or navigating away.
    } finally {
      clearTimeout(timer);
      finishLookup(controller);
    }
  }

  // Fill gaps only when three dictionaries share the same two meaningful words.
  // Require an already matched sense to participate if one is available.
  async function loadDictionaries(entry, lookups) {
    const results = await Promise.all(lookups.map(({ anchor, link }) => loadSense(entry, anchor, link)));
    if (!results.some((result) => result?.needsSupport)) return;
    const ignore = new Set([...keywords(entry.terms[0]), "one", "two", "etc", "also", "part", "kind", "type",
      "small", "large", "make", "made", "way", "form", "any", "many", "place", "like", "example"]);
    const rows = [];
    for (const [index, result] of results.entries()) {
      if (!result) continue;
      const { anchor, link } = lookups[index];
      if (!anchor.isConnected) return;
      const words = keywords(result.definition);
      for (const word of ignore) words.delete(word);
      rows.push({ anchor, link, result, words });
    }
    const matched = rows.some((row) => !row.result.needsSupport);
    for (const row of rows) {
      if (!row.result.needsSupport) continue;
      const peers = rows.filter((peer) => peer !== row);
      const supported = peers.some((a, i) => peers.slice(i + 1).some((b) =>
        (!matched || !a.result.needsSupport || !b.result.needsSupport) &&
        [...row.words].filter((word) => a.words.has(word) && b.words.has(word)).length >= 2));
      if (supported) publishSense(entry, row.anchor, row.link, row.result);
    }
  }

  function renderLinks(entry) {
    const links = document.createDocumentFragment();
    const examples = answers[entry.word].dictionaryExamples;
    const lookups = [];
    $("card-definitions").replaceChildren();
    $("card-quotes").replaceChildren();
    // Saved examples can complete all five rows before new links are attached.
    $("card-lookups").replaceChildren();
    for (const [index, group] of dictionaryLinks(entry).entries()) {
      const selected = group.find((link) => examples?.[link.url]);
      const lookup = liveLink(entry, selected ? [selected] : group);
      if (index === 0) {
        // Use the same Oxford entry as the card, including numbered homonyms.
        const oxfordLinks = entry.terms.length > 1
          ? entry.terms.map(term => liveLink(entry, group.filter(link => link.term === term)))
          : [lookup];
        wordLookup.setText($("card-word"), entry.word.replace(", ", " / "), entry.word === entry.terms[0],
          oxfordLinks.filter(Boolean));
      }
      for (const link of group) {
        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.dataset.order = index;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.dataset.label = link.name + (link.detail ? " · " + link.detail : "");
        anchor.textContent = anchor.dataset.label + " ↗";
        anchor.setAttribute("aria-label", anchor.textContent + "（另開分頁）");
        if (link === selected) {
          showSense(anchor, { sentence: examples[link.url] });
        } else {
          links.append(anchor);
        }
        if (link === lookup) lookups.push({ anchor, link });
      }
    }
    $("card-lookups").replaceChildren(links);
    groupAlternateLinks();
    loadDictionaries(entry, lookups);
  }

  function render() {
    wordLookup.close();
    for (const controller of pendingLookups) controller.abort();
    stopSpeech();
    lastClip = null;
    const entry = entries[currentIndex];
    const included = membership(entry);
    $("collins-source").href = providers.Collins.source({ term: entry.terms[0] });
    $("card-sources").textContent = [included.oxford && "Oxford 3000", included.longman && "Longman 3000"]
      .filter(Boolean).join(" · ");
    $("card-pos").textContent = entry.groups.map((group) => group.pos).join(" · ");
    $("card-counter").textContent = `${currentIndex + 1} / ${entries.length.toLocaleString("zh-TW")}`;
    renderLinks(entry);
    $("previous-card").disabled = currentIndex === 0;
    $("next-card").disabled = currentIndex === entries.length - 1;
    $("progress-bar").style.width = `${((currentIndex + 1) / entries.length) * 100}%`;
  }

  function goToCard(nextIndex) {
    if (nextIndex < 0 || nextIndex >= entries.length) return;
    const drawingNext = nextIndex > currentIndex;
    currentIndex = nextIndex;
    render();
    $("card-word").focus({ preventScroll: true });
    document.querySelector(".flashcard-panel").scrollIntoView({ block: "start" });
    if (drawingNext && pendingLookups.size) {
      $("flashcard").setAttribute("aria-busy", "true");
      loading.showModal();
    }
  }

  $("play-word").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("replay-audio").addEventListener("click", () => speak(entries[currentIndex].terms.join(", ")));
  $("previous-card").addEventListener("click", () => goToCard(currentIndex - 1));
  $("next-card").addEventListener("click", () => goToCard(currentIndex + 1));
  $("restart-session").addEventListener("click", () => {
    shuffle();
    goToCard(0);
  });
  document.querySelector(".speech-settings").addEventListener("change", stopSpeech);
  window.addEventListener("pagehide", stopSpeech);
  shuffle();
  render();
})();
