"""Checks shared by the book importer, cover fetcher, and site generator."""

import re


RESERVED_SLUGS = {
    "books", "reader", "local", "css", "js", "dictionary", "graphics",
    "template", "fonts", "utils", "tests",
}


def valid_slug(value):
    """A work owns one new directory at the root of the published site."""
    return (
        isinstance(value, str)
        and re.fullmatch(r"[a-z0-9][a-z0-9_-]*", value) is not None
        and value not in RESERVED_SLUGS
    )
