"use strict";

(() => {
  const panel = document.getElementById("word-lookup");
  const card = document.getElementById("flashcard");
  const closeButton = document.getElementById("lookup-close");
  const term = document.getElementById("lookup-term");
  const dictionaries = [
    ["Oxford Learner's Dictionaries", "https://www.oxfordlearnersdictionaries.com/search/english/?q="],
    ["Cambridge Dictionary", "https://dictionary.cambridge.org/search/english/direct/?q="],
    ["Longman Dictionary", "https://www.ldoceonline.com/search/english/direct/?q="],
    ["Collins Dictionary", "https://www.collinsdictionary.com/dictionary/english/", (text) => text.replaceAll(" ", "-")],
    ["Merriam-Webster Dictionary", "https://www.merriam-webster.com/dictionary/"]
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

  function wordButton(word) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lookup-word";
    button.textContent = word;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", panel.id);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-describedby", "lookup-hint");
    return button;
  }

  // Only render the card's three plain-text fields. Never rewrite existing links or controls.
  const address = /(?:[a-z]+:\/\/|www\.|mailto:)[^\s<>"，。！？]+|(?:[\w.+-]+@)?(?:[\w-]+\.)+[a-z]{2,}(?:[/?#][^\s<>"，。！？]*)?/gi;
  const word = /\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:['’‘ʼ‐‑-]\p{Script=Latin}[\p{Script=Latin}\p{M}]*)*/gu;

  function setText(element, text, wholeHeadword = false) {
    if (wholeHeadword) {
      element.replaceChildren(wordButton(text));
      return;
    }
    const fragment = document.createDocumentFragment();
    function addWords(part) {
      let last = 0;
      for (const match of part.matchAll(word)) {
        fragment.append(part.slice(last, match.index), wordButton(match[0]));
        last = match.index + match[0].length;
      }
      fragment.append(part.slice(last));
    }
    let start = 0;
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
    const query = original.normalize("NFC").replace(/[’‘ʼ]/g, "'").replace(/[‐‑]/g, "-");
    dictionaries.forEach(([, base, format], index) => {
      const value = format ? format(query) : query;
      links[index].href = base + encodeURIComponent(value).replaceAll("'", "%27");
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
