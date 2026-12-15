"""Exercise the actual templates and generator against a tiny disposable shelf."""

import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urljoin, urlsplit

from dictionary.parse import generate
from utils import generator


ROOT = Path(__file__).resolve().parents[1]


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        shutil.copytree(ROOT / "template", self.root / "template")
        (self.root / "CNAME").write_text("books.example.org\n", encoding="utf-8")
        graphics = self.root / "graphics"
        (graphics / "previews").mkdir(parents=True)
        (graphics / "library.jpg").write_bytes(b"library preview")
        (graphics / "previews/a.jpg").write_bytes(b"book preview")
        write_json(graphics / "previews.json", {"a": {"alt": 'A "bright" sun & clouds'}})
        dictionary = self.root / "dictionary"
        dictionary.mkdir()
        (dictionary / "dictionary.txt").write_text("BIRD\nDefn: An animal.\n", encoding="utf-8")
        self.books = [
            {"uniquename": "z", "title": "Café", "author": "Z. Able", "sort_author": "Zed"},
            {"uniquename": "a", "title": 'A & B </script> “Book”', "author": "N. O'Neil"},
        ]
        write_json(self.root / "data.json", {"books": self.books})
        self.source = 'Common\nA `literal` ${name}, {text} and a \\ slash.\n"Café" </script> 🚲\n'
        for book in self.books:
            folder = self.root / "books" / book["uniquename"]
            folder.mkdir(parents=True)
            (folder / "cover.jpg").write_bytes(b"test cover")
            text = self.source if folder.name == "a" else "Common. Quiet.\n"
            (folder / "text.txt").write_text(text, encoding="utf-8")
        self.first = self.root / "books/a"
        self.headings = [{"line": 1, "title": "Umbrella", "skip": 0}]
        write_json(self.first / "chapters.json", self.headings)
        write_json(self.first / "source.json", {
            "translator": "A. Person",
            "source": {"ebook_url": "https://www.gutenberg.org/ebooks/1"}
        })

    def cli(self, *args):
        return subprocess.run(
            [sys.executable, "-B", str(ROOT / "utils/generator.py"), *args],
            cwd=self.root, capture_output=True, text=True, check=False
        )

    def test_raw_text_and_book_metadata_round_trip(self):
        files = generator.build(self.root)
        script = files[self.root / "a/raw_text.js"].decode()
        self.assertTrue(script.startswith("var raw_text = "))
        self.assertEqual(json.loads(script.split("=", 1)[1].strip().rstrip(";")), self.source)
        self.assertNotIn("</script>", script)
        reader = files[self.root / "a/index.html"].decode()
        shelf = files[self.root / "index.html"].decode()
        for page in [reader, shelf]:
            self.assertIn("A &amp; B &lt;/script&gt;", page)
            self.assertNotIn(self.books[1]["title"], page)
        self.assertEqual(files[self.root / "a/cover.jpg"], b"test cover")
        self.assertIn('href="a/"', shelf)
        self.assertIn('src="a/cover.jpg"', shelf)
        self.assertIn('src="raw_text.js"', reader)
        self.assertNotIn("dictionary.js", reader)
        meta = json.loads(re.search(r'id="book-meta"[^>]*>(.*?)</script>', reader, re.S)[1])
        self.assertEqual(meta["title"], self.books[1]["title"])
        self.assertEqual(meta["chapters"], self.headings)
        self.assertEqual(meta["translator"], "A. Person")
        self.assertEqual(meta["source"], "https://www.gutenberg.org/ebooks/1")
        local = files[self.root / "local/index.html"].decode()
        self.assertIn('data-local="true"', local)
        self.assertNotIn("raw_text.js", local)
        self.assertNotRegex(local, r'(?:src|href)="https?://')

    def test_link_previews_are_static_escaped_and_preserve_deep_links(self):
        files = generator.build(self.root)
        for page, image, title in [
            ("index.html", "library", "The Hypertext Library"),
            ("a/index.html", "previews/a", "A &amp; B &lt;/script&gt; “Book” · N. O&#x27;Neil"),
            ("z/index.html", "library", "Café · Z. Able"),
        ]:
            with self.subTest(page=page):
                head = files[self.root / page].decode().split("</head>")[0]
                self.assertIn(f'property="og:title" content="{title}"', head)
                self.assertIn(f'property="og:image" content="https://books.example.org/graphics/{image}.jpg"', head)
                self.assertIn('rel="apple-touch-icon"', head)
                self.assertNotIn('property="og:url"', head)
        self.assertIn('content="A &quot;bright&quot; sun &amp; clouds"', files[self.root / "a/index.html"].decode())
        local = files[self.root / "local/index.html"].decode()
        self.assertNotIn('property="og:', local)
        self.assertNotIn("books.example.org", local)

    def test_registered_illustration_needs_an_exported_image(self):
        (self.root / "graphics/previews/a.jpg").unlink()
        with self.assertRaisesRegex(ValueError, "graphics/previews/a.jpg"):
            generator.build(self.root)

    def test_preview_art_needs_alt_text(self):
        write_json(self.root / "graphics/previews.json", {"a": {"alt": " "}})
        with self.assertRaisesRegex(ValueError, "alt text for a"):
            generator.build(self.root)

    def test_word_index_uses_the_same_order_as_the_catalogue(self):
        files = generator.build(self.root)
        catalogue = files[self.root / "js/books.js"].decode()
        books = json.loads(catalogue.split("=", 1)[1].strip().rstrip(";"))
        self.assertEqual([book["uniquename"] for book in books], ["a", "z"])
        self.assertNotIn("html", books[0])
        index = json.loads(files[self.root / "js/word-index.json"])
        self.assertEqual(index["common"], "*")
        self.assertEqual(index["umbrella"], [0])
        self.assertEqual(index["café"], [0])
        self.assertEqual(index["quiet"], [1])

    def test_text_or_headings_change_the_edition(self):
        def revision():
            return generator.catalogue(self.root)[0][0]["revision"]

        original = revision()
        (self.first / "cover.jpg").write_bytes(b"other cover")
        self.assertEqual(revision(), original)
        write_json(self.first / "chapters.json", [{"line": 2, "title": "Another heading"}])
        edited = revision()
        self.assertNotEqual(edited, original)
        (self.first / "text.txt").write_text("First\nLast", encoding="utf-8")
        self.assertNotEqual(revision(), edited)

    def test_invalid_catalogue(self):
        good = self.books[0]
        for books in ([], [good, good], [{}], [dict(good, title=" ")], [dict(good, author=None)],
                      [dict(good, uniquename="../z")], [dict(good, uniquename="local")]):
            with self.subTest(books=books):
                write_json(self.root / "data.json", {"books": books})
                with self.assertRaises(ValueError):
                    generator.catalogue(self.root)

    def test_bad_optional_fields_are_rejected_before_rendering(self):
        for key, value in (
            ("sort_author", []), ("sort_author", "  "), ("verse", "false"),
            ("verse", 1), ("gutenbergMarkup", "false"), ("numberedVerses", 1),
            ("lineBreaks", [1]), ("lineBreaks", [[False, 1]]), ("lineBreaks", [[2, 1]]),
            ("lineBreaks", [[1, 50]]), ("translator", 4), ("source", "/local/path"),
            ("source", "https://"), ("source", "http://[missing"),
            ("source", "https://example.com:abc/"), ("source", {}),
        ):
            with self.subTest(key=key, value=value):
                write_json(self.root / "data.json", {"books": [{**self.books[0], key: value}]})
                with self.assertRaisesRegex(ValueError, key):
                    generator.catalogue(self.root)

    def test_edition_link_names_its_source(self):
        write_json(self.first / "source.json", {
            "source": {"ebook_url": "https://standardebooks.org/ebooks/example", "name": "Standard Ebooks"}
        })
        book = generator.catalogue(self.root)[0][0]
        self.assertEqual(book["sourceName"], "Standard Ebooks")
        self.assertEqual(book["source"], "https://standardebooks.org/ebooks/example")

    def test_malformed_edition_metadata_names_the_file(self):
        path = self.first / "source.json"
        for value in ([], 2, None, {"source": None}, {"source": []},
                      {"source": {"ebook_url": 17}}, {"source": {"ebook_url": "file:///tmp/book"}},
                      {"source": {"ebook_url": "https://example.org", "name": " "}},
                      {"source": {"ebook_url": "https://example.org", "name": []}},
                      {"translator": {}}, {"uniquename": "z"}):
            with self.subTest(value=value):
                write_json(path, value)
                with self.assertRaisesRegex(ValueError, "source.json"):
                    generator.catalogue(self.root)
        path.write_text("{", encoding="utf-8")
        result = self.cli()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("source.json", result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        self.assertFalse((self.root / "index.html").exists())
        write_json(path, {"source": {"ebook_url": None}})
        self.assertNotIn("source", generator.catalogue(self.root)[0][0])

    def test_chapter_ranges_cannot_overlap_or_leave_the_text(self):
        good = {"line": 1, "title": "Chapter", "skip": 2}
        for chapters in ([], [dict(good, line=0)], [dict(good, line=True)], [dict(good, title=" ")],
                         [dict(good, skip=-1)], [dict(good, contents=1)], [dict(good, line=2)],
                         [good, dict(good, line=2, skip=0)]):
            with self.subTest(chapters=chapters):
                with self.assertRaises(ValueError):
                    generator.validate_chapters(chapters, "line one\nline two", "test")

    def test_invalid_late_book_leaves_all_previous_outputs_alone(self):
        (self.root / "index.html").write_text("existing index", encoding="utf-8")
        for name in ("text.txt", "cover.jpg"):
            with self.subTest(missing=name):
                path = self.first / name
                saved = path.read_bytes()
                path.unlink()
                result = self.cli()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(name, result.stderr)
                self.assertEqual((self.root / "index.html").read_text(), "existing index")
                self.assertFalse((self.root / "z").exists())
                self.assertFalse((self.root / "js").exists())
                path.write_bytes(saved)

    def test_check_mode_identifies_missing_and_stale_output_without_writing(self):
        self.assertNotEqual(self.cli("--check").returncode, 0)
        self.assertFalse((self.root / "index.html").exists())
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.cli("--check").returncode, 0)
        path = self.root / "z/raw_text.js"
        path.write_bytes(b"out of date")
        stale = self.cli("--check")
        self.assertNotEqual(stale.returncode, 0)
        self.assertIn("z/raw_text.js", stale.stderr)
        self.assertEqual(path.read_bytes(), b"out of date")

    def test_legacy_redirects_and_missing_outputs(self):
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        for path, destination in (("placeholder.html", "./"), ("books/index.html", "../")):
            html = (self.root / path).read_text(encoding="utf-8")
            self.assertIn(f'content="0; url={destination}"', html)
            self.assertIn(f'rel="canonical" href="{destination}"', html)
            self.assertIn(f'<a href="{destination}">', html)
        missing = ["books/index.html", "placeholder.html", "local/index.html", "a/cover.jpg",
                   "z/index.html", "js/books.js", "js/word-index.json", "dictionary/letters/b.json"]
        for path in missing:
            (self.root / path).unlink()
        result = self.cli("--check")
        self.assertNotEqual(result.returncode, 0)
        for path in missing:
            self.assertIn(path, result.stderr)
            self.assertFalse((self.root / path).exists())

    def test_every_local_link_in_generated_pages_can_resolve(self):
        # Include the homepage's featured book in this otherwise tiny shelf.
        self.books.append({"uniquename": "great_gatsby", "title": "Gatsby", "author": "Fitzgerald"})
        write_json(self.root / "data.json", {"books": self.books})
        shutil.copytree(self.root / "books/z", self.root / "books/great_gatsby")
        files = generator.build(self.root)
        for path, content in files.items():
            if path.suffix != ".html":
                continue
            base = "/" + path.relative_to(self.root).as_posix()
            for link in re.findall(r'\s(?:src|href)="([^"]*)"', content.decode()):
                target = urlsplit(urljoin(base, link))
                if target.scheme or target.netloc:
                    continue
                asset = target.path.lstrip("/")
                if target.path.endswith("/"):
                    asset += "index.html"
                if self.root / asset not in files:
                    self.assertTrue((ROOT / asset).is_file(), f"{base} links to missing {asset}")
        for asset in ("css/dark.css", "js/library-worker.js"):
            self.assertTrue((ROOT / asset).is_file(), asset)

    def test_missing_or_blank_templates_do_not_publish_partial_books(self):
        template = self.root / "template/raw_text.js"
        template.unlink()
        for contents in (None, "  \n"):
            if contents is not None:
                template.write_text(contents, encoding="utf-8")
            result = self.cli()
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(template.name, result.stderr)
            self.assertFalse((self.root / "a/index.html").exists())


class DictionaryTests(unittest.TestCase):
    def test_aliases_wrapped_definitions_multiple_senses_and_end_of_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            source = (
                "\ufeffCOLOR; COLOUR\nColor, n.\n\n"
                "Defn: A visible\nquality.\n\n"
                "1. A shade.\n2. A shade.\n3. An appearance.\n"
                + "\n" * 101 + "WHALE\n1. (Zoöl.)\n\nDefn: A large\nmarine mammal."
            )
            (folder / "dictionary.txt").write_text(source, encoding="utf-8")
            files = {path.stem: json.loads(data) for path, data in generate(folder)}
        self.assertEqual(files["c"]["color"], ["A visible quality.", "A shade.", "An appearance."])
        self.assertEqual(files["c"]["colour"], files["c"]["color"])
        self.assertEqual(files["w"]["whale"], ["A large marine mammal."])
        self.assertTrue(files["r"]["rabbit"])


if __name__ == "__main__":
    unittest.main()
