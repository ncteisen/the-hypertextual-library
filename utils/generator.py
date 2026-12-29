"""Validate all source files before refreshing the static GitHub Pages site."""

import argparse
import hashlib
import json
import re
import sys
from collections import defaultdict
from html import escape
from pathlib import Path
from textwrap import indent
from urllib.parse import urlparse

if __package__:
    from .echoes import compile_trails
    from .validation import valid_slug
else:
    from echoes import compile_trails
    from validation import valid_slug

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dictionary.parse import generate as dictionary_files


ANALYTICS = '<script async data-auto-track="false" src="https://cloud.umami.is/script.js" data-website-id="e0850675-c2e7-4ae1-ba0f-6bcc5afe8959"></script>'

CARD = """<article class="book-card book" data-book-title="{title}" data-author="{author}" data-uniquename="{uniquename}">
    <a class="book-card__link" href="{uniquename}/">
        <span class="book-card__cover-wrap">
            <img class="book-card__cover" src="{uniquename}/cover.jpg" alt="" loading="lazy">
        </span>
        <span class="book-card__meta">
            <span class="book-card__title">{title}</span>
            <span class="book-card__author">{author}</span>
        </span>
    </a>
</article>"""

REDIRECT = """<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta http-equiv="refresh" content="0; url={home}">
    <title>The Hypertext Library</title>
    <link rel="canonical" href="{home}">
</head>
<body><p><a href="{home}">Go to The Hypertext Library</a></p></body>
</html>
"""


