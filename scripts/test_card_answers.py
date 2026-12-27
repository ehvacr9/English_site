import json
import unittest
from urllib.parse import quote, urlsplit

from import_card_answers import ROOT, combined_words, data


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

    def test_definitions_only_from_notes_and_wordnet(self):
        for word, answer in self.answers.items():
            self.assertTrue(answer["definition"].strip(), word)
            self.assertNotIn("examples", answer, word)
        notes = json.loads((ROOT / "scripts/card-notes.json").read_text(encoding="utf-8"))
        for word, note in notes.items():
            self.assertEqual(self.answers[word]["definition"], note["definition"], word)

    def test_dictionary_examples_match_card_and_source(self):
        examples = json.loads((ROOT / "scripts/dictionary-examples.json").read_text(encoding="utf-8"))
        self.assertEqual({word: card["dictionaryExamples"] for word, card in self.answers.items()
                          if "dictionaryExamples" in card}, examples)
        self.assertEqual(len(examples["ability"]), 5)
        oxford = data("oxford-links.js")
        for entry in self.words:
            word = entry["word"]
            if word not in examples:
                continue
            urls = {link["url"] for link in entry.get("oxfordLinks", oxford.get(word, []))}
            for term in entry["terms"]:
                slug = quote(term.replace(" ", "-"), safe="'")
                cambridge = f"https://dictionary.cambridge.org/dictionary/english/{slug}"
                urls.update([
                    entry.get("cambridge", {}).get("url", cambridge),
                    f"https://www.ldoceonline.com/dictionary/{slug}",
                    f"https://www.collinsdictionary.com/dictionary/english/{slug}",
                    "https://www.merriam-webster.com/dictionary/" + quote(term, safe="'"),
                ])
            sources = set()
            for url, sentence in examples[word].items():
                self.assertIn(url, urls, word)
                self.assertNotIn(urlsplit(url).hostname, sources, word)
                sources.add(urlsplit(url).hostname)
                self.assertRegex(sentence, r"^[A-Z].+[.!?]$", word)
                self.assertTrue(any(term.lower() in sentence.lower() for term in entry["terms"]), word)

    def test_notice_is_included_and_deployed(self):
        notice = (ROOT / "wordnet-license.txt").read_text(encoding="utf-8")
        self.assertIn("Princeton University", notice)
        self.assertIn(notice, self.source)
        workflow = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        for name in ["wordnet-license.txt", "card-answers.js", "vocabulary.js", "flashcards.html"]:
            self.assertIn(name, workflow)


if __name__ == "__main__":
    unittest.main()
