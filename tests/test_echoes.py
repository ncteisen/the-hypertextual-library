import unittest

from utils.echoes import compile_trails, resolve


class EchoTests(unittest.TestCase):
    def test_wraps_keep_original_utf16_offsets(self):
        self.assertEqual(resolve(["🪶 One  word", "  🪶 more!"], 1, "One word 🪶 more"),
                         dict(line=1, offset=3, endLine=2, end=9))

    def test_stale_ambiguous_and_wrong_line_quotes_fail(self):
        lines = ["One two one two", "Two.", "Three"]
        for line, quote in [(1, "two"), (1, "Two."), (2, "Two!"), (0, "Three")]:
            with self.subTest(line=line, quote=quote), self.assertRaises(ValueError):
                resolve(lines, line, quote)

    def test_cross_book_and_catalogue_validation(self):
        works = [({"uniquename": slug, "revision": "v1"}, "word", None) for slug in ("a", "b")]
        trail = dict(title="Test", why="A reason", kind="Echo",
                     passages=[["a", 1, "word"], ["b", 1, "word"]])
        self.assertEqual(compile_trails([trail], works)[0]["passages"][0]["revision"], "v1")
        with self.assertRaises(ValueError):
            compile_trails([trail, trail], works)
        with self.assertRaises(ValueError):
            compile_trails([trail], works[:1])
        with self.assertRaises(ValueError):
            compile_trails([dict(trail, passages=trail["passages"][:1])], works)
