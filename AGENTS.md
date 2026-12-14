# AGENTS.md

This file gives Codex repo-specific guidance for working on The Hypertextual
Library.

## Project Overview

The Hypertextual Library is a static site for reading public-domain texts
hypertextually. On a work page, every rendered word is clickable: clicking a
word searches the full text for other occurrences, while Alt+click attempts a
dictionary lookup.

The site is intended for GitHub Pages and is configured with `CNAME` for
`hypertextlibrary.com`.

## Current Tooling

Use Python 3 explicitly on this machine:

```bash
python3 utils/generator.py
```

There is no repo-root `generator.py`, and `python` is not available in the
current local environment. The generator expects to be run from the repo root
because it opens paths like `template/template.html` and `data.json`.

The generator and Python tests use the standard library. JavaScript unit tests
use Node's test runner. For browser testing, serve the repo root as static files.

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## Source Of Truth

- `data.json` is the source of truth for book metadata.
- `template/template.html` is the template for each generated work page.
- `template/library.html` is the template for root `index.html`.
- `template/raw_text.js` wraps each work's raw text into a `raw_text` global.
- `books/<uniquename>/text.txt` is the source text for books.
- `books/<uniquename>/cover.jpg` is the source cover image copied into the
  generated clean-URL reader folder.
- Optional `chapters.json` and `source.json` files in each book directory
  supply line-based chapter corrections and edition metadata.

The main hand-authored runtime files are:

- `js/text-engine.js` for pagination, matching, source locations and snippets.
- `js/book-page-search.js` for navigation, settings, sharing, private imports
  and dictionary lookup. `js/reader-view.js`, `js/word-trails.js` and
  `js/margins.js` handle rendering, comparisons and notes.
- `js/common.js` for the shared theme, reading state and collection.
- `js/index.js` and `js/library-worker.js` for the shelf and full-text search.
- `css/light.css` and `css/dark.css` for the themes, plus `css/reader.css`
  and `css/library.css` for each layout.

## Generated Files

Running `python3 utils/generator.py` rewrites:

- `books/index.html`
- `placeholder.html`
- `local/index.html`
- `js/books.js`
- `js/word-index.json`
- `dictionary/letters/*.json` from `dictionary/dictionary.txt` and `dictionary/parse.py`
- `index.html`
- `<uniquename>/index.html`
- `<uniquename>/raw_text.js`
- `<uniquename>/cover.jpg`

Prefer editing `data.json`, `template/`, source text files, shared JS, or shared
CSS, then regenerate. Avoid hand-editing generated files unless the task is
explicitly about preserving or inspecting generated output.

## Adding A Book

1. Add an entry to `data.json` under `books` with `title`, `author`, and
   `uniquename`.
2. Create `books/<uniquename>/`.
3. Format source text from a public-domain source and save it as
   `books/<uniquename>/text.txt`.
4. Chapter headings should use this exact shape:

   ```text
   -------- Chapter Title --------
   ```

5. Keep lines roughly 75 characters or shorter for the current reader layout.
6. Add a cover image at `books/<uniquename>/cover.jpg`.
7. Run `python3 utils/generator.py` from the repo root.
8. Inspect the generated page in a browser and check that search, chapter
   navigation, pagination, and cover loading still work.

## Runtime Architecture

Each public work loads `raw_text.js` as a JSON-encoded string. The text engine
uses chapter markers or reviewed overrides, skips empty pages and preserves
one-based source lines and zero-based UTF-16 offsets for links. Keep search
previews separate from saved reading progress. Dictionary lookups load only
the requested letter.

The library filters existing cards and uses metadata in `js/books.js`. The
worker prefilters candidate books and searches their source text using the
same text engine. Keep private imports confined to the tab. Their file names,
text, searches and notes must stay out of storage, analytics and shared URLs.

## Known Revival Notes

- `js/book-page-search.js` now builds reader and result content mostly through
  DOM APIs. Keep escaping in mind if adding user-uploaded texts or broader
  content sources.
- Some candidate texts may not be public domain in every jurisdiction. Recheck
  copyright status before adding or redeploying texts publicly.

## Verification Checklist

For documentation-only changes, check `git diff` and `git status --short`.

For generator, template, metadata, text, or cover changes:

```bash
python3 utils/generator.py
python3 utils/generator.py --check
python3 -m unittest discover -s tests
node --test tests/*.test.js
git status --short
```

Then serve locally and inspect at least:

- `/`
- one generated book page, such as `/alice/`

On work pages, verify initial render, next/previous pagination, chapter dropdown,
manual search, click-to-search, highlighting, and light/dark toggle.
With Playwright and Chrome installed, run the interaction suite against
the local server with `SITE_URL=http://localhost:8000/ node tests/browser.cjs`.
