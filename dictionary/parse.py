"""Build a small on-demand file per initial from the bundled historical dictionary."""

import collections
import json
import re
from pathlib import Path


def entries(lines):
    """Definitions can start with either a number or Defn: and wrap across lines."""
    words = []
    chunk = []
    for raw in lines:
        line = raw.strip()
        heading = line.isupper() and re.fullmatch(r"[\w ;'-]+", line)
        start = re.match(r"^(?:Defn:|\d+\.)\s*(.*)", line)
        if chunk and (not line or heading or start):
            yield words, " ".join(chunk)
            chunk = []
        if heading:
            words = [word.strip().lower() for word in line.split(";")]
        elif start and words:
            chunk = [start.group(1)]
        elif chunk:
            chunk.append(line)
    if chunk:
        yield words, " ".join(chunk)


def generate(directory):
    letters = collections.defaultdict(dict)
    with (directory / "dictionary.txt").open(encoding="utf-8-sig") as source:
        for words, definition in entries(source):
            # In this edition a subject label can have a separate number
            # immediately before the actual definition, e.g. "1. (Zoöl.)".
            if re.fullmatch(r"\([^()]+\)", definition):
                continue
            for word in words:
                if not word or not "a" <= word[0] <= "z" or not definition.strip():
                    continue
                senses = letters[word[0]].setdefault(word, [])
                if len(senses) < 4 and definition not in senses:
                    senses.append(definition)
    # This headword is missing between RABBINITE and RABBITING in the source.
    letters["r"].setdefault("rabbit", [
        "A small, long-eared mammal with strong hind legs and a short tail, often living in burrows."
    ])
    for letter, words in sorted(letters.items()):
        yield directory / "letters" / (letter + ".json"), json.dumps(
            words, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode("utf-8")


if __name__ == "__main__":
    for path, data in generate(Path(__file__).resolve().parent):
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
