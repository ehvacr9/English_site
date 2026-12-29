"use strict";

(() => {
  if (!window.vocabulary) return;
  const { lists, longmanUrl, normalize, normalizeApostrophes, regularPlural } = window.vocabulary;
  const panel = document.getElementById("word-lookup");
  const card = document.getElementById("flashcard");
  const closeButton = document.getElementById("lookup-close");
  const term = document.getElementById("lookup-term");
  const encode = (value) => encodeURIComponent(value).replaceAll("'", "%27");
  const punctuation = (value) => normalizeApostrophes(value.normalize("NFC")).replace(/[‐‑]/g, "-");

  function oxfordLookup(query, button) {
    if (button.dataset.oxfordUrl) return button.dataset.oxfordUrl;
    // In running text there is no card-specific part of speech. Avoid guessing an entry number.
    const entries = window.OXFORD_LINKS?.[query.replaceAll("'", "’")];
    if (Array.isArray(entries) && entries.length === 1 && entries[0].term === query) return entries[0].url;
    return "https://www.oxfordlearnersdictionaries.com/search/english/?q=" + encode(query);
  }

  // Longman's direct search can select unrelated compounds for plurals (plants → assembly plant).
  const longmanTerms = new Set(lists.longman.map(entry => normalize(entry.terms[0])));
  const plurals = new Map();
  for (const { terms, groups } of lists.longman) {
    if (!groups.some(group => group.pos === "n")) continue;
    const plural = regularPlural(terms[0]);
    if (plural) plurals.set(plural, plurals.has(plural) ? null : terms[0]);
  }
  for (const { terms } of lists.oxford) {
    for (const spelling of terms) plurals.delete(normalize(spelling));
  }

  function longmanLookup(query) {
    const key = normalize(query);
    if (longmanTerms.has(key)) return longmanUrl(key);
    const singular = plurals.get(key);
    if (singular) return longmanUrl(singular);
    return "https://www.ldoceonline.com/search/english/direct/?q=" + encode(query);
  }

  const dictionaries = [
    ["Oxford Learner's Dictionaries", oxfordLookup],
    ["Cambridge Dictionary", query => "https://dictionary.cambridge.org/search/english/direct/?q=" + encode(query)],
    ["Longman Dictionary", longmanLookup],
    ["Collins Dictionary", query => "https://www.collinsdictionary.com/dictionary/english/" + encode(query.replaceAll(" ", "-"))],
    ["Merriam-Webster Dictionary", query => "https://www.merriam-webster.com/dictionary/" + encode(query)]
  ];
  const links = dictionaries.map(([name]) => {
    const link = document.createElement("a");
    link.textContent = name;
    link.lang = "en";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.getElementById("lookup-links").append(link);
    return link;
  });
  let trigger;

  function wordButton(word, oxfordLinks) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lookup-word";
    button.textContent = word;
    const target = oxfordLinks?.find(link => link.term === punctuation(word));
    if (target) button.dataset.oxfordUrl = target.url;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", panel.id);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-describedby", "lookup-hint");
    return button;
  }

  // Only render the card's three plain-text fields. Never rewrite existing links or controls.
  const address = /(?:[a-z]+:\/\/|www\.|mailto:)[^\s<>"，。！？]+|(?:[\w.+-]+@)?(?:[\w-]+\.)+[a-z]{2,}(?:[/?#][^\s<>"，。！？]*)?/gi;
  const word = /\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:['’‘ʼ＇‐‑-]\p{Script=Latin}[\p{Script=Latin}\p{M}]*)*/gu;

  function setText(element, text, wholeHeadword = false, oxfordLinks) {
    if (wholeHeadword) {
      element.replaceChildren(wordButton(text, oxfordLinks));
      return;
    }
    const fragment = document.createDocumentFragment();
    const annotation = text.indexOf("(");
    let start = 0;
    function addWords(part) {
      let last = 0;
      for (const match of part.matchAll(word)) {
        // The second "lie" in "lie2 (tell a lie)" is part of the note, not the headword.
        const inNote = annotation >= 0 && start + match.index >= annotation;
        fragment.append(part.slice(last, match.index), wordButton(match[0], inNote ? undefined : oxfordLinks));
        last = match.index + match[0].length;
      }
      fragment.append(part.slice(last));
    }
    for (const match of text.matchAll(address)) {
      addWords(text.slice(start, match.index));
      fragment.append(match[0]);
      start = match.index + match[0].length;
    }
    addWords(text.slice(start));
    element.replaceChildren(fragment);
  }

  function close(restore = false) {
    if (!trigger) return;
    const previous = trigger;
    trigger = null;
    panel.hidden = true;
    previous.setAttribute("aria-expanded", "false");
    if (restore && previous.isConnected) previous.focus({ preventScroll: true });
  }

  function position() {
    if (!trigger) return;
    const view = window.visualViewport;
    const left = (view?.offsetLeft ?? 0) + 10;
    const top = (view?.offsetTop ?? 0) + 10;
    const width = (view?.width ?? document.documentElement.clientWidth) - 20;
    const height = (view?.height ?? window.innerHeight) - 20;
    const rect = trigger.getBoundingClientRect();
    if (!trigger.isConnected || rect.bottom < top || rect.top > top + height ||
        rect.right < left || rect.left > left + width) {
      close(true);
      return;
    }
    const below = top + height - rect.bottom - 8;
    const above = rect.top - top - 8;
    panel.style.maxWidth = width + "px";
    panel.style.maxHeight = height + "px";
    const before = rect.left - left - 8;
    const after = left + width - rect.right - 8;
    let x, y;
    if (panel.offsetHeight > Math.max(above, below) && panel.offsetWidth <= Math.max(before, after)) {
      // Landscape screens often have more space beside the word.
      x = after >= before ? rect.right + 8 : rect.left - panel.offsetWidth - 8;
      y = rect.top + (rect.height - panel.offsetHeight) / 2;
    } else {
      const down = panel.offsetHeight <= below || below >= above;
      panel.style.maxHeight = Math.min(height, Math.max(130, down ? below : above)) + "px";
      x = rect.left + (rect.width - panel.offsetWidth) / 2;
      y = down ? rect.bottom + 8 : rect.top - panel.offsetHeight - 8;
    }
    panel.style.left = Math.max(left, Math.min(x, left + width - panel.offsetWidth)) + "px";
    panel.style.top = Math.max(top, Math.min(y, top + height - panel.offsetHeight)) + "px";
  }

  function toggle(button) {
    if (trigger === button) return close(true);
    close();
    trigger = button;
    trigger.setAttribute("aria-expanded", "true");
    const original = button.textContent;
    term.textContent = original;
    // Retain case (May/may, IT/it) and normalize punctuation only for the query.
    const query = punctuation(original);
    dictionaries.forEach(([, url], index) => {
      links[index].href = url(query, button);
    });
    panel.hidden = false;
    panel.scrollTop = 0;
    position();
    if (trigger) links[0].focus({ preventScroll: true });
  }

  card.addEventListener("click", (event) => {
    const button = event.target.closest(".lookup-word");
    if (button) toggle(button);
  });
  function dismissOutside(event) {
    if (trigger && !trigger.contains(event.target) && !panel.contains(event.target)) close();
  }
  document.addEventListener("pointerdown", dismissOutside);
  document.addEventListener("focusin", dismissOutside);
  document.addEventListener("click", dismissOutside);
  closeButton.addEventListener("click", () => close(true));
  panel.addEventListener("click", (event) => {
    if (event.target.closest("a")) close(true);
  });
  document.addEventListener("keydown", (event) => {
    if (!trigger) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === "Tab" && (event.shiftKey ? event.target === closeButton : event.target === links.at(-1))) {
      close(true);
      return;
    }
    const index = links.indexOf(event.target);
    if (index === -1) return;
    const keys = { ArrowDown: (index + 1) % links.length, ArrowUp: (index + links.length - 1) % links.length,
      Home: 0, End: links.length - 1 };
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      links[keys[event.key]].focus();
    }
  });

  // Live dictionary responses can move a word even when the viewport does not change.
  if (window.ResizeObserver) new ResizeObserver(position).observe(card);
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true });
  window.visualViewport?.addEventListener("resize", position);
  window.visualViewport?.addEventListener("scroll", position);
  window.wordLookup = { setText, close };
})();
