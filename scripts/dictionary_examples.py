"""Match example sources to the same entries and links as vocabulary.js."""

import csv
import re
from collections import Counter
from urllib.parse import quote

DICTIONARIES = ("Oxford", "Cambridge", "Longman", "Collins", "Merriam-Webster")


def sources(entry, oxford):
    """Return {dictionary: {official URL: term}}. Preserve annotated card keys separately."""
    groups = {name: {} for name in DICTIONARIES}
    for link in entry.get("oxfordLinks", oxford.get(entry["word"], [])):
        groups["Oxford"][link["url"]] = link["term"]
    if entry.get("oxfordSearch"):
        term = entry["terms"][0]
        groups["Oxford"]["https://www.oxfordlearnersdictionaries.com/search/english/?q=" +
                         quote(term, safe="'")] = term
    for term in entry["terms"]:
        slug = quote(term.replace(" ", "-"), safe="'")
        cambridge = f"https://dictionary.cambridge.org/dictionary/english/{slug}"
        groups["Cambridge"][entry.get("cambridge", {}).get("url", cambridge)] = term
        longman_slug = quote(re.sub(r"[ '’]", "-", term.lower()))
        groups["Longman"][f"https://www.ldoceonline.com/dictionary/{longman_slug}"] = term
        groups["Collins"][f"https://www.collinsdictionary.com/dictionary/english/{slug}"] = term
        groups["Merriam-Webster"]["https://www.merriam-webster.com/dictionary/" +
                                  quote(term, safe="'")] = term
    if not all(groups.values()):
        raise ValueError(f"Missing lookup for {entry['word']}")
    return groups


def matches_sentence(term, text):
    if not isinstance(text, str) or not re.fullmatch(r"""["“‘']?[A-Z].+[.!?]["”’']?""", text):
        return False
    if "<" in text or ">" in text:
        return False
    pattern = r"(?<!\w)" + re.escape(term.replace("’", "'")) + r"(?!\w)"
    return bool(re.search(pattern, text.replace("’", "'"), 0 if term[0].isupper() else re.I))


def check_examples(catalog, examples):
    """Validate every saved citation before building the public card data."""
    counts = Counter()
    citations = {}
    for word, saved in examples.items():
        if word not in catalog or not isinstance(saved, dict) or not saved:
            raise ValueError(f"Invalid or empty example entry: {word}")
        seen = set()
        for url, text in saved.items():
            name = next((n for n, urls in catalog[word].items() if url in urls), None)
            if not name or "/search/" in url:
                raise ValueError(f"Unmatched citation for {word}: {url}")
            if name in seen:
                raise ValueError(f"Duplicate {name} example for {word}")
            if not matches_sentence(catalog[word][name][url], text):
                raise ValueError(f"Expected a complete sentence containing the term for {word} ({name})")
            previous = citations.setdefault((url, text), word)
            if previous != word:
                raise ValueError(f"Same citation used for distinct cards: {previous}, {word}")
            seen.add(name)
            counts[name] += 1
    return counts


def export_csv(path, entries, catalog, examples):
    """One row per card and dictionary, including all link-only cases."""
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["word", "pos", "dictionary", "term", "url", "example", "other_urls"])
        for entry in entries:
            word = entry["word"]
            pos = " / ".join(g["pos"] for g in entry["groups"])
            saved = examples.get(word, {})
            for name, urls in catalog[word].items():
                url = next((u for u in urls if u in saved), next(iter(urls)))
                writer.writerow([word, pos, name, urls[url], url, saved.get(url, ""),
                                 " | ".join(u for u in urls if u != url)])


def merge_csv(path, entries, catalog, examples):
    """Merge the first usable candidate per source without deleting existing quotes."""
    merged = {word: dict(saved) for word, saved in examples.items()}
    parts = {entry["word"]: " / ".join(g["pos"] for g in entry["groups"]) for entry in entries}
    skipped = 0
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not {"word", "dictionary", "url", "example"} <= set(reader.fieldnames or []):
            raise ValueError("Expected CSV headers: word,dictionary,url,example")
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"Malformed CSV row {reader.line_num}")
            text = row["example"].strip()
            if not text:
                continue
            word, name, url = (row[key].strip() for key in ("word", "dictionary", "url"))
            urls = catalog.get(word, {}).get(name, {})
            if (url not in urls or "/search/" in url or
                    (row.get("term") and row["term"] != urls[url]) or
                    (row.get("pos") and row["pos"] != parts[word])):
                raise ValueError(f"Mismatched card or citation at row {reader.line_num}: {word}, {name}")
            if not matches_sentence(urls[url], text):
                skipped += 1
                continue
            saved = merged.setdefault(word, {})
            if not saved.keys() & urls.keys():
                saved[url] = text
    return merged, skipped
