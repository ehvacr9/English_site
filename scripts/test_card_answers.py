import json
import unittest

from import_card_answers import ROOT, combined_words


class CardAnswersTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.words = combined_words()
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

    def test_answers_and_examples(self):
        for word, answer in self.answers.items():
            self.assertTrue(answer["definition"].strip(), word)
            self.assertIsInstance(answer["examples"], list)
            for example in answer["examples"]:
                self.assertTrue(example.strip(), word)
        notes = json.loads((ROOT / "scripts/card-notes.json").read_text(encoding="utf-8"))
        for word, note in notes.items():
            self.assertEqual(self.answers[word], note, word)

    def test_notice_is_included_and_deployed(self):
        notice = (ROOT / "wordnet-license.txt").read_text(encoding="utf-8")
        self.assertIn("Princeton University", notice)
        self.assertIn(notice, self.source)
        workflow = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        for name in ["wordnet-license.txt", "card-answers.js", "vocabulary.js", "flashcards.html"]:
            self.assertIn(name, workflow)


if __name__ == "__main__":
    unittest.main()
