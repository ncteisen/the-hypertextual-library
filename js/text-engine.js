// The reader, library search worker and command-line tests share this model.
// Lines and pages are 1-based. Text offsets are UTF-16, with an exclusive end,
// matching String.slice and the browser's Range API.
(function () {
    'use strict';

    const PAGE_SIZE = 35;
    const MARKER = '--------';
    const LETTERS = '\\p{L}\\p{M}\\p{N}';
    const WORD = new RegExp(`[${LETTERS}]+(?:'[${LETTERS}]+)*`, 'gu');

    function quotes(text) {
        return text.replace(/[‘’ʼ]/g, "'");
    }

    function fold(text) {
        return quotes(text.normalize('NFC').toLowerCase());
    }

    function tokens(text) {
        return Array.from(quotes(text).matchAll(WORD), match => {
            const start = match.index;
            const end = start + match[0].length;
            return {text: text.slice(start, end), start, end, key: fold(match[0])};
        });
    }

    // A letter apostrophe lets a word boundary distinguish don't from don,
    // while the quotation marks around 'don' remain punctuation. Keep the
    // original reader's ability to find Heathcliff in Heathcliff’s.
    const INTERNAL_QUOTE = new RegExp(`([${LETTERS}])'(?=[${LETTERS}])`, 'gu');
    function pattern(query) {
        const parts = tokens(query).map(token => token.key.replace(/'/g, 'ʼ'));
        if (!parts.length) return null;
        // Only letter, number and combining-mark tokens enter the expression.
        // Newlines are hard boundaries. Soft wraps are spaces in the index.
        const phrase = parts.join(`[^${LETTERS}\\n]+`);
        const boundary = `(?![${LETTERS}])`;
        return new RegExp(`(?<![${LETTERS}])${phrase}(?=(?:ʼs)?${boundary})`, 'gu');
    }

    function clamp(value, max) {
        return Math.max(1, Math.min(max, Math.trunc(value) || 1));
    }

    // Prefer complete sentences at the edges. Long sentences (and works
    // without sentence punctuation) fall back to whole words with ellipses.
    function crop(before, middle, after, radius) {
        if (radius <= 0) return {text: middle, start: 0, end: middle.length};
        if (before.length > radius || after.length > radius) {
            const text = before + middle + after;
            const offset = before.length + middle.length;
            let from, to;
            const stops = /[.!?]["'”’)]* +(?=["'“‘(—-]*[\p{Lu}\p{N}])/gu;
            for (const stop of text.matchAll(stops)) {
                if (/\b(?:Mr|Mrs|Ms|Dr|St|Rev|Prof|Capt|[A-Z])\.$/.test(text.slice(0, stop.index + 1))) continue;
                const start = stop.index + stop[0].length;
                const end = start - 1;
                if (start >= before.length - radius && start <= before.length) from ??= start;
                if (end >= offset && end <= offset + radius) to = end - offset;
            }
            if (before.length > radius) {
                const space = before.indexOf(' ', before.length - radius - 1);
                before = from != null ? before.slice(from) : '… ' + (space < 0 ? '' : before.slice(space + 1));
            }
            if (after.length > radius) {
                const space = after.lastIndexOf(' ', radius);
                after = to != null ? after.slice(0, to) : after.slice(0, Math.max(0, space)) + ' …';
            }
        }
        return {text: before + middle + after, start: before.length, end: before.length + middle.length};
    }

    // Old page links used 35 raw lines with padding at every marker except
    // the first. Resolve these against the source before editing any headings.
    function legacyStarts(lines) {
        const starts = [];
        let seenHeading = false;
        let n = 0;
        lines.forEach((text, i) => {
            if (text.includes(MARKER)) {
                if (seenHeading) n = 0;
                seenHeading = true;
            }
            if (!n) starts.push(i + 1);
            n = (n + 1) % PAGE_SIZE;
        });
        return starts;
    }

    function headings(lines, overrides) {
        const found = [];
        lines.forEach((raw, i) => {
            if (!raw.includes(MARKER)) return;
            const text = raw.trim();
            if (!text.startsWith(MARKER) || !text.endsWith(MARKER)) return;
            const title = text.slice(MARKER.length, -MARKER.length).trim();
            lines[i] = title;
            if (title) found.push({line: i + 1, title, skip: 1});
        });
        const chapters = overrides ? overrides.map(({line, title, skip = 1}) =>
            ({line, title, skip})) : found;
        if (!chapters.length || lines.slice(0, chapters[0].line - 1).some(s => s.trim())) {
            chapters.unshift({line: 1, title: chapters.length ? 'Front matter' : 'Opening', skip: 0});
        }
        return chapters;
    }

    function create(text, {chapters: overrides, verse = false, gutenbergMarkup = false} = {}) {
        const lines = text.split(/\r\n?|\n/);
        const oldStarts = legacyStarts(lines);
        const chapters = headings(lines, overrides);
        const pages = [];
        const hidden = new Set();
        const breaks = new Set();
        let pending = [];

        // Keep original source positions, even for an edition whose heading
        // spans multiple lines. Only the first line displays the combined title.
        chapters.forEach(({line, title, skip}, index) => {
            const stop = chapters[index + 1]?.line || lines.length + 1;
            breaks.add(line);
            if (skip) {
                lines[line - 1] = title;
                pending.push(line);
                for (let i = 1; i < skip; i++) hidden.add(line + i);
                breaks.add(line + skip);
            }
            for (let start = line; start < stop; start += PAGE_SIZE) {
                const end = Math.min(start + PAGE_SIZE, stop);
                let first = Math.max(start, line + skip);
                let last = end - 1;
                while (first <= last && !lines[first - 1].trim()) first++;
                while (last >= first && !lines[last - 1].trim()) last--;
                if (first > last) continue;
                // Keep isolated part titles with the next chapter's prose.
                for (let i = first; i <= last; i++) pending.push(i);
                pages.push(pending);
                pending = [];
            }
        });
        if (pending.length) pages.push(pending);

        function pageForLine(line) {
            let low = 0, high = pages.length - 1;
            while (low < high) {
                const mid = (low + high) >>> 1;
                const page = pages[mid];
                if (page[page.length - 1] < line) low = mid + 1;
                else high = mid;
            }
            return low + 1;
        }

        function legacyPage(page) {
            return pageForLine(oldStarts[clamp(page, oldStarts.length) - 1]);
        }

        chapters.forEach(chapter => { chapter.page = pageForLine(chapter.line); });
        function chapterForLine(line) {
            let low = 0, high = chapters.length - 1;
            while (low < high) {
                const mid = (low + high + 1) >>> 1;
                if (chapters[mid].line > line) high = mid - 1;
                else low = mid;
            }
            return chapters[low];
        }

        function joinsPrevious(line) {
            return !verse && line > 1 && !breaks.has(line) &&
                !hidden.has(line) && !hidden.has(line - 1) &&
                lines[line - 1].trim() && lines[line - 2].trim();
        }

        // Build on first search. One string and one offset per source line
        // avoid allocating an object for every word in a large book.
        let searchable;
        const starts = new Uint32Array(lines.length + 1);
        const originalOffsets = new Map();
        function buildIndex() {
            let offset = 0;
            const chunks = lines.map((line, i) => {
                const n = i + 1;
                starts[n] = offset;
                const value = hidden.has(n) ? '' : fold(line);
                if (!hidden.has(n) && (value.length !== line.length || line.normalize('NFC') !== line)) {
                    // A decomposed accent or case mapping such as İ may change
                    // the length. Only these lines need an offset translation.
                    const map = new Map();
                    const original = tokens(line);
                    tokens(value).forEach((word, j) => {
                        map.set(word.start, original[j].start);
                        map.set(word.end, original[j].end);
                        if (word.key.endsWith("'s")) map.set(word.end - 2, original[j].end - 2);
                    });
                    originalOffsets.set(n, map);
                }
                offset += value.length + 1;
                return (joinsPrevious(n) ? ' ' : '\n') + value;
            });
            searchable = chunks.join('').slice(1).replace(INTERNAL_QUOTE, '$1ʼ');
        }

        function originalOffset(line, index) {
            const local = index - starts[line];
            return originalOffsets.get(line)?.get(local) ?? local;
        }

        function search(query, throughLine = lines.length) {
            const regex = pattern(query);
            if (!regex || throughLine < 1) return [];
            if (searchable === undefined) buildIndex();
            const limit = Math.min(Math.floor(throughLine), lines.length);
            const corpus = limit < lines.length ? searchable.slice(0, starts[limit + 1] - 1) : searchable;
            const hits = [];
            let line = 1;
            for (const match of corpus.matchAll(regex)) {
                while (line < limit && starts[line + 1] <= match.index) line++;
                const finish = match.index + match[0].length;
                let endLine = line;
                while (endLine < limit && starts[endLine + 1] < finish) endLine++;
                hits.push({
                    line, start: originalOffset(line, match.index),
                    endLine, end: originalOffset(endLine, finish)
                });
            }
            return hits;
        }

        // Emphasis can cross a line or page. An underscore before a subscript
        // is part of the formula, not an emphasis boundary.
        const continuations = new Set();
        if (gutenbergMarkup) {
            let italic = false;
            lines.forEach((line, i) => {
                if (italic) continuations.add(i + 1);
                if (line.match(/_(?!\{\d+\})/g)?.length % 2) italic = !italic;
            });
        }
        const startsItalic = line => continuations.has(line);

        // Excerpt boundaries can fall inside a subscript or italic phrase.
        // Search results, notes and shared links still address the original text.
        function plainText(value) {
            return gutenbergMarkup ? value.replace(/[_{}]/g, '').replaceAll('--', '—') : value;
        }

        function snippet(hit, radius = 85, throughLine = lines.length) {
            const {line, start, endLine, end} = hit;
            const collapse = s => s.replace(/\s+/g, ' ');
            let before = collapse(lines[line - 1].slice(0, start));
            let after = collapse(lines[endLine - 1].slice(end));
            for (let n = line; before.length <= radius && joinsPrevious(n); n--) {
                before = collapse(lines[n - 2] + ' ' + before);
            }
            for (let n = endLine; after.length <= radius && n < throughLine &&
                 n < lines.length && joinsPrevious(n + 1); n++) {
                after = collapse(after + ' ' + lines[n]);
            }
            const selected = lines.slice(line - 1, endLine);
            selected[selected.length - 1] = selected[selected.length - 1].slice(0, end);
            selected[0] = selected[0].slice(start);
            return crop(plainText(before.trimStart()), plainText(collapse(selected.join(' '))),
                plainText(after.trimEnd()), radius);
        }

        return {lines, chapters, pages, pageForLine, legacyPage, chapterForLine, search, snippet,
            plainText, gutenbergMarkup, startsItalic};
    }

    const HyperText = {create, tokens};
    if (typeof module !== 'undefined' && module.exports) module.exports = HyperText;
    else globalThis.HyperText = HyperText;
})();
