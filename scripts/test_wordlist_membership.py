import json
import unittest

from import_longman import normalize
from import_oxford import ROOT, extract as extract_oxford
from import_wordlist_membership import shared_terms
from select_words import extract_words


class WordlistMembershipTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.oxford = extract_oxford()
        cls.longman = extract_words()
        cls.generated = json.loads(
            (ROOT / "wordlist-membership.js").read_text(encoding="utf-8")
            .split("window.SHARED_TERMS = ", 1)[1].rstrip(";\n")
        )

    def test_shared_spellings_from_both_sources(self):
        terms = shared_terms(self.oxford, self.longman)
        self.assertEqual(terms, self.generated)
        self.assertEqual(len(set(terms)), 2582)
        oxford = {normalize(t) for e in self.oxford for t in e["terms"]}
        longman = {normalize(e["word"]) for e in self.longman}
        self.assertEqual(set(terms), oxford & longman)
        self.assertEqual(len(longman - set(terms)), 578)

    def test_markers_follow_dictionary_terms(self):
        for word in ["a", "an", "bank", "map", "o'clock"]:
            self.assertIn(word, self.generated)
        for word in ["a, an", "bank (money)", "bank (river)", "absence"]:
            self.assertNotIn(word, self.generated)

    def test_case_apostrophes_and_whitespace(self):
        oxford = [{"terms": ["o'clock", "I", "credit card"]}]
        longman = [{"word": "o’clock"}, {"word": "i"}, {"word": " credit  card "}]
        self.assertEqual(shared_terms(oxford, longman), ["credit card", "i", "o'clock"])


if __name__ == "__main__":
    unittest.main()
