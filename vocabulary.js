"use strict";

(() => {
  const normalizeApostrophes = (text) => text.replace(/[’‘ʼ＇]/g, "'");
  const normalize = (text) => normalizeApostrophes(text).toLowerCase().trim().replace(/\s+/g, " ");
  const oxford = window.OXFORD_WORDS;
  const longman = window.LONGMAN_WORDS;
  const shared = new Set(window.SHARED_TERMS);
  const linksFor = (entry) => entry.oxfordLinks ?? window.OXFORD_LINKS?.[entry.word];

  function validEntry(entry) {
    const links = linksFor(entry);
    return entry.word && Array.isArray(entry.terms) && entry.terms.length &&
      Array.isArray(entry.groups) && entry.groups.length && entry.groups.every((group) => group.pos) &&
      Array.isArray(links) && (links.length || entry.oxfordSearch) &&
      links.every((link) => link.term && link.pos && link.url);
  }
  if (!Array.isArray(oxford) || oxford.length !== 3000 || !oxford.every(validEntry) ||
      !Array.isArray(longman) || longman.length !== 3160 || !longman.every(validEntry) ||
      shared.size !== 2582) return;

  // Preserve Oxford's separate senses in the combined view and add new spellings once.
  const all = oxford.concat(longman.filter((entry) => !shared.has(normalize(entry.word))));
  if (all.length !== 3578) return;
  function membership(entry, term = entry.terms[0]) {
    const both = shared.has(normalize(term));
    return { oxford: both || !entry.oxfordLinks, longman: both || !!entry.oxfordLinks };
  }

  function regularPlural(term) {
    if (!/^[a-z]+$/.test(term) || /(?:s|f|fe|o)$/.test(term)) return;
    if (/[^aeiou]y$/.test(term)) return term.slice(0, -1) + "ies";
    return term + (/(?:ch|sh|x|z)$/.test(term) ? "es" : "s");
  }

  function longmanUrl(term) {
    const slug = normalize(term).replace(/[ ']/g, "-");
    return "https://www.ldoceonline.com/dictionary/" + encodeURIComponent(slug);
  }

  const dictionaries = [
    { name: "Cambridge", url: (term) => `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(term.replaceAll(" ", "-"))}` },
    { name: "Longman", url: longmanUrl },
    { name: "Collins", url: (term) => `https://www.collinsdictionary.com/dictionary/english/${encodeURIComponent(term.replaceAll(" ", "-"))}` },
    { name: "Merriam-Webster", url: (term) => `https://www.merriam-webster.com/dictionary/${encodeURIComponent(term)}` }
  ];

  function dictionaryLinks(entry) {
    const links = linksFor(entry);
    const oxfordLinks = links.map((link) => {
      const variants = links.filter((other) => other.term === link.term && other.pos === link.pos);
      const suffix = variants.length > 1 ? ` ${variants.indexOf(link) + 1}` : "";
      const detail = entry.terms.length > 1 ? link.term : link.pos + suffix;
      return { name: "Oxford", term: link.term, url: link.url, pos: link.pos + suffix,
        detail: links.length > 1 || entry.oxfordSearch ? detail : "" };
    });
    if (entry.oxfordSearch) {
      const term = entry.terms[0];
      oxfordLinks.push({ name: "Oxford 搜尋", term,
        url: `https://www.oxfordlearnersdictionaries.com/search/english/?q=${encodeURIComponent(term)}` });
    }
    const otherLinks = dictionaries.map((dictionary) => entry.terms.map((term) => ({
      name: dictionary.name, term, detail: entry.terms.length > 1 ? term : "",
      url: dictionary.name === "Cambridge" && entry.cambridge ? entry.cambridge.url : dictionary.url(term)
    })));
    return [oxfordLinks, ...otherLinks];
  }

  window.vocabulary = {
    lists: { all, oxford, longman }, normalize, normalizeApostrophes, membership, dictionaryLinks, longmanUrl, regularPlural
  };
})();
