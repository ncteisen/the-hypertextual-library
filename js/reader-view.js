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
    function renderText(container, text, ranges, clickable = true) {
        const cuts = new Set([0, text.length]);
        const tokens = clickable ? HyperText.tokens(text) : [];
        for (const {start, end} of [...tokens, ...ranges]) {
            cuts.add(start);
            cuts.add(end);
        }
        const edges = [...cuts].sort((a, b) => a - b);
        let tokenIndex = 0;
        for (let i = 1; i < edges.length; i++) {
            const start = edges[i - 1];
            const end = edges[i];
            while (tokens[tokenIndex]?.end <= start) tokenIndex++;
            const token = tokens[tokenIndex];
            const word = token && token.start <= start && token.end >= end;
            const active = ranges.filter(range => range.start <= start && range.end >= end);
            let part = document.createTextNode(text.slice(start, end));
            if (word) {
                const link = element('a', 'result-word');
                link.href = '#search-results';
                link.draggable = false;
                link.tabIndex = -1;
                link.dataset.word = token.text;
                link.dataset.start = token.start;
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

    function page(model, pageNumber, matches, notes, target, verse) {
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
        let paragraph;
        for (const line of pageLines) {
            const text = model.lines[line - 1];
            if (!text.trim()) { paragraph = null; continue; }
            const section = model.chapterForLine(line);
            const heading = section.skip && line === section.line;
            if (heading && section === chapter) continue;
            if (!paragraph || heading) {
                paragraph = element(heading ? 'h3' : 'p', 'reader-paragraph');
                body.append(paragraph);
            } else {
                paragraph.append(verse ? document.createElement('br') : ' ');
            }
            const span = element('span', 'reader-line');
            span.dataset.line = line;
            span.id = 'L' + line;
            if (target && target.line === line) span.classList.add('reader-line--target');
            renderText(span, text, byLine.get(line) || []);
            paragraph.append(span);
            if (heading) paragraph = null;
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
        const lines = model.lines.slice(hit.line - 1, hit.endLine);
        lines[lines.length - 1] = lines.at(-1).slice(0, hit.end);
        lines[0] = lines[0].slice(hit.start);
        return lines.join(' ').replace(/\s+/g, ' ');
    }

    return {element, page, selection, quote, excerpt, renderText};
})();
