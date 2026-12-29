# The Hypertext Library

[The Hypertext Library](https://hypertextlibrary.com/) is a static reading site
for 50 classic works. Click any word to see it in other passages, or follow a
featured word trail from the library.

## Try it

- **Explore 100 literary trails** opens `/echoes/`. Pick a trail by book,
  author, phrase or type. Select an excerpt to read it in context, then use
  **Next passage** to follow the trail without changing your place.
- Browse the covers or choose **List view** to see full titles and authors
  alongside smaller covers. The library remembers your choice in this browser.
- Follow the **black veil** trail to read Catherine’s guess in *Northanger
  Abbey* alongside the scene she’s reading in *The Mysteries of Udolpho*.
- Choose **Full text** and search for `great fish to swallow up Jonah`. Pin
  *Moby-Dick*, then compare it with the Bible. Step through the passages in
  either book and copy a link to the pair.
- In a book, click a word or type a phrase in **Search**. Use the arrows to
  step through passages, or open **Chapters with matches** or **All passages**
  to jump ahead. **View passage** takes you to the text. After a detour,
  return to your place or choose **Read from here**.
- Open **Options** to compare two terms or limit results to the pages
  you've read. When comparing, click either count to see just that term.
  **More** lets you save a trail, add a note, copy a link or search all books.
- Select text to highlight, annotate, search, or copy a passage link.
  Alt/Option-click a word or choose **Define** for the built-in dictionary.
  **Aa** adjusts text size and spacing. **Focus** hides distractions.
- Use the left and right arrows to turn pages, `/` to search, `[` and `]` to
  step through matches, and Escape to leave focus mode. When a word has
  keyboard focus, the arrows move between words.

For library books, reading progress, bookmarks, notes, highlights and saved
trails stay in this browser. **My collection** groups saved items across books.
Clearing site data removes them. Shared links can include the search terms and
passage coordinates. They leave out your notes.

On the public site the existing Umami counter records a page view without
search parameters. A book view can count three milestones once each when
a search yields a passage, a second distinct passage opens and reading
resumes. The events omit the terms, text, source positions and notes.
The private file reader loads no analytics script.

**Open a text** at `/local/` reads a plain text or Markdown file in the tab.
Choose the line-break option for poetry. The file stays on your device. Closing
or reloading the tab clears the text and its notes.

## Build and test

Run from the repository root. The generator uses Python 3 and its standard
library. Serve the site over HTTP so the search worker and dictionary can load
their files.

```bash
python3 utils/generator.py
python3 -m http.server 8262 --bind 127.0.0.1
```

Open [the library](http://127.0.0.1:8262/), [Alice](http://127.0.0.1:8262/alice/)
or [the private reader](http://127.0.0.1:8262/local/). In a second terminal,
check generated files without writing them and run the Python and Node tests.

```bash
python3 utils/generator.py --check
python3 -m unittest discover -s tests
node --test tests/*.test.js
```

The browser suite also needs the running server, Playwright available to Node
and a locally installed Chrome.

```bash
SITE_URL=http://127.0.0.1:8262/ node tests/browser.cjs
SITE_URL=http://127.0.0.1:8262/ node tests/echoes.cjs
```

## What to edit

- `data.json` lists each work's `title`, `author` and unique directory name
  (`uniquename`). Optional `sort_author` controls shelving. Set `verse` to
  `true` to preserve line breaks. Set `gutenbergMarkup` to `true` for editions
  that use `_italics_`, `--` for an em dash and `_{2}` for a subscript.
  In these editions a tab separates two cells of a table row. Use
  `"lineBreaks": [[3, 6], [15, 18]]` to preserve the lines and relative
  indentation of poems or lists in prose. Ranges are one-based and inclusive.
  Set `numberedVerses` for chapter and verse references like `1:15` in the Bible.
- `books/<uniquename>/` holds `text.txt`, `cover.jpg` and, where available,
  `source.json` for edition and cover details and `chapters.json` for navigation.
  The reader uses `source.name` and `source.ebook_url` for its edition link.
  Use a 7∶10 cover (currently 504 × 720 pixels) with the title and author
  legible at shelf size. The generator copies it to the reader directory.
- `template/`, the shared scripts in `js/` and styles in `css/` control the
  library and readers. `js/text-engine.js` provides the same matching rules
  to readers and the library search worker. Phrase searches ignore case and
  can cross wrapped prose lines within a paragraph.
- `dictionary/dictionary.txt` and `dictionary/parse.py` supply the definitions.

Regenerate and include the changed output with source changes for GitHub Pages.
The generator writes `index.html`, redirects at `books/index.html` and
`placeholder.html`, the private reader in `local/`, each work's
`index.html`, `raw_text.js` and `cover.jpg`,
`js/books.js`, `js/word-index.json` and `dictionary/letters/*.json`.

### Literary trails

Edit `echoes.json` in reading order. Each passage contains a book slug, a
one-based starting line and the exact source excerpt with whitespace collapsed.
Keep original punctuation and markup. The generator resolves each excerpt to
UTF-16 coordinates in `echoes/trails.json`. Node tests check the full range
against the rendered edition and its page breaks. The optional browser test
opens every link and checks the highlighted text and reading history.

Use **Allusion** for references supported by a quotation or explicit reference
in the texts, with a short `basis` explaining the evidence. **Echo** describes
shared wording or a common reference without assuming borrowing. **Motif** is
an interpretation. An optional `phrase` highlights shared words in the excerpts.

To scout verbal parallels, run `python3 utils/mine_echoes.py 1000`. It ranks
shared sequences by length and word rarity and prints the first source line
per book. It can match front matter and cross paragraph boundaries. Read the
surrounding scenes before selecting examples. Conceptual pairings such as the
two microscopes also come from reading scenes with different wording.

### Link previews

The generator uses `CNAME` and `template/preview.html` to put Open Graph tags
in the public pages. A passage uses its book's illustration. Keep `og:url`
unset so Apple preserves the passage or comparison parameters. New books
default to the library illustration in `graphics/library.jpg`.

To add or refresh a book preview, set its `alt` text in `graphics/previews.json`.
The optional `position` is the vertical CSS percentage for framing the cover
art, from 0 at the top to 100 at the bottom. With the browser test tools
installed, run `node utils/preview-images.cjs alice` with the book's slug.
Check that the 1200 × 800 JPEG in `graphics/previews/` shows the illustration
without the lettering. Include that file and rerun `python3 utils/generator.py`.

## Add or review a book

Check the edition, translation and cover against [the content review](CONTENT_REVIEW.md).
All current entries in `ingestion_candidates.json` are already in the library.
Preview an existing text without downloading or writing anything.

```bash
python3 utils/ingest_gutenberg.py --list-candidates
python3 utils/ingest_gutenberg.py dracula --source-file books/dracula/text.txt --dry-run
```

For a new candidate, add its record to the manifest and replace `new_work`
below with its slug. Use lowercase letters, digits, underscores and hyphens.
Start with a letter or digit and avoid the reserved names in `utils/validation.py`.

```bash
python3 utils/ingest_gutenberg.py new_work --dry-run
python3 utils/ingest_gutenberg.py new_work
python3 utils/fetch_openlibrary_covers.py new_work --dry-run
```

The importer strips Gutenberg boilerplate, wraps prose, marks likely headings
and creates a placeholder cover and source record. Use `--verse` to preserve
poetic line breaks. A dry run prints the source and formatted excerpts side
by side. Review the text, heading
line numbers and warnings. Use `--start-regex` and `--end-regex` for custom
boundaries. Cover previews search Open Library. Omit `--dry-run` to fetch a
matching cover and record its source. Existing custom covers require `--force`.

For a manual edition, create the book directory, files and catalog record
directly. Use UTF-8 text with prose wrapped around 73 characters. The
`utils/chapterize.py` and `utils/wrap.py` stdin filters share the import rules.

### Chapter corrections

Use `-------- Chapter Title --------` in new texts. For existing editions,
preserve source lines so passage links keep working. An optional
`chapters.json` replaces the complete list of detected headings. For example,
a title split over two lines can be represented like this.

```json
[
  {"line": 1, "title": "Preface"},
  {"line": 20, "title": "Chapter I. The Arrival", "skip": 2}
]
```

Keep entries sorted by one-based source line. `skip` counts the source lines
replaced by that title, including the first. It defaults to 1. Use 0 to add a
heading while keeping all text. Recheck the list after any text changes.

Set `"contents": true` on a contents section in `chapters.json`. The reader
groups wrapped titles and links each page number to the next matching chapter
in reading order, including when the numbering restarts. Check each destination
after editing titles. Give subsequent material its own section. In *Dracula*,
the prefatory note uses `"skip": 0` to keep its first line.

For a reviewed import, run `python3 utils/ingest_gutenberg.py new_work --data-only`
to append it to `data.json`. Regenerate, run the checks and inspect the reader.
See [remaining work](IMPROVEMENT_IDEAS.md) for editorial and feature ideas.
