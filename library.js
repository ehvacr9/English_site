"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  if (!window.vocabulary) {
    console.error("Vocabulary or dictionary link data is missing or incomplete.");
    $("library-error").textContent = "無法載入完整詞庫，請重新整理頁面或檢查網路。你仍可從側邊連結查閱 PDF 詞表。";
    $("library-error").hidden = false;
    $("results-status").textContent = "詞庫載入失敗";
    return;
  }

  const pageSize = 50;
  let pageNumber = 1;
  const { lists, normalize, membership, dictionaryLinks } = window.vocabulary;
  const collator = new Intl.Collator("en");
  const sorted = Object.fromEntries(Object.entries(lists).map(([source, words]) =>
    [source, [...words].sort((a, b) => collator.compare(normalize(a.terms[0]), normalize(b.terms[0])))]));
  let filtered = sorted.all;

  function externalLink(text, href, label) {
    const link = document.createElement("a");
    link.textContent = text;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `${label}（另開分頁）`);
    return link;
  }

  function markWordlistLink(link, list) {
    link.classList.add(`wordlist-${list}-included`);
    link.title = `收錄於 ${list === "oxford" ? "Oxford" : "Longman"} 3000 詞表。`;
    link.setAttribute("aria-label", link.title + link.getAttribute("aria-label"));
  }

  function render() {
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const start = (pageNumber - 1) * pageSize;
    const body = $("vocabulary-body");
    const fragment = document.createDocumentFragment();
    for (const entry of filtered.slice(start, start + pageSize)) {
      const row = document.createElement("tr");
      const word = document.createElement("th");
      word.scope = "row";
      const text = document.createElement("span");
      text.lang = "en";
      text.textContent = entry.word;
      word.append(text);
      const pos = document.createElement("td");
      for (const group of entry.groups) {
        const part = document.createElement("div");
        part.className = "pos-group";
        part.lang = "en";
        part.textContent = group.pos;
        pos.append(part);
      }
      row.append(word, pos);
      for (const links of dictionaryLinks(entry)) {
        const cell = document.createElement("td");
        for (const link of links) {
          const isOxford = link.name.startsWith("Oxford");
          const label = link.name + (!isOxford && link.detail ? ` ·\u00a0${link.term}` : "");
          const anchor = externalLink(`${label}\u00a0↗`, link.url,
            `${entry.word}：${link.name} ${link.term} ${link.pos || ""}`.trim());
          if (isOxford && link.detail) {
            const detail = document.createElement("span");
            detail.className = "oxford-detail";
            detail.lang = "en";
            detail.textContent = link.detail;
            anchor.append(detail);
          }
          const included = membership(entry, link.term);
          if (isOxford && included.oxford) markWordlistLink(anchor, "oxford");
          if (link.name === "Longman" && included.longman) markWordlistLink(anchor, "longman");
          cell.append(anchor);
        }
        row.append(cell);
      }
      fragment.append(row);
    }
    if (!filtered.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 7;
      cell.className = "empty-results";
      cell.textContent = "沒有符合的詞條，請更換關鍵字、字首或清除篩選。";
      row.append(cell);
      fragment.append(row);
    }
    body.replaceChildren(fragment);
    $("results-status").textContent = filtered.length ? `共 ${filtered.length.toLocaleString("zh-TW")} 筆 · 顯示 ${start + 1}–${Math.min(start + pageSize, filtered.length)} 筆` : "共 0 筆符合條件";
    $("page-status").textContent = `${pageNumber} / ${pages} 頁`;
    $("previous-page").disabled = pageNumber === 1;
    $("next-page").disabled = pageNumber >= pages;
  }

  function filter() {
    const query = normalize($("word-search").value);
    const initial = $("initial-filter").value;
    const entries = sorted[$("filters").elements.source.value];
    $("list-count").textContent = `${entries.length.toLocaleString("zh-TW")} 筆詞條`;
    filtered = entries.filter((entry) => normalize(entry.word).includes(query) &&
      (!initial || normalize(entry.word).startsWith(initial)));
    pageNumber = 1;
    render();
  }

  $("filters").addEventListener("submit", (event) => event.preventDefault());
  $("word-search").addEventListener("input", filter);
  $("filters").addEventListener("change", (event) => {
    if (event.target.name === "source" || event.target.id === "initial-filter") filter();
  });
  $("filters").addEventListener("reset", () => {
    $("word-search").value = "";
    $("initial-filter").value = "";
    $("filters").elements.source.value = "all";
    filter();
  });
  function turnPage(direction) {
    pageNumber += direction;
    render();
    // Start each page at its first result, including in the stacked mobile layout.
    $("results-status").focus({ preventScroll: true });
    $("results-status").scrollIntoView({ block: "start" });
  }
  $("previous-page").addEventListener("click", () => turnPage(-1));
  $("next-page").addEventListener("click", () => turnPage(1));
  for (const letter of "abcdefghijklmnopqrstuvwxyz") {
    const option = document.createElement("option");
    option.value = letter;
    option.textContent = letter.toUpperCase();
    $("initial-filter").append(option);
  }
  for (const id of ["word-search", "initial-filter", "clear-filters"]) $(id).disabled = false;
  $("source-filter").disabled = false;
  filter();
})();
