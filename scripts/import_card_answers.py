"""Build the offline answer set from NLTK's WordNet 3.0 zip and local notes."""

import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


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


def build(archive):
    words = combined_words()
    notes = json.loads((ROOT / "scripts/card-notes.json").read_text(encoding="utf-8"))
    examples = json.loads((ROOT / "scripts/dictionary-examples.json").read_text(encoding="utf-8"))
    index = read_glosses(archive, {e["terms"][0].lower() for e in words})
    answers = {}
    for entry in words:
        word = entry["word"]
        answer = {"definition": notes[word]["definition"]} if word in notes else wordnet_answer(entry, index)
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
    print(f"{len(answers)} cards, {sum(map(len, examples.values()))} dictionary examples for {len(examples)} cards")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wordnet_zip", type=Path)
    with ZipFile(parser.parse_args().wordnet_zip) as archive:
        build(archive)
