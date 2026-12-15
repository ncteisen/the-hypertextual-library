"""Catch drifting source line numbers, missing prose and repeated contents headings."""

import json
import re
import unittest
from collections import Counter
from pathlib import Path

from utils.ingest_gutenberg import marker_title


ROOT = Path(__file__).resolve().parents[1]


def sections(slug, lines):
    overrides = ROOT / "books" / slug / "chapters.json"
    if overrides.exists():
        return json.loads(overrides.read_text(encoding="utf-8"))
    return [
        {"line": number, "title": marker_title(line)}
        for number, line in enumerate(lines, 1) if marker_title(line)
    ]


def words(text):
    return Counter(re.findall(r"[^\W_]+", text.casefold()))


class ContentTests(unittest.TestCase):
    def test_reader_text_has_no_orphaned_image_names_or_html_tags(self):
        debris = re.compile(r"^[ \t]*(?:\d{4,}m|\[Illustration\]|cover|/)[ \t]*$|</?(?:img|b|i|p|span)\b[^>]*>",
                            re.IGNORECASE | re.MULTILINE)
        for work in json.loads((ROOT / "data.json").read_text(encoding="utf-8"))["books"]:
            slug = work["uniquename"]
            text = (ROOT / "books" / slug / "text.txt").read_text(encoding="utf-8")
            with self.subTest(slug=slug):
                self.assertIsNone(debris.search(text))
                if work.get("gutenbergMarkup"):
                    self.assertEqual(len(re.findall(r"_(?!\{\d+\})", text)) % 2, 0)

    def test_all_sections_keep_the_source_words_and_have_body_text(self):
        # These labels correct misprints without shifting existing line links.
        corrections = {
            ("tom_sawyer", 5972): ("xvi", "xxvi"),
            ("treasure_island", 3540): ("xxvii", "xvii"),
            ("bible", 98102): ("devine", "divine"),
            ("leaves_of_grass", 17969): ("bookxxxv", "xxxv"),
        }
        for work in json.loads((ROOT / "data.json").read_text(encoding="utf-8"))["books"]:
            slug = work["uniquename"]
            lines = (ROOT / "books" / slug / "text.txt").read_text(encoding="utf-8").splitlines()
            chapters = sections(slug, lines)
            with self.subTest(slug=slug):
                self.assertTrue(chapters)
                for index, chapter in enumerate(chapters):
                    number = chapter["line"]
                    start = number - 1
                    body = start + chapter.get("skip", 1)
                    end = chapters[index + 1]["line"] - 1 if index + 1 < len(chapters) else len(lines)
                    self.assertTrue(lines[start].strip(), number)
                    self.assertTrue(any(line.strip() for line in lines[body:end]), number)
                    source = words(" ".join(lines[start:body]))
                    title = words(chapter["title"])
                    if (slug, number) in corrections:
                        old, new = corrections[slug, number]
                        self.assertIn(new, title)
                        del source[old]
                    self.assertFalse(source - title, (number, chapter["title"], source - title))

    def test_numbered_sequences_and_front_matter(self):
        def titles(slug):
            return [chapter["title"] for chapter in sections(slug, [])]

        moby = [int(t.split(":")[0].split()[1]) for t in titles("moby_dick") if t.startswith("Chapter ")]
        self.assertEqual(moby, list(range(1, 136)))
        for slug, count in (("dracula", 27), ("anne_of_green_gables", 38), ("the_jungle", 31),
                            ("tenant_of_wildfell_hall", 53)):
            numbered = [t for t in titles(slug) if t.startswith("Chapter ")]
            self.assertEqual(len(set(numbered)), count, slug)
            self.assertEqual(len(numbered), count, slug)
        self.assertEqual(len(titles("bible")), 66)
        udolpho = titles("mysteries_of_udolpho")
        self.assertEqual(len(set(udolpho)), 57)
        self.assertEqual([sum(t.startswith(f"Volume {v} · ") for t in udolpho) for v in range(1, 5)],
                         [13, 12, 13, 19])
        self.assertEqual(len(titles("leaves_of_grass")), 35)
        self.assertTrue(any("Ecclesiastes" in title for title in titles("bible")))
        self.assertEqual(titles("being_earnest")[-3:], ["First Act", "Second Act", "Third Act"])
        for slug, expected in (("scarlet_letter", 24), ("souls_of_black_folk", 14)):
            self.assertEqual(sum(bool(re.match(r"^[IVX]+\. ", t)) for t in titles(slug)), expected)

    def test_cup_of_gold_keeps_the_passages_before_section_one(self):
        lines = (ROOT / "books/cup_of_gold/text.txt").read_text(encoding="utf-8").splitlines()
        headings = sections("cup_of_gold", lines)
        self.assertEqual(sum("Section" in h["title"] for h in headings), 32)
        openings = {h["title"]: lines[h["line"] + 1] for h in headings if "Section" not in h["title"]}
        self.assertEqual(list(openings), ["Chapter II", "Chapter III", "Chapter IV"])
        for text, opening in zip(openings.values(), ("For more than a century", "There were many", "Panama was")):
            self.assertTrue(text.startswith(opening))
