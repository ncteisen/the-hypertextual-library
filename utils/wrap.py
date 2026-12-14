"""Wrap stdin without breaking chapter markers or splitting long words."""

import sys

if __package__:
    from .ingest_gutenberg import DEFAULT_LINE_WIDTH, wrap_text
else:
    from ingest_gutenberg import DEFAULT_LINE_WIDTH, wrap_text


if __name__ == "__main__":
    source = sys.stdin.read()
    if source:
        sys.stdout.write(wrap_text(source, DEFAULT_LINE_WIDTH))
