'use strict';

function createTrail({model, slug, local, preview, save, share, define, openPane, pageEnd, locationOf}) {
    const $ = id => document.getElementById(id);
    const {element, excerpt} = ReaderView;
    let query = '', also = '', limit, hits = [], matches = [], groups = [], pin = null;
    let current = -1, shown = 0, descending = false;
    const primary = (text, alt) => element('span', alt ? 'legend-alt' : 'legend-primary', text);
    const label = hit => model.chapterForLine(hit.line).title + ' · Line ' + hit.line;
    const other = $('second-query');

    function setExpanded(button, expanded) {
        button.setAttribute('aria-expanded', String(expanded));
        $(button.getAttribute('aria-controls')).hidden = !expanded;
    }

    function updateForm() {
        const term = $('search-box').value.trim();
        const edited = term !== query || $('also').value.trim() !== also;
        const canSubmit = !!term && edited;
        $('search-btn').hidden = !canSubmit;
        $('clear-search').hidden = !query || canSubmit;
        $('only-first').hidden = $('only-second').hidden = !also || edited;
        $('compare-term').hidden = !other.hidden;
        // A closed options row must never conceal a limit on the results.
        $('toggle-options').querySelector('span').textContent = limit && $('search-options').hidden
            ? $('spoiler-label').textContent : 'Options';
    }

    const starts = {
        great_gatsby: [['green light'], ['old sport']],
        alice: [['on the bank'], ['White Rabbit'], ['curious']],
        ulysses: [['metempsychosis', 'met him pike hoses'], ['yes'], ['parallax']],
        wuthering_heights: [['Heathcliff'], ['Catherine']],
        moby_dick: [['white whale'], ['great fish to swallow up Jonah']],
        bible: [['great fish to swallow up Jonah'], ['great whales']],
        pride_and_prejudice: [['pride', 'prejudice'], ['a single man']],
        dubliners: [['snow'], ['home']],
        dracula: [['blood'], ['Lucy', 'Mina']],
        frankenstein: [['monster', 'creature']]
    };
    if (starts[slug]) {
        $('suggestions').append(element('span', '', 'Try'));
        for (const [word, companion] of starts[slug]) {
            const button = element('button', '', [word, companion].filter(Boolean).join(' + '));
            button.onclick = () => run(word, companion);
            $('suggestions').append(button);
        }
    }
    if (!local && ['moby_dick', 'bible'].includes(slug)) {
        const panel = $('connections');
        panel.append(element('h3', '', 'Across the library'));
        const cases = [
            ['moby_dick', 81, 'Melville · Extracts'],
            ['bible', 74320, 'Jonah 1:17'],
            ['moby_dick', 1914, 'Melville · The Sermon']
        ];
        panel.append(element('p', '', 'Who prepared the great fish? Compare the wording in three passages.'));
        for (const [dest, line, title] of cases) {
            const link = element('a', '', title + ' ↗');
            link.href = '../' + LibraryState.link({slug:dest, line, query:'great fish to swallow up Jonah'});
            panel.append(link);
        }
        panel.hidden = false;
    }

    function indexOf(line, offset) {
        const first = hits.findIndex(h => h.line === line);
        if (first < 0 || offset == null) return first;
        const exact = hits.findIndex(h => h.line === line && (h.start === offset || h.partner?.start === offset));
        return exact;
    }

    function groupByChapter() {
        const table = new Map();
        const {chapters} = model;
        const last = limit ? chapters.indexOf(model.chapterForLine(limit)) + 1 : chapters.length;
        groups = chapters.slice(0, last).map(chapter => {
            const group = {chapter, first: -1, count:0, primary:false, alt:false};
            table.set(chapter, group);
            return group;
        });
        hits.forEach((hit, i) => {
            const group = table.get(model.chapterForLine(hit.line));
            if (group.first < 0) group.first = i;
            group.count++;
            group.primary ||= !hit.alt || !!hit.partner;
            group.alt ||= hit.alt || !!hit.partner;
        });
        // Keep chapter numbers in the strip aligned with the printed book.
        while (groups.length > 1 && !groups[0].count &&
               /^(Epigraph|Front matter|Opening|Contents|Preface)$/i.test(groups[0].chapter.title)) groups.shift();
        const active = groups.filter(g => g.count);
        const unit = slug === 'ulysses' ? 'Episodes' :
            groups.every(g => /^Chapter\b/i.test(g.chapter.title)) ? 'Chapters' : 'Sections';
        $('chapter-results').hidden = groups.length <= 1 || hits.length < 2;
        $('map-header').textContent = unit + ' with matches';
        $('map-count').textContent = active.length + ' of ' + groups.length;
        const rail = $('chapter-map');
        rail.replaceChildren();
        const select = $('chapter-hits');
        select.replaceChildren();
        select.hidden = groups.length <= 18 || !active.length;
        rail.hidden = !active.length || !select.hidden || groups.length <= 1;
        if (!select.hidden) {
            for (const g of active) select.add(new Option(g.chapter.title + ' (' + g.count + ')', g.first));
        } else if (!rail.hidden) {
            const columns = groups.length > 10 ? Math.ceil(groups.length / 2) : groups.length;
            rail.style.setProperty('--count', columns);
            rail.style.setProperty('--phone-count', Math.ceil(groups.length / Math.ceil(groups.length / 6)));
            groups.forEach((g, i) => {
                const b = element('button');
                b.title = g.chapter.title + ' · ' + g.count;
                b.setAttribute('aria-label', b.title);
                b.disabled = !g.count;
                const dots = element('span', 'pips');
                if (g.primary) dots.append(primary('', false));
                if (g.alt) dots.append(primary('', true));
                b.append(dots, String(i + 1));
                b.onclick = () => go(g.first);
                rail.append(b);
            });
        }
    }

    function drawPosition() {
        const hit = hits[current];
        $('current-panel').hidden = !hit;
        $('no-matches').hidden = !!hit;
        $('pin-panel').hidden = !pin || pin === hit;
        $('view-hit').hidden = $('note-hit').hidden = $('share-hit').hidden = !hit;
        $('pin').hidden = $('prev-hit').hidden = $('next-hit').hidden = hits.length < 2;
        $('position').textContent = hit ? 'Passage ' + (current + 1).toLocaleString() + ' of ' +
            hits.length.toLocaleString() : 'No matches';
        if (!hit) return;
        const group = groups.find(g => g.chapter === model.chapterForLine(hit.line));
        $('chapter-hits').value = group.first;
        Array.from($('chapter-map').children).forEach((b, i) =>
            b.setAttribute('aria-current', String(groups[i] === group)));
        if (pin) {
            $('pin-label').textContent = 'Pinned · ' + label(pin);
            $('pin-text').replaceChildren(excerpt(model, pin, 90, limit, true));
        }
        $('pin').textContent = hit === pin ? 'Unpin' : 'Pin';
        $('pin').title = hit === pin ? 'Unpin this passage' : pin ? 'Pin this passage instead' :
            'Keep this passage visible while you explore others';
        $('current-label').textContent = label(hit);
        $('current-text').replaceChildren(excerpt(model, hit, 105, limit, true));
        $('prev-hit').disabled = current === 0;
        $('next-hit').disabled = current === hits.length - 1;
        $('table-body').querySelector('[aria-current]')?.removeAttribute('aria-current');
        $('table-body').querySelector('[data-index="' + current + '"]')?.setAttribute('aria-current', 'true');
    }

    function drawRows(reset = false) {
        const table = $('table-body');
        if (reset) { table.replaceChildren(); shown = 0; }
        const stop = Math.min(hits.length, shown + 30);
        for (; shown < stop; shown++) {
            const i = descending ? hits.length - 1 - shown : shown;
            const hit = hits[i];
            const row = element('button', 'result-row');
            row.dataset.index = i;
            row.dataset.line = hit.line;
            if (current === i) row.setAttribute('aria-current', 'true');
            row.append(element('span', 'result-loc', label(hit)), excerpt(model, hit, 54, limit));
            table.append(row);
        }
        $('result-table').hidden = hits.length < 2;
        $('list-count').textContent = 'Showing ' + shown.toLocaleString() + ' of ' + hits.length.toLocaleString();
        $('more-results').hidden = shown >= hits.length;
    }

    function run(term, compare = '', options = {}) {
        query = term.trim().slice(0, 200);
        if (!HyperText.tokens(query).length) query = '';
        also = query && compare.trim().toLowerCase() !== query.toLowerCase() ? compare.trim().slice(0, 200) : '';
        if (!HyperText.tokens(also).length) also = '';
        $('search-box').value = query;
        $('also').value = also;
        other.hidden = !also;
        $('search-intro').hidden = !!query;
        $('trail').hidden = !query;
        $('connections').hidden = !!query || $('spoilers').checked || !$('connections').children.length;
        limit = $('spoilers').checked ? options.through || limit || pageEnd() : undefined;
        $('spoiler-label').textContent = limit ? 'Through page ' + model.pageForLine(limit) : 'Through this page';
        updateForm();
        $('chapter-results').open = $('result-table').open = false;
        setExpanded($('more-actions'), false);
        const list = query ? model.search(query, limit) : [];
        const extra = also ? model.search(also, limit) : [];
        extra.forEach(h => h.alt = true);
        matches = also ? list.concat(extra).sort((a,b) => a.line - b.line || a.start - b.start) : list;
        hits = [];
        for (const h of matches) {
            const prev = hits.at(-1);
            if (prev && prev.line === h.line && prev.alt !== h.alt && !prev.partner &&
                prev.endLine === h.line && prev.end <= h.start) prev.partner = h;
            else hits.push(h);
        }
        const requested = indexOf(options.line, options.offset);
        current = requested;
        if (current < 0 && hits.length) current = 0;
        pin = hits[indexOf(options.pin, options.pinOffset)] || null;
        if (pin && options.pinCheck && locationOf(pin).check !== options.pinCheck) pin = null;
        $('clear-search').title = also ? 'Remove first term' : 'Clear search';
        $('clear-search').setAttribute('aria-label', $('clear-search').title);
        $('show-both').hidden = !options.pair;
        if (also) {
            const pair = [query, also];
            for (const [filter, word, count] of [[$('only-first'), query, list.length], [$('only-second'), also, extra.length]]) {
                filter.textContent = count.toLocaleString();
                filter.title = 'Show only “' + word + '”';
                filter.setAttribute('aria-label', filter.title + ' · ' + filter.textContent);
                filter.onclick = () => run(word, '', {pair});
            }
        } else if (options.pair) {
            $('show-both').onclick = () => run(...options.pair);
        }
        if (!local) $('all-works').href = '../?q=' + encodeURIComponent(query);
        $('define').hidden = HyperText.tokens(query).length !== 1;
        groupByChapter();
        drawRows(true);
        drawPosition();
        if (query && hits.length) ReadingStats?.visit(hits[current]);
        if (!options.restore) {
            openPane();
            preview(hits[requested], false, options.keepPlace);
            if (hits.length && $('mobile-sheet').open) reveal();
        }
    }

    function go(index, close = false) {
        if (!hits[index]) return;
        current = index;
        drawPosition();
        ReadingStats?.visit(hits[current]);
        preview(hits[index], close);
        reveal();
    }

    function reveal(section = $('passage')) {
        const pane = $('search-results');
        if (!pane.clientHeight) return;
        const rect = section.getBoundingClientRect();
        const top = pane.querySelector('.pane-tabs').getBoundingClientRect().bottom + 10;
        const bottom = Math.min(innerHeight, pane.getBoundingClientRect().bottom) - 8;
        if (rect.top >= top && rect.bottom <= bottom) return;
        if (section !== $('passage')) {
            pane.scrollTop += Math.min(rect.top - top, rect.bottom - bottom);
            return;
        }
        // Scroll to a complete section, keeping both passages together when they fit.
        const pinned = $('pin-panel').getBoundingClientRect();
        const start = pinned.height && rect.bottom - pinned.top <= bottom - top ? pinned.top : rect.top;
        pane.scrollTop += start - top;
    }

    function state() {
        return {query, also, through:limit, pin:pin?.line, pinOffset:pin?.start, pinCheck:locationOf(pin).check};
    }

    $('table-body').onclick = e => {
        const row = e.target.closest('[data-index]');
        if (row) go(Number(row.dataset.index), true);
    };
    $('chapter-hits').onchange = e => go(Number(e.target.value));
    for (const section of [$('chapter-results'), $('result-table')]) {
        section.ontoggle = () => { if (section.open) reveal(section); };
    }
    $('more-results').onclick = () => drawRows();
    $('sort-line-results').onclick = () => {
        descending = !descending;
        $('sort-line-results').textContent = descending ? 'Line ↓' : 'Line ↑';
        drawRows(true);
    };
    $('search-form').onsubmit = e => {
        e.preventDefault();
        if (!other.hidden && !$('also').value.trim()) {
            $('also').focus();
            return;
        }
        if ($('mobile-sheet').open && document.activeElement.matches('input')) document.activeElement.blur();
        run($('search-box').value, $('also').value);
    };
    $('search-form').oninput = updateForm;
    $('toggle-options').onclick = () => {
        setExpanded($('toggle-options'), $('search-options').hidden);
        updateForm();
        $('search-results').scrollTop = 0;
    };
    $('more-actions').onclick = () => {
        setExpanded($('more-actions'), $('trail-tools').hidden);
        if (!$('trail-tools').hidden) reveal($('trail-tools'));
    };
    $('compare-term').onclick = () => {
        other.hidden = false;
        setExpanded($('toggle-options'), false);
        updateForm();
        $('show-both').hidden = true;
        ($('search-box').value.trim() ? $('also') : $('search-box')).focus();
    };
    $('remove-term').onclick = () => run($('search-box').value);
    $('clear-search').onclick = () => {
        run($('also').value);
        $('search-box').focus();
    };
    $('spoilers').onchange = () => run($('search-box').value, $('also').value);
    for (const id of ['current-text', 'pin-text']) {
        $(id).onclick = e => {
            const link = e.target.closest('[data-word]');
            if (!link) return;
            e.preventDefault();
            if (!window.getSelection().isCollapsed) return;
            if (e.altKey) define(link.dataset.word);
            else run(link.dataset.word);
        };
    }
    $('pin').onclick = () => {
        pin = pin === hits[current] ? null : hits[current];
        if (pin && hits.length > 1) go(current === hits.length - 1 ? current - 1 : current + 1);
        else go(current);
    };
    $('unpin').onclick = () => { pin = null; go(current); };
    $('view-hit').onclick = () => go(current, true);
    $('prev-hit').onclick = () => go(current - 1);
    $('next-hit').onclick = () => go(current + 1);
    $('share-hit').onclick = () => share(hits[current]);
    $('note-hit').onclick = () => save('note', hits[current]);
    $('save-search').onclick = () => save('search', hits[current], state());
    $('define').onclick = () => define(query);
    return {
        run, state, reveal, get matches() {return matches;},
        step: n => go(current + n),
        get selected() {return hits[current];},
        get query() {return query;}
    };
}
