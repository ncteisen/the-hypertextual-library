# Library improvements

See the [README](README.md) for current controls, import steps and tests.

## Available in this checkout

- The library has featured word trails, title and author filters, full-text
  search, passage comparisons across books and a private reader for local files.
- Readers can follow or compare phrases, limit searches to their reading
  position, pin passages, share selections and look up definitions. Notes,
  bookmarks, highlights and saved trails support named collections.
- The build validates catalog entries and chapter ranges, generates a word
  index and dictionary files, and checks for stale output with `--check`.
  The importer and cover tool support previews without changing book files.
- Chapter navigation was checked across all 50 works. Thirty-three have explicit
  chapter lists to handle contents pages, missing headings and split titles.
  Seventeen use the markers already in their source texts.

## Editorial work

- All 30 Project Gutenberg entries in `ingestion_candidates.json` and the
  Standard Ebooks edition of *Cup of Gold* have been imported. Their
  `source.json` records still say `needs_human_review`. Review each edition,
  translator credit, cover match and redistribution status before changing
  that flag. Follow [the content review](CONTENT_REVIEW.md).
- The other 19 books lack source records. Start with the books used in
  featured trails, including *Ulysses*, *The Great Gatsby* and *Moby-Dick*.
  Confirm each source against the actual text and record cover provenance.
- Proofread illustrations, footnotes and front matter against those editions.
  Check saved passage locations and featured excerpts after any source edits.
- Expand curated trails with short commentary and links to specific lines.
  Add publication year, language and genre where the edition supports them.

## Ideas to explore

- Export notes and search results in portable formats and restore saved
  collections after changing browsers.
- Add a full concordance, common-word filters, nearby-word counts and chapter
  frequency comparisons. Normalize counts for chapters of different lengths.
- Explore case-sensitive and language-aware search, and optional offline
  reading for selected books.
- Add visual regression checks for both themes, narrow screens and enlarged
  type. Test keyboard and screen-reader navigation on real devices.
