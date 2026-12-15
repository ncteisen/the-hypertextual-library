# Content Review

Latest additions checked on 2026-12-14.

This is a lightweight deployment-safety note, not legal advice. The project is
configured for a US-hosted GitHub Pages deployment, so the working rule for
revival is: only ship texts that are safe to redistribute in the United States.

## Removed From Deployable Content

- `1984` by George Orwell was removed. It was published in 1949 and is not
  expected to enter the US public domain until 2045 if its copyright was
  properly renewed.
- `Animal Farm` by George Orwell was removed. It was published in 1945 and is
  generally expected to remain protected in the US until 2041.
- The movie/script section was removed because the revived project is books-only
  and the existing screenplay was not appropriate for a public-domain book
  library.

## Current Review Notes

- As of 2026 in the United States, works published in 1930 have entered the
  public domain; older publication dates are a useful initial screen, but each
  text and edition still needs its own provenance check.
- Keep source URLs, edition notes, and public-domain rationale with any future
  additions.
- `ingestion_candidates.json` records Project Gutenberg candidates and their
  check dates. Review each imported `books/<uniquename>/source.json` with
  the generated reader page before deployment.
- On 2026-12-14, Project Gutenberg listed Jane Austen’s
  [*Emma*](https://www.gutenberg.org/ebooks/158) (1815, 55 chapters),
  [*Persuasion*](https://www.gutenberg.org/ebooks/105) (1817, 24 chapters)
  and [*Sense and Sensibility*](https://www.gutenberg.org/ebooks/161)
  (1811, 50 chapters) as public domain in the United States. The readers
  omit title pages, contents lists and Gutenberg notices. *Emma* restarts
  chapter numbering in each volume, so its menu names both volume and chapter.
- On 2026-12-14, Project Gutenberg also listed Austen’s
  [*Northanger Abbey*](https://www.gutenberg.org/ebooks/121) and
  [*Mansfield Park*](https://www.gutenberg.org/ebooks/141), Anne Brontë’s
  [*The Tenant of Wildfell Hall*](https://www.gutenberg.org/ebooks/969)
  and Ann Radcliffe’s [*The Mysteries of Udolpho*](https://www.gutenberg.org/ebooks/3268)
  as public domain in the United States. The readers retain Austen’s
  advertisement, Brontë’s preface and Radcliffe’s opening epigraph.
- John Steinbeck’s 1929 novel [*Cup of Gold*](https://standardebooks.org/ebooks/john-steinbeck/cup-of-gold)
  entered the US public domain in 2025, as documented by
  [Duke Law](https://cspd.law.duke.edu/publicdomainday/2025/).
  The reader uses the five chapters of Alex Cabal’s Standard Ebooks
  transcription, including all 32 numbered sections and the opening passages
  of Chapters II, III and IV. The edition credits and license are in
  [the source record](books/cup_of_gold/source.json).
- The 50 illustrated covers were created for The Hypertext Library using
  OpenAI image generation and separate typesetting. The illustrations are
  independent of the source editions.
- Imported covers should have provenance in `books/<uniquename>/source.json`.
  `utils/fetch_openlibrary_covers.py` uses Open Library rather than scraping
  Goodreads because Open Library documents a cover API for public-facing use.

## References

- Duke Law, Public Domain Day 2026:
  https://web.law.duke.edu/cspd/publicdomainday/2026/
- LegalClarity, `1984` public-domain overview:
  https://legalclarity.org/when-does-1984-enter-the-public-domain/
- LegalClarity, `Animal Farm` public-domain overview:
  https://legalclarity.org/is-animal-farm-in-the-public-domain/
- Project Gutenberg license:
  https://www.gutenberg.org/policy/license
- Project Gutenberg robot access guidance:
  https://www.gutenberg.org/policy/robot_access.html
- Open Library Covers API:
  https://openlibrary.org/dev/docs/api/covers