def to_json(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")


def read(path):
    value = path.read_text(encoding="utf-8")
    if not value.strip():
        raise ValueError(f"Empty file: {path}")
    return value


def read_json(path):
    try:
        return json.loads(read(path))
    except json.JSONDecodeError as error:
        raise ValueError(f"{path}: {error}") from error


def check_url(value, path):
    if isinstance(value, str) and not re.search(r"\s", value):
        try:
            url = urlparse(value)
            if url.scheme in ("http", "https") and url.hostname and (url.port is None or url.port > 0):
                return value
        except ValueError:
            pass
    raise ValueError(f"{path} needs a valid HTTP or HTTPS source URL")


def add_edition(book, path):
    record = read_json(path)
    if not isinstance(record, dict) or not isinstance(record.get("source", {}), dict):
        raise ValueError(f"{path} and its source field must be objects")
    if record.get("uniquename", book["uniquename"]) != book["uniquename"]:
        raise ValueError(f"{path} has a mismatched uniquename")
    if "translator" in record:
        if not isinstance(record["translator"], str) or not record["translator"].strip():
            raise ValueError(f"{path} needs a nonempty translator name")
        book["translator"] = record["translator"]
    # A local edition may explicitly set ebook_url to null.
    source = record.get("source", {})
    url = source.get("ebook_url")
    if url is not None:
        book["source"] = check_url(url, path)
        if "name" in source:
            if not isinstance(source["name"], str) or not source["name"].strip():
                raise ValueError(f"{path} needs a nonempty source name")
            book["sourceName"] = source["name"].strip()


def book_sort_string(book):
    author = book["author"].strip().split(" and ")[0].split()
    return (book.get("sort_author", author[-1]).casefold(),
            book["author"].casefold(), book["title"].casefold())


def validate_chapters(chapters, text, slug):
    count = text.count("\n") + 1
    if not isinstance(chapters, list) or not chapters:
        raise ValueError(f"{slug} needs a nonempty list of chapter overrides")
    next_line = 1
    for chapter in chapters:
        if not isinstance(chapter, dict):
            raise ValueError(f"{slug} has invalid chapter metadata")
        line, skip = chapter.get("line"), chapter.get("skip", 1)
        if (type(line) is not int or type(skip) is not int or skip < 0
                or not isinstance(chapter.get("contents", False), bool)
                or not next_line <= line <= count or line + skip - 1 > count
                or not isinstance(chapter.get("title"), str) or not chapter["title"].strip()):
            raise ValueError(f"{slug} has an invalid heading near line {line}")
        next_line = line + max(1, skip)


def catalogue(root):
    content = read_json(root / "data.json")
    if not isinstance(content, dict) or not isinstance(content.get("books"), list) or not content["books"]:
        raise ValueError("data.json must have a nonempty books array")
    books = []
    seen = set()
    for book in content["books"]:
        if not isinstance(book, dict) or not all(
            isinstance(book.get(k), str) and book[k].strip() for k in ("uniquename", "author", "title")
        ):
            raise ValueError("Each book needs a title, author and uniquename")
        slug = book["uniquename"]
        if not valid_slug(slug) or slug in seen:
            raise ValueError(f"Invalid or duplicate uniquename {slug!r}")
        seen.add(slug)
        for key in ("sort_author", "translator"):
            if key in book and (not isinstance(book[key], str) or not book[key].strip()):
                raise ValueError(f"{slug} needs a nonempty string for {key}")
        for key in ("verse", "gutenbergMarkup", "numberedVerses"):
            if key in book and not isinstance(book[key], bool):
                raise ValueError(f"{slug} needs true or false for {key}")
        if "source" in book:
            check_url(book["source"], slug)
        directory = root / "books" / slug
        for path in (directory / "text.txt", directory / "cover.jpg"):
            if not path.is_file() or not path.stat().st_size:
                raise ValueError(f"Missing or empty {path}")
        text = read(directory / "text.txt")
        if "lineBreaks" in book:
            last = text.count("\n") + 1
            spans = book["lineBreaks"]
            if not isinstance(spans, list) or any(
                not isinstance(pair, list) or len(pair) != 2 or any(type(n) is not int for n in pair)
                or not 1 <= pair[0] <= pair[1] <= last for pair in spans
            ):
                raise ValueError(f"{slug} needs valid lineBreaks ranges")
        if (directory / "chapters.json").exists():
            book["chapters"] = read_json(directory / "chapters.json")
        if "chapters" in book:
            validate_chapters(book["chapters"], text, slug)
        if (directory / "source.json").exists():
            add_edition(book, directory / "source.json")
        book["words"] = len(text.split())
        edition = text + "\0" + to_json(book.get("chapters", []))
        book["revision"] = hashlib.sha256(edition.encode()).hexdigest()[:12]
        books.append((book, text, directory / "cover.jpg"))
    return sorted(books, key=lambda item: book_sort_string(item[0]))


def build(root):
    works = catalogue(root)
    reader = read(root / "template/template.html")
    raw = read(root / "template/raw_text.js")
    library = read(root / "template/library.html")
    preview = read(root / "template/preview.html").strip()
    illustrations = read_json(root / "graphics/previews.json")
    if not isinstance(illustrations, dict):
        raise ValueError("graphics/previews.json must map book names to illustrations")
    origin = "https://" + read(root / "CNAME").strip()
    cards = []
    index = defaultdict(list)
    files = {}

    def put(path, value):
        files[root / path] = value.encode("utf-8") if isinstance(value, str) else value

    def link_preview(book=None):
        # Messages reads the initial HTML. A fixed og:url would strip passage
        # coordinates and library searches from Apple's resolved preview URL.
        image = "graphics/library.jpg"
        alt = "A white whale leaps from the pages of an open book between library shelves."
        title = "The Hypertext Library"
        description = ("Read classic books and trace words and phrases from one passage to the next. "
                       "Search across the library, compare passages, and keep notes on your device.")
        if book:
            slug = book["uniquename"]
            title = f'{book["title"]} · {book["author"]}'
            description = f'Read {book["title"]} by {book["author"]}. Follow any word from one passage to the next.'
            if slug in illustrations:
                image = f"graphics/previews/{slug}.jpg"
                artwork = illustrations[slug]
                alt = artwork.get("alt") if isinstance(artwork, dict) else None
                if not isinstance(alt, str) or not alt.strip():
                    raise ValueError(f"graphics/previews.json needs alt text for {slug}")
        if not (root / image).is_file() or not (root / image).stat().st_size:
            raise ValueError(f"Missing or empty preview image: {image}")
        tags = preview.format(
            origin=escape(origin), kind="book" if book else "website",
            title=escape(title), description=escape(description), image=image,
            alt=escape(alt), prefix="../" if book else "",
        )
        return "\n" + indent(tags, "    " if book else "        ")

    def render(book, local=False):
        html = reader.format(
            title=escape(book["title"]), author=escape(book["author"]),
            preview='' if local else link_preview(book),
            metadata=to_json(book), asset_prefix="../", library_href="../",
            raw_script='' if local else '<script defer src="raw_text.js"></script>',
            local="true" if local else "false",
            cover='' if local else '<img src="cover.jpg" alt="" class="mini-cover">',
            analytics='' if local else ANALYTICS,
        )
        return re.sub(r"^[ \t]+$", "", html, flags=re.MULTILINE)

    for number, (book, text, cover) in enumerate(works):
        slug = book["uniquename"]
        put(f"{slug}/index.html", render(book))
        put(f"{slug}/raw_text.js", raw.format(text=to_json(text)))
        put(f"{slug}/cover.jpg", cover.read_bytes())
        cards.append(CARD.format(uniquename=slug, title=escape(book["title"]), author=escape(book["author"])))
        titles = " ".join(chapter["title"] for chapter in book.get("chapters", []))
        # A conservative filter only. The browser checks actual phrase matches.
        for key in set(re.findall(r"[^\W_]+", (text + " " + titles).lower())):
            index[key].append(number)

    put("local/index.html", render({"uniquename": "local", "author": "Private reading",
                                    "title": "Open a text file"}, local=True))
    put("index.html", library.format(book_list="\n".join(cards), type="books", asset_prefix="",
                                     preview=link_preview(), analytics=ANALYTICS))
    if (root / "echoes.json").exists():
        trails = compile_trails(read_json(root / "echoes.json"), works)
        put("echoes/trails.json", to_json(trails))
    put("books/index.html", REDIRECT.format(home="../"))
    put("placeholder.html", REDIRECT.format(home="./"))
    put("js/books.js", "var book_list = " + to_json([w[0] for w in works]) + ";\n")
    put("js/word-index.json", to_json({word: "*" if len(index[word]) == len(works) else index[word]
                                       for word in sorted(index)}))
    files.update(dictionary_files(root / "dictionary"))
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check generated files without writing")
    args = parser.parse_args()
    try:
        files = build(Path("."))
        changed = [path for path, content in files.items() if not path.is_file() or path.read_bytes() != content]
        if args.check and changed:
            raise ValueError("Stale outputs\n" + "\n".join(map(str, changed)))
        for path in changed:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(files[path])
        print(f"Checked {len(files)} files, updated {len(changed)}.")
    except (OSError, ValueError, TypeError) as error:
        sys.exit(f"Build failed. {error}")


if __name__ == "__main__":
    main()
