"""Build the offline answer set from NLTK's WordNet 3.0 zip and local notes."""

import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile

from dictionary_examples import DICTIONARIES, check_examples, export_csv, merge_csv, sources

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "scripts/dictionary-examples.json"


def data(filename):
    source = (ROOT / filename).read_text(encoding="utf-8")
    return json.loads(source.split(" = ", 1)[1].rstrip(";\n"))


def combined_words():
    shared = set(data("wordlist-membership.js"))
    return data("oxford-words.js") + [
        e for e in data("longman-words.js") if e["word"].lower() not in shared
    ]


def read_glosses(archive, terms):
    # WordNet's index lists synset offsets in sense order, most common first.
    index = {}
    for part in ["noun", "verb", "adj", "adv"]:
        lines = archive.read("wordnet/data." + part).decode().splitlines()
        glosses = {line[:8]: line.split("|", 1)[1].strip() for line in lines if line[0].isdigit()}
        for row in archive.read("wordnet/index." + part).decode().splitlines():
            if row.startswith(" "):
                continue
            fields = row.split()
            term = fields[0].replace("_", " ")
            if term in terms:
                index[term, part] = glosses[fields[-int(fields[2])]]
    return index


def wordnet_answer(entry, index):
    term = entry["terms"][0].lower()
    for group in entry["groups"]:
        for part in re.split("[,/]", group["pos"]):
            part = part.strip().rstrip(".")
            pos = {"v": "verb", "n": "noun", "number": "adj"}.get(part, part)
            gloss = index.get((term, pos))
            if not gloss:
                continue
            definition = re.split(r';\s*"', gloss, maxsplit=1)[0].strip().replace("_", " ")
            return {"definition": definition, "pos": part}
    raise ValueError(f"Missing local note for {entry['word']}")


def note_answer(entry, note):
    answer = {"definition": note["definition"]}
    if "pos" in note:
        parts = {part.strip().rstrip(".") for group in entry["groups"] for part in re.split("[,/]", group["pos"])}
        if note["pos"] not in parts:
            raise ValueError(f"Invalid part of speech for {entry['word']}: {note['pos']}")
        answer["pos"] = note["pos"]
    return answer


def build(archive, words, examples):
    notes = json.loads((ROOT / "scripts/card-notes.json").read_text(encoding="utf-8"))
    index = read_glosses(archive, {e["terms"][0].lower() for e in words})
    answers = {}
    for entry in words:
        word = entry["word"]
        answer = note_answer(entry, notes[word]) if word in notes else wordnet_answer(entry, index)
        # An example belongs to a specific entry and a specific dictionary URL.
        if word in examples:
            answer["dictionaryExamples"] = examples[word]
        answers[word] = answer
    if len(answers) != 3578 or (notes.keys() | examples.keys()) - answers.keys():
        raise ValueError("Check vocabulary and card note coverage")
    license_text = archive.read("wordnet/LICENSE").decode().strip()
    if not license_text.startswith("WordNet Release 3.0"):
        raise ValueError("Expected WordNet 3.0")
    notice = "\n".join(line.rstrip() for line in license_text.splitlines()) + "\n"
    (ROOT / "wordnet-license.txt").write_text(notice, encoding="utf-8")
    header = "/* English glosses adapted from WordNet 3.0 and local notes. Examples credited by URL.\n" + notice + "*/\n"
    output = "window.CARD_ANSWERS = " + json.dumps(answers, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "card-answers.js").write_text(header + output, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wordnet_zip", nargs="?", type=Path, help="Rebuild card-answers.js from WordNet 3.0")
    parser.add_argument("--export-csv", type=Path, help="Write one row per card and dictionary")
    parser.add_argument("--import-csv", type=Path, help="Merge new verified examples and rebuild the cards")
    args = parser.parse_args()
    if args.import_csv and not args.wordnet_zip:
        parser.error("--import-csv requires wordnet_zip")
    if args.export_csv and args.export_csv.exists():
        parser.error("Choose a new CSV filename to avoid overwriting existing data")
    words = combined_words()
    oxford = data("oxford-links.js")
    catalog = {entry["word"]: sources(entry, oxford) for entry in words}
    if len(catalog) != 3578:
        raise ValueError("Expected 3578 unique card names")
    saved = json.loads(EXAMPLES.read_text(encoding="utf-8"))
    examples = saved
    if args.import_csv:
        examples, skipped = merge_csv(args.import_csv, words, catalog, examples)
        print(f"Skipped {skipped} incomplete or unmatched sentences")
    counts = check_examples(catalog, examples)
    if args.wordnet_zip:
        with ZipFile(args.wordnet_zip) as archive:
            build(archive, words, examples)
        if examples != saved:
            EXAMPLES.write_bytes((json.dumps(examples, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    if args.export_csv:
        export_csv(args.export_csv, words, catalog, examples)
    total = len(catalog) * len(DICTIONARIES)
    complete = sum(len(saved) == len(DICTIONARIES) for saved in examples.values())
    print(f"{len(catalog)} cards, {len(examples)} with examples, {complete} with all five dictionaries")
    print(f"{sum(counts.values())} offline examples, {total - sum(counts.values())} link-only slots")
    for name in DICTIONARIES:
        print(f"{name}: {counts[name]} / {len(catalog)}")
