import csv
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from dictionary_examples import DICTIONARIES, check_examples, export_csv, matches_sentence, merge_csv, sources
from import_card_answers import ROOT, combined_words, data, note_answer


class CardAnswersTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.words = combined_words()
        oxford = data("oxford-links.js")
        cls.catalog = {entry["word"]: sources(entry, oxford) for entry in cls.words}
        cls.examples = json.loads((ROOT / "scripts/dictionary-examples.json").read_text(encoding="utf-8"))
        cls.source = (ROOT / "card-answers.js").read_text(encoding="utf-8")
        cls.answers = json.loads(cls.source.split("window.CARD_ANSWERS = ", 1)[1].rstrip(";\n"))

    def test_complete_combined_library(self):
        self.assertEqual(len(self.words), 3578)
        self.assertEqual(len(self.answers), 3578)
        self.assertEqual(set(self.answers), {e["word"] for e in self.words})
        self.assertIn("absence", self.answers)
        self.assertIn("a, an", self.answers)
        self.assertNotIn("an", self.answers)
        self.assertNotEqual(self.answers["bank (money)"], self.answers["bank (river)"])

    def test_definitions_only_from_notes_and_wordnet(self):
        for word, answer in self.answers.items():
            self.assertTrue(answer["definition"].strip(), word)
            self.assertNotIn("examples", answer, word)
        notes = json.loads((ROOT / "scripts/card-notes.json").read_text(encoding="utf-8"))
        for word, note in notes.items():
            self.assertEqual(self.answers[word]["definition"], note["definition"], word)
            self.assertEqual(self.answers[word].get("pos"), note.get("pos"), word)

    def test_note_pos_must_match_the_card(self):
        soil = next(entry for entry in self.words if entry["word"] == "soil")
        self.assertEqual(self.answers["soil"]["pos"], "n")
        self.assertIn("plants", self.answers["soil"]["definition"])
        with self.assertRaisesRegex(ValueError, "Invalid part of speech for soil"):
            note_answer(soil, {"definition": "to make dirty", "pos": "v"})

    def test_dictionary_examples_match_card_and_source(self):
        self.assertEqual({word: card["dictionaryExamples"] for word, card in self.answers.items()
                          if "dictionaryExamples" in card}, self.examples)
        counts = check_examples(self.catalog, self.examples)
        self.assertEqual(len(self.examples["ability"]), 5)
        self.assertEqual(set(counts), set(DICTIONARIES))
        self.assertEqual(sum(counts.values()), sum(map(len, self.examples.values())))

    def test_card_source_matrix_round_trip(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "examples.csv"
            export_csv(path, self.words, self.catalog, self.examples)
            with path.open(encoding="utf-8-sig", newline="") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(len(rows), 3578 * 5)
            self.assertEqual({(row["word"], row["dictionary"]) for row in rows},
                             {(word, name) for word in self.answers for name in DICTIONARIES})
            self.assertTrue(all(row["url"].startswith("https://") for row in rows))
            self.assertEqual(merge_csv(path, self.words, self.catalog, {}), (self.examples, 0))
        self.assertEqual(len(self.catalog["a, an"]["Oxford"]), 2)
        self.assertIn("https://www.ldoceonline.com/dictionary/ice-cream", self.catalog["ice cream"]["Longman"])
        self.assertIn("https://www.ldoceonline.com/dictionary/o-clock", self.catalog["o’clock"]["Longman"])
        self.assertIn("https://www.ldoceonline.com/dictionary/may", self.catalog["May"]["Longman"])
        self.assertIn("https://www.merriam-webster.com/dictionary/ice%20cream",
                      self.catalog["ice cream"]["Merriam-Webster"])

    def test_reject_unmatched_and_duplicate_citations(self):
        money, river = "bank (money)", "bank (river)"
        url = next(iter(self.catalog[money]["Longman"]))
        with self.assertRaisesRegex(ValueError, "distinct cards"):
            check_examples(self.catalog, {word: {url: "The bank is nearby."} for word in [money, river]})
        with self.assertRaisesRegex(ValueError, "Unmatched citation"):
            check_examples(self.catalog, {"apple": {url: "An apple fell."}})
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            check_examples(self.catalog, {"map": {url: "Here is a map." for url in self.catalog["map"]["Oxford"]}})
        self.assertTrue(matches_sentence("o'clock", "It is five o’clock."))
        self.assertFalse(matches_sentence("IT", "I need it."))
        self.assertFalse(matches_sentence("apple", "I need a pineapple."))

    def test_csv_chooses_one_complete_sentence_and_preserves_existing(self):
        url = next(iter(self.catalog["ability"]["Cambridge"]))
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "examples.csv"
            with path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(["word", "dictionary", "url", "example"])
                for text in ["", "a special ability", "An ability test.", self.examples["ability"][url]]:
                    writer.writerow(["ability", "Cambridge", url, text])
            self.assertEqual(merge_csv(path, self.words, self.catalog, {}),
                             ({"ability": {url: "An ability test."}}, 1))
            self.assertEqual(merge_csv(path, self.words, self.catalog, self.examples), (self.examples, 1))
            with path.open("a", encoding="utf-8", newline="") as stream:
                csv.writer(stream).writerow(["ability", "Oxford", url, "Wrong source for ability."])
            with self.assertRaisesRegex(ValueError, "Mismatched"):
                merge_csv(path, self.words, self.catalog, {})

    def test_notice_is_included_and_deployed(self):
        notice = (ROOT / "wordnet-license.txt").read_text(encoding="utf-8")
        self.assertIn("Princeton University", notice)
        self.assertIn(notice, self.source)
        workflow = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        for name in ["wordnet-license.txt", "card-answers.js", "vocabulary.js", "flashcards.html"]:
            self.assertIn(name, workflow)


if __name__ == "__main__":
    unittest.main()
