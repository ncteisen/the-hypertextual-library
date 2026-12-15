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
        const chapters = overrides ? overrides.map(chapter => ({skip: 1, ...chapter})) : found;
        if (!chapters.length || lines.slice(0, chapters[0].line - 1).some(s => s.trim())) {
            chapters.unshift({line: 1, title: chapters.length ? 'Front matter' : 'Opening', skip: 0});
        }
        return chapters;
    }

    // Match the last component of a reviewed heading. Consume destinations in
    // reading order because a new part or volume can restart at Chapter I.
    function contentsKey(title) {
        const text = fold(title.split(' · ').at(-1)).trim().replace(/^chapter\s+/, '')
            .replace(/\s+/g, ' ').split(/[.:—]/)[0].replaceAll('-', ' ');
        return text.match(/^(?:[ivxlcdm]+|\d+)\b/)?.[0] || text;
    }

    function indexContents(lines, chapters, index, rows, breaks) {
        const section = chapters[index];
        const targets = chapters.slice(index + 1);
        const keys = targets.map(chapter => contentsKey(chapter.title));
        let next = 0;
        for (let n = section.line + section.skip; n < targets[0]?.line; n++) {
            const text = lines[n - 1].trim();
            if (!text) continue;
            const match = keys.indexOf(contentsKey(text), next);
            if (match >= 0) {
                rows.set(n, {line:n, destination:targets[match]});
                next = match + 1;
            } else if (rows.has(n - 1) && !/^(?:book|volume|part|epilogue)\b/i.test(text)
                    && (/^\s*chapter\b/i.test(lines[rows.get(n - 1).line - 1]) || /^\s{8}/.test(lines[n - 1]))) {
                // A wrapped title shares a destination and stays searchable
                // across its source lines, unlike two adjacent entries.
                rows.set(n, rows.get(n - 1));
                continue;
            }
            breaks.add(n);
        }
    }

    // A page boundary can fall halfway through a contents entry or right
    // after the part it belongs to. Keep all lines of the entry together.
    function groupContents(pages, first, rows, lines) {
        for (let i = first + 1; i < pages.length; i++) {
            const previous = pages[i - 1], current = pages[i];
            while (current.length && rows.get(current[0])?.line < current[0]) {
                previous.push(current.shift());
            }
            if (!current.length) {
                pages.splice(i--, 1);
                continue;
            }
            if (!previous.some(n => rows.has(n))) continue;
            while (!rows.has(previous.at(-1))) {
                const n = previous.pop();
                if (lines[n - 1].trim()) current.unshift(n);
            }
        }
    }

    // Avoid a page turn for a single stray line. Split near the middle
    // of the previous page, preferring a paragraph boundary. Later chapters
    // retain their page numbers.
    function balanceTail(pages, lines) {
        const previous = pages.at(-2), last = pages.at(-1);
        if (last.length > 2 || previous.length < 12) return;
        const middle = Math.floor(previous.length / 2);
        let cut = middle;
        for (let distance = 0; distance <= middle / 2; distance++) {
            const blank = [middle + distance, middle - distance].find(i => !lines[previous[i] - 1].trim());
            if (blank !== undefined) { cut = blank; break; }
        }
        const from = previous[cut];
        previous.splice(cut);
        while (!lines[previous.at(-1) - 1].trim()) previous.pop();
        for (let n = last[0] - 1; n >= from; n--) last.unshift(n);
        while (!lines[last[0] - 1].trim()) last.shift();
    }

    function create(text, {uniquename, chapters: overrides, verse = false, gutenbergMarkup = false,
            lineBreaks = [], numberedVerses = false} = {}) {
        const lines = text.split(/\r\n?|\n/);
        const oldStarts = legacyStarts(lines);
        const chapters = headings(lines, overrides);
        const pages = [];
        const hidden = new Set();
        const breaks = new Set();
        const indents = new Map();
        const contentsRows = new Map();
        for (const [first, last] of lineBreaks) {
            // Preserve relative indentation (e.g. the Mouse's tale) without
            // carrying a printed page's left margin onto a narrow screen.
            const widths = lines.slice(first - 1, last).map(line => line.search(/\S/));
            const margin = widths.reduce((min, width) => width < 0 ? min : Math.min(min, width), Infinity);
            widths.forEach((width, i) => {
                breaks.add(first + i);
                if (width > margin) indents.set(first + i, width - margin);
            });
            breaks.add(last + 1);
        }
        let pending = [];

        // Keep original source positions, even for an edition whose heading
        // spans multiple lines. Only the first line displays the combined title.
        chapters.forEach(({line, title, skip, contents}, index) => {
            const stop = chapters[index + 1]?.line || lines.length + 1;
            breaks.add(line);
            if (contents) indexContents(lines, chapters, index, contentsRows, breaks);
            if (skip) {
                lines[line - 1] = title;
                pending.push(line);
                for (let i = 1; i < skip; i++) hidden.add(line + i);
                breaks.add(line + skip);
            }
            const firstPage = pages.length;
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
            if (contents) groupContents(pages, firstPage, contentsRows, lines);
            else if (uniquename && uniquename !== 'local' && pages.length >= firstPage + 2) {
                balanceTail(pages, lines);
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

        // Carry short fragments of a stanza or list across a page break.
        // Keep the same page count and leave some body text on both pages.
        for (const [first, last] of lineBreaks) {
            for (let i = pageForLine(first); i < pageForLine(last); i++) {
                const left = pages[i - 1], right = pages[i];
                if (left.at(-1) + 1 !== right[0] ||
                        chapterForLine(left.at(-1)) !== chapterForLine(right[0])) continue;
                let start = left.length, end = 0;
                while (left[start - 1] >= first && lines[left[start - 1] - 1].trim()) start--;
                while (right[end] <= last && lines[right[end] - 1].trim()) end++;
                const tail = left.length - start;
                if (!tail || !end || Math.min(tail, end) > 8) continue;
                if (tail <= end && start > 4) {
                    right.unshift(...left.splice(start));
                    while (!lines[left.at(-1) - 1].trim()) left.pop();
                } else if (end < tail && right.length - end > 4) {
                    left.push(...right.splice(0, end));
                    while (!lines[right[0] - 1].trim()) right.shift();
                }
            }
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
                !(numberedVerses && /^\d+:\d+/.test(lines[line - 1])) &&
                !(gutenbergMarkup && (lines[line - 1].includes('\t') || lines[line - 2].includes('\t'))) &&
                !hidden.has(line) && !hidden.has(line - 1) &&
                !!lines[line - 1].trim() && !!lines[line - 2].trim();
        }

        // Keep the printed hyphen in a compound split across source lines.
        function separator(line) {
            return gutenbergMarkup && /\p{L}-$/u.test(lines[line - 2]) && /^\p{Ll}/u.test(lines[line - 1]) ? '' : ' ';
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
            return gutenbergMarkup ? value.replace(/_\{(?=\d|$)|(?<=^|\d)\}|_/g, '').replaceAll('--', '—') : value;
        }

        const collapse = s => s.replace(/\s+/g, ' ');
        function quote({line, start, endLine, end}) {
            const selected = lines.slice(line - 1, endLine);
            selected[selected.length - 1] = selected.at(-1).slice(0, end);
            selected[0] = selected[0].slice(start);
            return plainText(collapse(selected.map((text, i) => i ? separator(line + i) + text : text).join('')));
        }

        function snippet(hit, radius = 85, throughLine = lines.length) {
            const {line, start, endLine, end} = hit;
            let before = collapse(lines[line - 1].slice(0, start));
            let after = collapse(lines[endLine - 1].slice(end));
            for (let n = line; before.length <= radius && joinsPrevious(n); n--) {
                before = collapse(lines[n - 2] + separator(n) + before);
            }
            for (let n = endLine; after.length <= radius && n < throughLine &&
                 n < lines.length && joinsPrevious(n + 1); n++) {
                after = collapse(after + separator(n + 1) + lines[n]);
            }
            return crop(plainText(before.trimStart()), quote(hit), plainText(after.trimEnd()), radius);
        }

        return {lines, chapters, pages, pageForLine, legacyPage, chapterForLine, search, snippet,
            plainText, quote, gutenbergMarkup, startsItalic, contentsRows, numberedVerses, indents, joinsPrevious, separator};
    }

    const HyperText = {create, tokens};
    if (typeof module !== 'undefined' && module.exports) module.exports = HyperText;
    else globalThis.HyperText = HyperText;
})();
