"""Exercise the import CLI and cover updater against an offline, throwaway library."""

import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from utils import fetch_openlibrary_covers as covers
from utils import ingest_gutenberg as ingest
from utils.validation import valid_slug


class ImportTests(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.root = Path(workspace.name)
        self.book = self.root / "books" / "example"
        self.catalog = self.root / "data.json"
        self.catalog.write_text('{"books": []}')
        cover = self.root / "default.jpg"
        cover.write_bytes(b"placeholder")
        candidates = self.root / "candidates.json"
        candidates.write_text('{"works": []}')
        source = self.root / "source.txt"
        source.write_text(
            "\ufeff*** START OF THE PROJECT GUTENBERG EBOOK EXAMPLE ***\r\n"
            "  A work in two parts.\r\n\r\nContents\r\n\r\nCHAPTER I. Start\r\n"
            "CHAPTER II. End\r\n\r\nCHAPTER I\r\n\r\nHello.\r\n\r\nCHAPTER II\r\n\r\n"
            "Goodbye.\r\n*** END OF THE PROJECT GUTENBERG EBOOK EXAMPLE ***\r\nLicense"
        )
        self.args = ["--source-file", str(source), "--title", "Example", "--author", "Reader"]
        for script in (ingest, covers):
            self.mock(script, "REPO_ROOT", self.root)
            self.mock(script, "DEFAULT_COVER", cover)
        self.mock(ingest, "DEFAULT_CANDIDATES_FILE", candidates)
        self.mock(covers, "BOOKS_DIR", self.root / "books")
        self.search = self.mock(covers, "search_openlibrary")
        self.search.return_value = {"cover_i": 20, "key": "/works/123"}
        self.image = self.mock(covers, "request_url")
        self.image.return_value = ({"Content-Type": "image/jpeg"}, b"custom")
        self.download = self.mock(ingest, "download_text")

    def mock(self, module, name, *args):
        replacement = patch.object(module, name, *args)
        self.addCleanup(replacement.stop)
        return replacement.start()

    def invoke(self, script, *args):
        defaults = self.args if script is ingest else ["--delay", "0"]
        with patch.object(sys, "argv", [script.__file__, *defaults, *args]):
            with redirect_stdout(io.StringIO()) as output:
                script.main()
        return output.getvalue()

    def snapshot(self):
        return {
            path: (path.stat().st_mtime_ns, path.read_bytes() if path.is_file() else None)
            for path in self.root.rglob("*")
        }

    def test_import_for_review_then_add_book(self):
        self.invoke(ingest)
        text = (self.book / "text.txt").read_text()
        self.assertTrue(text.startswith("  A work in two parts."))
        self.assertTrue(text.endswith("Goodbye.\n"))
        self.assertIn("CHAPTER I. Start\nCHAPTER II. End", text)
        self.assertIn("-------- CHAPTER I --------\n\nHello.", text)
        self.assertEqual(json.loads(self.catalog.read_text())["books"], [])
        self.invoke(ingest, "--data-only")
        self.assertEqual(json.loads(self.catalog.read_text())["books"][0]["uniquename"], "example")
        self.download.assert_not_called()

    def test_import_dry_run_flags_never_write(self):
        original = self.snapshot()
        report = self.invoke(ingest, "--dry-run", "--write-data")
        self.assertIn("Detected headings: 3", report)
        self.assertIn("Source excerpt", report)
        self.assertIn("Formatted text", report)
        self.assertIn("8  CHAPTER I", report)
        self.assertIn("Would add Example", report)
        self.assertEqual(original, self.snapshot())
        self.invoke(ingest)
        (self.book / "chapters.json").write_text("[]")
        original = self.snapshot()
        for args in (["--write-data"], ["--data-only"], ["--write-data", "--data-only"]):
            report = self.invoke(ingest, "--dry-run", "--force", *args)
            self.assertIn("Would add Example", report)
            self.assertEqual(original, self.snapshot())
            if "--data-only" not in args:
                self.assertIn("chapters.json", report)

    def test_verse_import_preserves_long_lines_and_sets_catalog_flag_after_review(self):
        poem = "  A single line that is longer than the wrapping limit.\n    A second line.\n"
        (self.root / "source.txt").write_text(poem)
        self.invoke(ingest, "--verse", "--line-width", "12")
        self.assertEqual((self.book / "text.txt").read_text(), poem)
        self.invoke(ingest, "--data-only")
        self.assertTrue(json.loads(self.catalog.read_text())["books"][0]["verse"])

    def test_existing_book_is_not_overwritten_on_duplicate_catalog_entry(self):
        self.invoke(ingest, "--write-data")
        original = self.snapshot()
        with self.assertRaisesRegex(SystemExit, "already listed"):
            self.invoke(ingest, "--write-data", "--force")
        self.assertEqual(original, self.snapshot())

    def test_cover_preview_preserves_existing_covers_and_metadata(self):
        self.invoke(ingest)
        original = self.snapshot()
        self.assertIn("Would fetch example", self.invoke(covers, "--dry-run"))
        self.assertEqual(original, self.snapshot())
        (self.book / "cover.jpg").write_bytes(b"existing custom cover")
        original = self.snapshot()
        self.assertIn("Skipped example", self.invoke(covers))
        self.assertIn("20-L.jpg", self.invoke(covers, "example", "--dry-run", "--force"))
        self.assertEqual(original, self.snapshot())
        (self.book / "cover.jpg").unlink()
        original = self.snapshot()
        self.invoke(covers, "--dry-run")
        self.assertEqual(original, self.snapshot())
        self.image.assert_not_called()
        self.assertEqual(self.search.call_count, 3)

    def test_cover_write_records_provenance_only_after_success(self):
        self.invoke(ingest)
        original = self.snapshot()
        headers, image = self.image.return_value
        self.image.return_value = (headers, b"")
        with self.assertRaises(SystemExit):
            self.invoke(covers, "example")
        self.assertEqual(original, self.snapshot())
        self.image.return_value = (headers, image)
        self.invoke(covers, "example")
        self.assertEqual((self.book / "cover.jpg").read_bytes(), image)
        info = json.loads((self.book / "source.json").read_text())["cover"]
        self.assertEqual(info["work_url"], "https://openlibrary.org/works/123")
        self.assertEqual(info["source_url"], covers.COVER_URL.format(cover_id=20))
        self.invoke(ingest, "--force")
        self.assertEqual(json.loads((self.book / "source.json").read_text())["cover"], info)

    def test_slugs_and_linked_paths_checked_before_processing(self):
        self.assertTrue(valid_slug("a_book-2"))
        for slug in ("", "..", "../here", "/path", "a/b", "A", "js", "local", "reader", "books"):
            self.assertFalse(valid_slug(slug))
            with self.assertRaisesRegex(SystemExit, "Invalid"):
                self.invoke(ingest, "--uniquename", slug)
        self.invoke(ingest)
        with self.assertRaisesRegex(SystemExit, "Invalid"):
            self.invoke(covers, "example", "../here")
        (self.book.parent / "linked").symlink_to(self.book, target_is_directory=True)
        with self.assertRaisesRegex(SystemExit, "linked"):
            self.invoke(ingest, "--uniquename", "linked", "--force")
        with self.assertRaisesRegex(SystemExit, "linked"):
            self.invoke(covers, "linked", "--force")
        self.search.assert_not_called()


class HeadingTests(unittest.TestCase):
    def test_wrapped_dialogue_ending_in_letter_is_not_a_heading(self):
        prose = "I know I shall never have courage to open the\nletter. I know it will be the death of me.”"
        formatted = ingest.normalize_chapter_headings(prose + "\n\nLetter I\n\nDear sister,")
        self.assertEqual(formatted, prose + "\n\n-------- Letter I --------\n\nDear sister,")

    def test_reimport_repairs_first_and_last_entries_already_marked_as_chapters(self):
        source = ("-------- Contents --------\n\n-------- Chapter I --------\n"
                  "Chapter II\n\n-------- Chapter III --------\n\n-------- Chapter I --------\n\nText.")
        formatted = ingest.normalize_chapter_headings(source)
        self.assertIn("Chapter I\nChapter II\n\nChapter III", formatted)
        self.assertTrue(formatted.endswith("-------- Chapter I --------\n\nText."))

    def test_spaced_and_wrapped_contents_entries(self):
        source = ("Table of Contents\n\nChapter I. A title\nwith a second line\n\n"
                  "Chapter II. Another\n\nChapter I\n\nBody.\n\nChapter II\n\nMore.")
        formatted = ingest.normalize_chapter_headings(source)
        titles = [ingest.marker_title(s) for s in formatted.splitlines() if ingest.marker_title(s)]
        self.assertEqual(titles, ["Table of Contents", "Chapter I", "Chapter II"])
        self.assertIn("Chapter I. A title\nwith a second line", formatted)
        self.assertEqual(ingest.normalize_chapter_headings(formatted), formatted)

    def test_nested_titles_and_standalone_numerals(self):
        source = "Part I\n\nChapter I\n\nBody.\n\nIV.\n\nMore.\n\nI think so.\n\nCIVIL"
        formatted = ingest.normalize_chapter_headings(source)
        self.assertIn("-------- Part I --------\n\n-------- Chapter I --------", formatted)
        self.assertIn("-------- IV. --------", formatted)
        self.assertTrue(formatted.endswith("I think so.\n\nCIVIL"))

    def test_stdin_filters_keep_preceding_prose_and_long_markers(self):
        source = "Previous paragraph.\n\n\n\nChapter I. " + "A" * 72 + "\n\nBody.\n"
        for script in ("chapterize.py", "wrap.py"):
            result = subprocess.run(
                [sys.executable, "-B", str(Path(ingest.__file__).with_name(script))],
                input=source, capture_output=True, text=True, check=True,
            )
            source = result.stdout
        self.assertIn("Previous paragraph.", source)
        self.assertIn("-------- Chapter I. " + "A" * 72 + " --------", source)
