import json
import unittest

from import_longman import (LONGMAN_POS, apply_cambridge, apply_oxford,
                            longman_entries, normalize, saved_oxford_rows)
from import_oxford import ROOT
from import_oxford_links import POS
from select_words import extract_words


class LongmanImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.longman = extract_words()
        source = (ROOT / "longman-words.js").read_text(encoding="utf-8")
        cls.generated = json.loads(source.split("window.LONGMAN_WORDS = ", 1)[1].rstrip(";\n"))
        cls.by_word = {entry["word"]: entry for entry in cls.generated}

    def test_all_longman_headwords_and_parts_preserved(self):
        self.assertEqual(len(self.generated), 3160)
        self.assertEqual(len(self.by_word), len(self.generated))
        self.assertEqual(set(self.by_word), {item["word"] for item in self.longman})
        for raw in self.longman:
            entry = self.by_word[raw["word"]]
            self.assertEqual(entry["terms"], [raw["word"]])
            self.assertEqual(entry["page"], raw["entries"][0]["page"])
            parts = []
            for row in raw["entries"]:
                for pos in row["partOfSpeech"].split(","):
                    if pos.strip() and pos.strip() not in parts:
                        parts.append(pos.strip())
            self.assertTrue(parts)
            self.assertEqual(entry["groups"], [{"pos": pos} for pos in parts])

    def test_overlap_uses_longman_parts_and_spelling(self):
        for word in ["a", "an", "absence", "bank", "o'clock", "according to"]:
            self.assertIn(word, self.by_word)
        self.assertNotIn("a, an", self.by_word)
        self.assertNotIn("bank (money)", self.by_word)
        self.assertEqual(self.by_word["map"]["groups"], [{"pos": "n"}])
        self.assertEqual(self.by_word["to"]["groups"], [{"pos": "prep"}])
        self.assertEqual(self.by_word["about"]["groups"], [{"pos": "prep"}, {"pos": "adv"}])
        self.assertEqual([link["pos"] for link in self.by_word["map"]["oxfordLinks"]], ["noun"])
        self.assertTrue(self.by_word["a"]["oxfordSearch"])

    def test_oxford_links_only_for_matching_parts(self):
        for entry in self.generated:
            links = entry["oxfordLinks"]
            self.assertTrue(links or entry["oxfordSearch"])
            allowed = [POS[LONGMAN_POS[group["pos"]]] for group in entry["groups"]]
            self.assertEqual(len(links), len({(link["pos"], link["url"]) for link in links}))
            for link in links:
                self.assertEqual(normalize(link["term"]), normalize(entry["word"]))
                self.assertTrue(any(link["pos"] in choices for choices in allowed))
                self.assertRegex(link["url"], r"^https://www\.oxfordlearnersdictionaries\.com/definition/english/[a-zA-Z0-9_'%.-]+$")
            missing = any(not any(link["pos"] in choices for link in links) for choices in allowed)
            self.assertEqual(entry["oxfordSearch"], missing, entry["word"])

    def test_cambridge_overrides_are_optional_and_validated(self):
        entries = [{"word": "abuse"}, {"word": "bank"}]
        record = {"word": "abuse", "url": "https://dictionary.cambridge.org/dictionary/english/abuse",
                  "checked": "2026-11-03", "status": "ok"}
        apply_cambridge(entries, [record])
        self.assertNotIn("cambridge", entries[1])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            apply_cambridge(entries, [record, record])
        with self.assertRaisesRegex(ValueError, "outside"):
            apply_cambridge([], [record])
        with self.assertRaisesRegex(ValueError, "Unexpected"):
            apply_cambridge(entries, [{**record, "url": "https://example.org/abuse"}])

    def test_generated_data_matches_saved_metadata(self):
        records = json.loads((ROOT / "scripts" / "cambridge-links.json").read_text(encoding="utf-8"))
        expected = longman_entries(self.longman)
        apply_oxford(expected, saved_oxford_rows())
        apply_cambridge(expected, records)
        self.assertEqual(sum("cambridge" in e for e in expected), 578)
        self.assertEqual(len(self.generated), len(expected))
        for entry, generated in zip(expected, self.generated):
            self.assertEqual(entry, generated)


if __name__ == "__main__":
    unittest.main()
