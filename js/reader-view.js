'use strict';

const ReaderView = (() => {
    function element(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        return node;
    }

    // Use one backing span per source line, even where the text flows as a
    // paragraph. Browser selections, bookmarks and search all use its offsets.
    function renderText(container, text, ranges, clickable = true, offset = 0) {
        const cuts = new Set([0, text.length]);
        const tokens = clickable ? HyperText.tokens(text) : [];
        for (const {start, end} of tokens) {
            cuts.add(start);
            cuts.add(end);
        }
        for (const {start, end} of ranges) {
            if (start > offset && start < offset + text.length) cuts.add(start - offset);
            if (end > offset && end < offset + text.length) cuts.add(end - offset);
        }
        const edges = [...cuts].sort((a, b) => a - b);
        let tokenIndex = 0;
        for (let i = 1; i < edges.length; i++) {
            const start = edges[i - 1];
            const end = edges[i];
            while (tokens[tokenIndex]?.end <= start) tokenIndex++;
            const token = tokens[tokenIndex];
            const word = token && token.start <= start && token.end >= end;
            const active = ranges.filter(range => range.start <= offset + start && range.end >= offset + end);
            let part = document.createTextNode(text.slice(start, end));
            if (word) {
                const link = element('a', 'result-word');
                link.href = '#search-results';
                link.draggable = false;
                link.tabIndex = -1;
                link.dataset.word = token.text;
                link.dataset.start = offset + token.start;
                link.append(part);
                part = link;
            }
            if (active.length) {
                const mark = element('mark', active.map(range => range.cls).join(' '));
                const note = active.find(range => range.note);
                if (note) mark.title = note.note || 'Saved highlight';
                mark.append(part);
                part = mark;
            }
            container.append(part);
        }
    }

    // Hidden punctuation still counts in Range.toString(), keeping selections
    // aligned with the source even after an italic phrase or a two-character dash.
    function typeset(span, text, ranges, italic, base = 0) {
        let parent = span;
        function hide(value) {
            const token = element('span', '', value);
            token.hidden = true;
            parent.append(token);
        }
        function setItalic(on) {
            parent = on ? element('em') : span;
            if (on) span.append(parent);
        }
        setItalic(italic);
        let offset = 0;
        for (const match of text.matchAll(/_\{(\d+)\}|_|--/g)) {
            const start = match.index;
            renderText(parent, text.slice(offset, start), ranges, true, base + offset);
            if (match[1]) {
                hide('_{');
                const sub = element('sub');
                renderText(sub, match[1], ranges, true, base + start + 2);
                parent.append(sub);
                hide('}');
            } else if (match[0] === '--') {
                renderText(parent, '—', ranges, true, base + start);
                hide('-');
            } else {
                italic = !italic;
                if (!italic) setItalic(false);
                hide('_');
                if (italic) setItalic(true);
            }
            offset = start + match[0].length;
        }
        renderText(parent, text.slice(offset), ranges, true, base + offset);
    }

    function contentsRow(paragraph, destination, turn) {
        paragraph.classList.add('contents-row');
        const title = element('span', 'contents-text');
        // The page number navigates. Words in both columns retain click-to-search.
        const jump = element('button', 'contents-jump', destination.page + ' →');
        jump.setAttribute('aria-label', 'Go to ' + destination.title + ', page ' + destination.page);
        jump.onclick = () => turn(destination.page);
        paragraph.append(title, jump);
        return title;
    }

    // Some verses start halfway through a source line. Keep their numbers
    // selectable and leave the rest of the line at its original offsets.
    function numberedLine(span, text, ranges) {
        let start = 0;
        for (const match of text.matchAll(/\b\d+:\d+\b/g)) {
            typeset(span, text.slice(start, match.index), ranges, false, start);
            if (match.index) span.append(document.createElement('br'));
            const label = element('span', 'verse-number');
            renderText(label, match[0], ranges, true, match.index);
            span.append(label);
            start = match.index + match[0].length;
        }
        typeset(span, text.slice(start), ranges, false, start);
    }

    function page(model, pageNumber, matches, notes, target, verse, turn) {
        const body = document.getElementById('page-text');
        body.replaceChildren();
        body.classList.toggle('verse', !!verse);
        const pageLines = model.pages[pageNumber - 1];
        const last = pageLines.at(-1);
        const chapter = model.chapterForLine(last);
        const first = pageLines[0];
        const byLine = new Map();
        function add(hit, cls, note) {
            if (hit.line > last || hit.endLine < first) return;
            for (let line = Math.max(first, hit.line); line <= Math.min(last, hit.endLine); line++) {
                const start = line === hit.line ? hit.start : 0;
                const end = line === hit.endLine ? hit.end : model.lines[line - 1].length;
                if (end <= start || end > model.lines[line - 1].length) continue;
                if (!byLine.has(line)) byLine.set(line, []);
                byLine.get(line).push({start, end, cls, note});
            }
        }
        for (const hit of matches) {
            if (hit.line > last) break;
            add(hit, hit.alt ? 'searched-word alternate' : 'searched-word');
        }
        for (const note of notes) {
            if (note.kind === 'highlight' || note.kind === 'note') add({...note, start: note.offset}, 'annotated', note);
        }
        if (target) add(target, 'selected-passage');

        const summary = document.getElementById('chapter-title');
        summary.replaceChildren();
        renderText(summary, chapter.title, chapter.skip ? byLine.get(chapter.line) || [] : [], false);
        summary.setAttribute('aria-label', chapter.title + ' · Choose a chapter');
        let paragraph, container;
        for (const line of pageLines) {
            const text = model.lines[line - 1];
            if (!text.trim()) { paragraph = null; continue; }
            const section = model.chapterForLine(line);
            const heading = section.skip && line === section.line;
            if (heading && section === chapter) continue;
            const row = model.contentsRows.get(line);
            const tab = model.gutenbergMarkup ? text.indexOf('\t') : -1;
            if (!paragraph || heading || tab >= 0 || (section.contents && (!row || row.line === line))) {
                paragraph = element(heading ? 'h3' : 'p', 'reader-paragraph');
                body.append(paragraph);
                container = row ? contentsRow(paragraph, row.destination, turn) : paragraph;
                if (section.contents && !row) paragraph.classList.add('contents-heading');
                if (/^\s*\[Illustration:/.test(text)) paragraph.classList.add('illustration-caption');
            } else {
                container.append(model.joinsPrevious(line) ? model.separator(line) : document.createElement('br'));
            }
            const span = element('span', 'reader-line');
            span.dataset.line = line;
            span.id = 'L' + line;
            const indent = model.indents.get(line);
            if (indent) span.style.paddingInlineStart = 'min(35%, ' + indent * .45 + 'em)';
            if (target && target.line === line) span.classList.add('reader-line--target');
            container.append(span);
            const ranges = byLine.get(line) || [];
            const prefix = row?.line === line && text.match(/^\s*(?:(?:chapter|stave)\s+)?(?:[IVXLCDM]+|\d+|the last)\b[.:]?\s*—?\s*(?=[^.:—\s])/i);
            const offset = prefix ? prefix[0].length : 0;
            if (prefix) {
                const label = element('span', 'contents-label');
                renderText(label, prefix[0], ranges);
                span.append(label);
                container.classList.add('contents-numbered');
                if (!/chapter|stave/i.test(prefix[0])) container.classList.add('short-label');
            }
            if (tab >= 0) {
                // The tab stays in the first cell for selections and source offsets.
                paragraph.classList.add('column-row');
                const left = element('span'), right = element('span');
                typeset(left, text.slice(0, tab + 1), ranges, model.startsItalic(line));
                typeset(right, text.slice(tab + 1), ranges, false, tab + 1);
                span.append(left, right);
            } else if (model.numberedVerses) {
                numberedLine(span, text, ranges);
            } else if (model.gutenbergMarkup) {
                if (/^\s*\*(?:\s+\*)+\s*$/.test(text)) paragraph.classList.add('section-break');
                typeset(span, text.slice(offset), ranges, model.startsItalic(line), offset);
            } else {
                renderText(span, text.slice(offset), ranges, true, offset);
            }
            if (heading || tab >= 0) paragraph = null;
        }
        // Roving tab stop: tab through the page once, use arrows within it.
        const word = body.querySelector('.result-word');
        if (word && !document.body.classList.contains('focus-mode')) word.tabIndex = 0;
    }

    function selection(model) {
        const selection = window.getSelection();
        if (!selection.rangeCount || selection.isCollapsed) return null;
        const range = selection.getRangeAt(0);
        const body = document.getElementById('page-text');
        if (!body.contains(range.commonAncestorContainer)) return null;
        const spans = Array.from(body.querySelectorAll('[data-line]')).filter(n => range.intersectsNode(n));
        if (!spans.length) return null;
        function offset(span, node, position, fallback) {
            if (!span.contains(node)) return fallback;
            const before = document.createRange();
            before.selectNodeContents(span);
            before.setEnd(node, position);
            return before.toString().length;
        }
        const line = Number(spans[0].dataset.line);
        const endLine = Number(spans.at(-1).dataset.line);
        const start = offset(spans[0], range.startContainer, range.startOffset, 0);
        const end = offset(spans.at(-1), range.endContainer, range.endOffset, model.lines[endLine - 1].length);
        return {line, start, endLine, end};
    }

    function excerpt(model, hit, radius = 85, limit, clickable = false) {
        // Keep two expressions that occur together distinguishable.
        const end = hit.partner || hit;
        const span = {...hit, end: end.end, endLine: end.endLine};
        const snippet = model.snippet(span, radius, limit);
        const ranges = [{start: snippet.start, end: snippet.end, cls: hit.alt ? 'alternate' : 'searched-word'}];
        if (hit.partner) {
            ranges[0].end = snippet.start + quote(model, hit).length;
            ranges.push({start: snippet.end - quote(model, end).length,
                end: snippet.end, cls: end.alt ? 'alternate' : 'searched-word'});
        }
        const fragment = document.createDocumentFragment();
        renderText(fragment, snippet.text, ranges, clickable);
        return fragment;
    }

    function quote(model, hit) {
        return model.quote(hit);
    }

    return {element, page, selection, quote, excerpt, renderText};
})();
