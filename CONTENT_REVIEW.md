# Content Review

Last reviewed: 2026-05-03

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
- `ingestion_candidates.json` records Project Gutenberg candidates checked on
  2026-05-04. Treat it as an import queue, not publication approval; each
  imported `books/<uniquename>/source.json` should still be reviewed with the
  generated reader page before deployment.
- The 42 illustrated covers were created for The Hypertext Library using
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
