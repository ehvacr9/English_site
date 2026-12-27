"""Build the complete Longman library using Longman's own headwords and POS."""

import argparse
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from import_oxford import ROOT
from import_oxford_links import WordlistParser, match_links
from select_words import extract_words


def normalize(term):
    return " ".join(term.lower().replace("\u2019", "'").split())


def longman_entries(longman):
    entries = []
    for entry in longman:
        # The source lists "to" twice, once without a POS and once as "prep".
        parts = dict.fromkeys(part.strip() for group in entry["entries"]
                              for part in group["partOfSpeech"].split(",") if part.strip())
        if not parts:
            raise ValueError(f"Missing Longman part of speech: {entry['word']}")
        entries.append({
            "word": entry["word"],
            "terms": [entry["word"]],
            "groups": [{"pos": part} for part in parts],
            "page": entry["entries"][0]["page"],
        })
    return entries


LONGMAN_POS = {
    "n": "n.", "v": "v.", "adj": "adj.", "adv": "adv.", "prep": "prep.",
    "conj": "conj.", "pron": "pron.", "determiner": "det.", "predeterminer": "det.",
    "possessive determiner": "det.", "interjection": "exclam.", "exclamation": "exclam.",
    "modal": "modal v.", "modal verb": "modal v.", "auxiliary": "auxiliary v.",
    "number": "number", "ordinal number": "number", "indefinite article": "indefinite article",
    "definite article": "definite article", "infinitive marker": "infinitive marker",
}


def saved_oxford_rows():
    """Reuse verified URLs, including those for words outside Oxford 3000."""
    source = (ROOT / "oxford-links.js").read_text(encoding="utf-8")
    links = json.loads(source.split("window.OXFORD_LINKS = ", 1)[1].rstrip(";\n"))
    rows = json.loads((ROOT / "scripts" / "oxford-extra-links.json").read_text(encoding="utf-8"))
    for group in links.values():
        for link in group:
            rows.append({"word": link["term"], "pos": link["pos"],
                         "url": link["url"].removeprefix("https://www.oxfordlearnersdictionaries.com")})
    return rows


def apply_oxford(entries, rows):
    # Match by spelling and POS, never by the annotated Oxford display name.
    queries = []
    for entry in entries:
        groups = [{"pos": LONGMAN_POS[g["pos"]]} for g in entry["groups"] if g["pos"] in LONGMAN_POS]
        queries.append({**entry, "groups": groups})
    links, missing = match_links(queries, rows)
    needs_search = {item["word"] for item in missing}
    for entry in entries:
        entry["oxfordLinks"] = links[entry["word"]]
        entry["oxfordSearch"] = (entry["word"] in needs_search or
                                 any(g["pos"] not in LONGMAN_POS for g in entry["groups"]))


def apply_cambridge(entries, records):
    """Use verified overrides where available. Other terms use the standard URL."""
    index = {}
    for record in records:
        key = normalize(record["word"])
        if key in index:
            raise ValueError(f"Duplicate Cambridge record: {key}")
        if record["status"] not in {"ok", "not-found"}:
            raise ValueError(f"Unverified Cambridge record: {key}")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", record["checked"]):
            raise ValueError(f"Invalid Cambridge check date: {key}")
        url = urlsplit(record["url"])
        if (url.scheme != "https" or url.netloc != "dictionary.cambridge.org" or url.fragment or
                not re.fullmatch(r"/dictionary/english/[a-zA-Z0-9'%_-]+", url.path) or
                (url.query and parse_qs(url.query, keep_blank_values=True) != {"q": [record["word"]]})):
            raise ValueError(f"Unexpected Cambridge source URL: {record['url']}")
        index[key] = record
    if index.keys() - {normalize(entry["word"]) for entry in entries}:
        raise ValueError("Cambridge record outside the Longman vocabulary")
    for entry in entries:
        record = index.get(normalize(entry["word"]))
        if record:
            entry["cambridge"] = {"url": record["url"], "checked": record["checked"], "status": record["status"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--oxford-html", type=Path,
                        help="Optional official Oxford wordlist HTML for additional verified POS links")
    parser.add_argument("--cambridge-json", type=Path, default=ROOT / "scripts" / "cambridge-links.json",
                        help="Saved Cambridge dictionary URLs and verification dates")
    args = parser.parse_args()
    entries = longman_entries(extract_words())
    if len(entries) != 3160 or len({normalize(e["word"]) for e in entries}) != len(entries):
        raise ValueError("Expected 3160 distinct Longman headwords")
    rows = saved_oxford_rows()
    if args.oxford_html:
        wordlist = WordlistParser()
        wordlist.feed(args.oxford_html.read_text(encoding="utf-8"))
        if len(wordlist.rows) < 3000:
            raise ValueError("Incomplete Oxford link source")
        rows.extend(wordlist.rows)
    apply_oxford(entries, rows)
    apply_cambridge(entries, json.loads(args.cambridge_json.read_text(encoding="utf-8")))
    output = "// Generated by scripts/import_longman.py from longman_3000_list.pdf.\n"
    output += "window.LONGMAN_WORDS = " + json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "longman-words.js").write_text(output, encoding="utf-8")
    print(f"Longman: {len(entries)} headwords, {sum(len(e['oxfordLinks']) for e in entries)} Oxford links, "
          f"{sum(e['oxfordSearch'] for e in entries)} entries with a search option.")
