"""Rank shared five-word sequences for editorial review. Run from the repo root.

This is an offline scouting aid only. Punctuation, verse numbers and paragraph
boundaries are ignored, so check the original context before using a match.
"""
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path


def candidates():
    words = {}
    counts = Counter()
    corpus = []
    for book in json.loads(Path('data.json').read_text())['books']:
        slug = book['uniquename']
        tokens = []
        lines = []
        for number, line in enumerate(Path('books', slug, 'text.txt').read_text().splitlines(), 1):
            if line.startswith('--------'):
                continue
            for word in re.findall(r"[^\W\d_]+", line.lower()):
                tokens.append(words.setdefault(word, len(words)))
                lines.append(number)
        counts.update(tokens)
        corpus.append((slug, tokens, lines))

    # Use compact keys in the first pass. Regroup by actual words on the
    # second pass, so hash collisions cannot yield spurious matches.
    seen = set()
    repeated = set()
    for _, tokens, _ in corpus:
        for i in range(len(tokens)-4):
            key = hash(tuple(tokens[i:i+5]))
            if key in seen:
                repeated.add(key)
            seen.add(key)
    del seen
    groups = defaultdict(dict)
    for slug, tokens, lines in corpus:
        for i in range(len(tokens)-4):
            phrase = tuple(tokens[i:i+5])
            if hash(phrase) in repeated:
                groups[phrase].setdefault(slug, (i, tokens, lines[i]))
    names = list(words)
    for phrase, matches in groups.items():
        if len(matches) < 2:
            continue
        positions = list(matches.values())
        if all(i for i, _, _ in positions) and len({t[i-1] for i,t,_ in positions}) == 1:
            continue
        n = 5
        while all(i+n < len(t) for i,t,_ in positions) and len({t[i+n] for i,t,_ in positions}) == 1:
            n += 1
        start, tokens, _ = positions[0]
        sequence = tokens[start:start+n]
        score = sum(math.log(800000/counts[w]) for w in sequence)
        yield score, ' '.join(names[w] for w in sequence), ' '.join(
            f'{s}:{pos[2]}' for s,pos in matches.items())


if __name__ == '__main__':
    for score, phrase, refs in sorted(candidates(), reverse=True)[:int(sys.argv[1]) if sys.argv[1:] else 500]:
        print(f'{score:.1f}\t{phrase}\t{refs}')
