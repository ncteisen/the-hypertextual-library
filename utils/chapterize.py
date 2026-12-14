"""Format headings on stdin using the same rules as new book imports."""

import sys

if __package__:
    from .ingest_gutenberg import marker_title, normalize_chapter_headings
else:
    from ingest_gutenberg import marker_title, normalize_chapter_headings


if __name__ == "__main__":
    text = normalize_chapter_headings(sys.stdin.read())
    for line in text.splitlines():
        if marker_title(line):
            print(marker_title(line), file=sys.stderr)
    if text:
        print(text)
