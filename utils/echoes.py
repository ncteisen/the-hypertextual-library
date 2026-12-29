"""Resolve curated excerpts against the original, untypeset source lines."""

import re


def utf16_length(text):
    return len(text.encode("utf-16-le")) // 2


def resolve(lines, line, quote):
    if type(line) is not int or not 1 <= line <= len(lines) or not quote.strip():
        raise ValueError(f"Invalid line or excerpt at {line}")
    # Only whitespace can change at a wrap. Punctuation, case and Gutenberg
    # markup all have to match, and the start must be unique on this line.
    window = "\n".join(lines[line-1:line+quote.count(" ")])
    pattern = r"\s+".join(map(re.escape, quote.split()))
    matches = [m for m in re.finditer(pattern, window) if m.start() < len(lines[line-1])]
    if len(matches) != 1:
        raise ValueError(f"Expected one match on line {line} for {quote!r}")
    match = matches[0]
    end_line = line + match.group().count("\n")
    return dict(line=line, offset=utf16_length(window[:match.start()]),
                endLine=end_line, end=utf16_length(window[:match.end()].split("\n")[-1]))


def compile_trails(trails, works):
    sources = {book["uniquename"]: (book, text.split("\n")) for book, text, _ in works}
    result = []
    seen = set()
    for trail in trails:
        key = re.sub("[^a-z0-9]+", "-", trail["title"].lower()).strip("-")
        if not key or key in seen or not trail["why"].strip() or trail["kind"] not in ("Echo", "Allusion", "Motif"):
            raise ValueError(f"Invalid or duplicate trail {key}")
        seen.add(key)
        passages = []
        for slug, line, quote in trail["passages"]:
            if slug not in sources:
                raise ValueError(f"{key}: unknown work {slug}")
            book, lines = sources[slug]
            try:
                position = resolve(lines, line, quote)
            except ValueError as error:
                raise ValueError(f"{key}, {slug}: {error}") from error
            passages.append(dict(slug=slug, revision=book["revision"], quote=quote, **position))
        if len({p["slug"] for p in passages}) < 2:
            raise ValueError(f"{key} needs at least two works")
        result.append(dict(trail, id=key, passages=passages))
    return result
