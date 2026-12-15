'use strict';

(() => {
    const byId = id => document.getElementById(id);
    if (!byId('book-list')) return;
    const books = new Map(book_list.map(book => [book.uniquename, book]));
    const element = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    };

    function passageLink(slug, state) {
        return LibraryState.link({slug, revision: books.get(slug).revision, ...state});
    }

    const trails = [
        {
            slug: 'great_gatsby', query: 'green light', line: 709, offset: 38,
            words: ['“Involuntarily I glanced seaward — and distinguished nothing except a single ', 'green light', ', minute and far away…”'],
            action: 'Follow 5 passages'
        },
        {
            slug: 'ulysses', query: 'metempsychosis', also: 'met him pike hoses',
            line: 7268, offset: 20, pin: 2894, pinOffset: 3,
            words: ['“', 'Met him pike hoses', ' she called it till I told her about the transmigration. O rocks!”'],
            action: 'Trace two expressions'
        },
        {
            slug: 'alice', query: 'on the bank', line: 3, offset: 63,
            words: ['“Alice was beginning to get very tired of sitting by her sister ', 'on the bank', ', and of having nothing to do…”'],
            action: 'Follow 3 passages'
        },
        {
            slug: 'moby_dick', query: 'great fish to swallow up Jonah', compare: 'moby_dick,bible',
            words: ['“Now the Lord had prepared a ', 'great fish to swallow up Jonah', '.”'],
            action: 'Compare with Jonah 1:17'
        },
        {
            slug: 'northanger_abbey', query: 'black veil', compare: 'northanger_abbey,mysteries_of_udolpho',
            positions: '2,3',
            words: ['“Oh! the dreadful ', 'black veil', '! my dear Isabella, I am sure there must be Laurentina’s skeleton behind it.”'],
            action: 'Compare with Udolpho'
        }
    ].filter(t => books.has(t.slug) && (!t.compare || t.compare.split(',').every(slug => books.has(slug))));
    let featured = 0;

    function showTrail(index) {
        if (!trails.length) {
            document.querySelector('.shelf-trail').hidden = true;
            return;
        }
        featured = (index + trails.length) % trails.length;
        const trail = trails[featured];
        const book = books.get(trail.slug);
        const [before, phrase, after] = trail.words;
        byId('trail-link').href = trail.compare
            ? '?' + new URLSearchParams({q: trail.query, compare: trail.compare,
                ...(trail.positions ? {positions: trail.positions} : {})})
            : passageLink(trail.slug, trail);
        byId('trail-quote').replaceChildren(before, element('mark', phrase.length < 20 ? 'short-phrase' : '', phrase), after);
        byId('trail-cover').src = trail.slug + '/cover.jpg';
        byId('trail-book').textContent = book.title;
        byId('trail-author').textContent = book.author;
        byId('trail-cta').textContent = trail.action;
        byId('trail-number').textContent = (featured + 1) + ' / ' + trails.length;
    }

    byId('trail-next').addEventListener('click', () => showTrail(featured + 1));
    byId('trail-prev').addEventListener('click', () => showTrail(featured - 1));
    showTrail(0);

    function cover(slug) {
        const img = element('img');
        img.src = slug + '/cover.jpg';
        img.alt = '';
        img.loading = 'lazy';
        return img;
    }

    function recent() {
        const list = LibraryState.recent().filter(item => books.has(item.slug)).slice(0, 3);
        byId('recent').hidden = !list.length;
        byId('more-recent').hidden = list.length < 2;
        byId('recent-list').replaceChildren(...list.map(item => {
            const link = element('a', 'recent-book');
            // A clean book URL resumes the reading position without a search preview.
            link.href = item.slug + '/';
            const info = element('span');
            const page = item.total ? 'Page ' + item.page + ' of ' + item.total : 'Page ' + item.page;
            info.append(element('strong', '', books.get(item.slug).title),
                element('span', '', [item.chapter, page].filter(Boolean).join(' · ')));
            link.append(cover(item.slug), info);
            return link;
        }));
    }

    byId('more-recent').onclick = event => {
        const expanded = event.currentTarget.getAttribute('aria-expanded') !== 'true';
        event.currentTarget.setAttribute('aria-expanded', String(expanded));
        event.currentTarget.textContent = expanded ? 'Show less' : 'Show more';
    };

    const collection = byId('collection');
    const group = byId('saved-group');
    const kind = byId('saved-kind');
    const kinds = {note: 'Note', highlight: 'Highlight', bookmark: 'Bookmark', search: 'Search'};

    function savedRow(item) {
        const row = element('article', 'saved-row');
        const link = element('a');
        link.href = LibraryState.link(item);
        const info = [kinds[item.kind], item.collection, books.get(item.slug).title];
        if (item.line) info.push('Line ' + item.line);
        link.append(element('span', 'saved-info', info.filter(Boolean).join(' · ')));
        if (item.query && item.kind === 'search') {
            link.append(element('strong', '', [item.query, item.also].filter(Boolean).join(' + ')));
        }
        if (item.quote) link.append(element('blockquote', '', item.quote));
        if (item.note) link.append(element('p', '', item.note));

        const remove = element('button', 'text-action', 'Remove');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove ' + kinds[item.kind].toLowerCase() + ' from ' + books.get(item.slug).title);
        remove.addEventListener('click', () => {
            const confirm = element('button', 'text-action', 'Confirm removal');
            const cancel = element('button', 'text-action', 'Cancel');
            const choice = element('div', 'saved-choice');
            choice.append(confirm, cancel);
            remove.replaceWith(choice);
            cancel.focus();
            cancel.addEventListener('click', () => {
                choice.replaceWith(remove);
                remove.focus();
            });
            confirm.addEventListener('click', () => {
                if (!LibraryState.remove(item.id)) {
                    byId('saved-status').textContent = 'Could not remove this item. Check your storage settings.';
                    return;
                }
                const index = Array.from(row.parentElement.children).indexOf(row);
                renderSaved();
                const rows = byId('saved-list').children;
                ((rows[index] || rows[index - 1])?.querySelector('a') || kind).focus();
            });
        });
        row.append(link, remove);
        return row;
    }

    function renderSaved() {
        const items = LibraryState.list().filter(item => books.has(item.slug) && Object.hasOwn(kinds, item.kind));
        const names = [...new Set(items.map(item => item.collection).filter(Boolean))].sort();
        const previous = group.value;
        group.replaceChildren(new Option('All collections', ''), ...names.map(name => new Option(name, name)));
        if (names.includes(previous)) group.value = previous;
        const visible = items.filter(item => (!group.value || item.collection === group.value)
            && (!kind.value || item.kind === kind.value));
        byId('saved-list').replaceChildren(...visible.map(savedRow));
        byId('saved-status').textContent = !items.length
            ? 'Save a passage, bookmark a page or save a search while reading to start your collection.'
            : !visible.length ? 'No saved items match these filters.'
                : visible.length + (visible.length === 1 ? ' item' : ' items');
    }

    group.addEventListener('change', renderSaved);
    kind.addEventListener('change', renderSaved);
    document.querySelectorAll('[data-dialog-open]').forEach(button => {
        button.addEventListener('click', () => {
            const dialog = byId(button.dataset.dialogOpen);
            if (dialog === collection) renderSaved();
            dialog.showModal();
        });
    });
    document.querySelectorAll('dialog').forEach(dialog => {
        dialog.addEventListener('click', event => {
            if (event.target === dialog || event.target.closest('[data-dialog-close]')) dialog.close();
        });
    });
    function refreshPersonal() {
        recent();
        if (collection.open) renderSaved();
    }
    window.addEventListener('pageshow', refreshPersonal);
    window.addEventListener('storage', refreshPersonal);
    recent();

    const field = byId('search-box');
    const heading = byId('book-count');
    const shelf = byId('book-list');
    const cards = Array.from(shelf.children);
    const viewButton = byId('shelf-view');
    function setShelfView(list) {
        shelf.dataset.view = list ? 'list' : 'covers';
        viewButton.firstElementChild.hidden = list;
        viewButton.lastElementChild.hidden = !list;
    }
    setShelfView(LibraryState.read('hypertext-shelf-view') === 'list');
    viewButton.onclick = () => {
        setShelfView(shelf.dataset.view !== 'list');
        LibraryState.write('hypertext-shelf-view', shelf.dataset.view);
    };
    for (const card of cards) {
        const image = card.querySelector('img');
        const fallback = () => card.classList.add('missing-cover');
        image.onerror = fallback;
        if (image.complete && !image.naturalWidth) fallback();
    }
    const textResults = byId('text-results');
    const comparison = byId('comparison');
    const normalize = str => str.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        .replace(/[’‘']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const labels = cards.map(card => {
        const {bookTitle, author, uniquename} = card.dataset;
        return normalize([bookTitle, author, books.get(uniquename)?.translator].join(' '));
    });

    function filterBooks() {
        const parts = normalize(field.value).split(' ');
        let count = 0;
        cards.forEach((card, i) => {
            card.hidden = !parts.every(term => labels[i].includes(term));
            if (!card.hidden) count++;
        });
        heading.textContent = !field.value ? cards.length + ' books on the shelves'
            : count ? count + ' of ' + cards.length + ' books'
                : 'No titles or authors found. Try Full text to search inside the books.';
        byId('clear-shelf').hidden = !field.value;
        viewButton.hidden = !count;
    }

    let fullText = false;
    let worker;
    let searchId = 0;
    let phrase = '';
    let totalHits = 0;
    let pin = null;
    let requestedPair = [];
    let requestedPositions = [];
    let requestedAnchors = [];
    let comparisonId = 0;
    const results = new Map();
    const comparePanels = new Map();

    function setPin(slug) {
        pin = slug;
        for (const [id, {button}] of results) {
            button.textContent = id === pin ? 'Unpin' : pin ? 'Compare' : 'Pin to compare';
        }
        byId('compare-tray').hidden = !pin;
        document.body.classList.toggle('has-pin', !!pin);
        byId('compare-hint').textContent = pin ? 'Pinned “' + books.get(pin).title + '”. Choose a second book.' : '';
    }

    function excerpt(slug, hit) {
        const {line, offset, snippet} = hit;
        const passage = element('a', 'shelf-excerpt');
        passage.href = passageLink(slug, {query: phrase, line, offset});
        const quote = element('blockquote');
        quote.append(snippet.text.slice(0, snippet.start),
            element('mark', '', snippet.text.slice(snippet.start, snippet.end)),
            snippet.text.slice(snippet.end));
        passage.append(quote, element('span', 'shelf-reference', hit.chapter + ' · Line ' + line + ' →'));
        return passage;
    }

    function bookHeading(slug, hit) {
        const book = books.get(slug);
        const head = element('a', 'result-book');
        head.href = passageLink(slug, {query: phrase, line: hit.line, offset: hit.offset});
        const info = element('div');
        const count = hit.count.toLocaleString() + (hit.count === 1 ? ' match' : ' matches');
        info.append(element('h3', '', book.title), element('span', '', book.author + ' · ' + count));
        head.append(cover(slug), info);
        return head;
    }

    function checkCopyButton() {
        byId('compare-copy').disabled = byId('comparison-body')
            .querySelectorAll('.compare-book[data-line]:not([aria-busy])').length !== 2;
    }

    function comparisonPanel(slug, restore) {
        const result = results.get(slug);
        const {hit, shared} = result;
        const card = element('article', 'compare-book');
        const head = bookHeading(slug, hit);
        const passage = element('div');
        passage.setAttribute('aria-live', 'polite');
        const controls = element('div', 'compare-controls');
        const previous = element('button', 'icon-button', '‹');
        const next = element('button', 'icon-button', '›');
        const counter = element('span');
        controls.append(previous, counter, next);
        let position;
        const navigate = step => {
            next.disabled = previous.disabled = true;
            card.setAttribute('aria-busy', 'true');
            checkCopyButton();
            worker.postMessage({type: 'passage', id: searchId, comparisonId, slug, position: position + step});
        };
        previous.setAttribute('aria-label', 'Previous match in ' + books.get(slug).title);
        next.setAttribute('aria-label', 'Next match in ' + books.get(slug).title);
        previous.addEventListener('click', () => navigate(-1));
        next.addEventListener('click', () => navigate(1));

        const update = entry => {
            card.removeAttribute('aria-busy');
            if (entry) {
                result.selected = entry;
                // Keep the shelf and subsequent comparisons on this same passage.
                const article = result.button.closest('.shelf-result');
                const source = excerpt(slug, entry);
                article.querySelector('.shelf-excerpt').replaceWith(source);
                article.querySelector('.result-book').href = source.href;
                article.querySelector('.result-actions a').href = source.href;
                position = entry.position;
                const link = excerpt(slug, entry);
                head.href = link.href;
                card.dataset.position = position;
                card.dataset.line = entry.line;
                card.dataset.offset = entry.offset;
                passage.replaceChildren(link);
                controls.hidden = hit.count < 2;
                counter.textContent = (position + 1) + ' of ' + hit.count;
            } else {
                counter.textContent = 'Cannot load this passage';
            }
            previous.disabled = position === 0;
            next.disabled = position === hit.count - 1;
            checkCopyButton();
        };
        card.append(head);
        if (restore && !shared?.hit) {
            head.removeAttribute('href');
            controls.hidden = true;
            const reset = element('button', 'text-action', 'Show first match');
            reset.addEventListener('click', () => update(hit));
            passage.append(element('p', 'compare-warning', 'The shared passage could not be found in this edition.'), reset);
        } else {
            if (restore && shared.changed) {
                card.append(element('p', 'compare-warning', 'The edition has changed. Check the passage at the shared line.'));
            }
            update(restore ? shared.hit : result.selected || hit);
        }
        comparePanels.set(slug, update);
        card.append(passage, controls);
        return card;
    }

    function compare(slug, restore = false) {
        comparisonId++;
        comparePanels.clear();
        byId('comparison-body').replaceChildren(comparisonPanel(pin, restore), comparisonPanel(slug, restore));
        checkCopyButton();
        comparison.showModal();
    }

    comparison.addEventListener('close', () => {
        comparePanels.clear();
        byId('comparison-body').replaceChildren();
        requestedPair = [];
        requestedPositions = [];
        requestedAnchors = [];
        updateURL();
    });
    byId('compare-copy').addEventListener('click', async event => {
        const button = event.currentTarget;
        const url = new URL(location.pathname, location.origin);
        url.searchParams.set('q', phrase);
        const slugs = [...comparePanels.keys()];
        const entries = Array.from(byId('comparison-body').children, card => card.dataset);
        url.searchParams.set('compare', slugs.join(','));
        url.searchParams.set('positions', entries.map(entry => entry.position).join(','));
        url.searchParams.set('at', entries.map(({line, offset}, i) =>
            [line, offset, books.get(slugs[i]).revision].join(':')).join(','));
        try {
            await navigator.clipboard.writeText(url.href);
            button.textContent = 'Copied';
            window.setTimeout(() => { button.textContent = 'Copy link'; }, 1600);
        } catch {
            window.prompt('Copy this link', url.href);
        }
    });
    byId('compare-cancel').addEventListener('click', () => setPin(null));
    byId('compare-reset').addEventListener('click', () => {
        setPin(null);
        comparison.close();
    });

    function addResult(slug, hit, shared) {
        const article = element('article', 'shelf-result');
        const button = element('button', 'text-action', pin ? 'Compare' : 'Pin to compare');
        button.type = 'button';
        button.addEventListener('click', () => {
            if (pin && pin !== slug) compare(slug);
            else setPin(pin ? null : slug);
        });
        results.set(slug, {button, hit, shared});
        totalHits += hit.count;
        const open = element('a', 'text-action', hit.count > 1 ? 'See all matches →' : 'Open book →');
        open.href = passageLink(slug, {query: phrase, line: hit.line, offset: hit.offset});
        const actions = element('div', 'result-actions');
        actions.append(button, open);
        article.append(bookHeading(slug, hit), excerpt(slug, hit), actions);
        textResults.append(article);
        if (results.size === 1 && byId('shelves').getBoundingClientRect().top > innerHeight / 3) {
            byId('shelves').scrollIntoView();
        }
    }

    function updateURL() {
        const url = new URL(location.href);
        if (phrase) url.searchParams.set('q', phrase);
        else url.searchParams.delete('q');
        if (requestedPair.length) url.searchParams.set('compare', requestedPair.join(','));
        else url.searchParams.delete('compare');
        if (requestedPositions.length) url.searchParams.set('positions', requestedPositions.join(','));
        else url.searchParams.delete('positions');
        if (requestedAnchors.length) url.searchParams.set('at', requestedAnchors.join(','));
        else url.searchParams.delete('at');
        if (url.href !== location.href) history.replaceState(null, '', url);
    }

    function clearResults() {
        searchId++;
        if (phrase) worker?.postMessage({type: 'stop'});
        phrase = '';
        totalHits = 0;
        requestedPair = [];
        requestedPositions = [];
        requestedAnchors = [];
        results.clear();
        comparePanels.clear();
        setPin(null);
        textResults.replaceChildren();
        textResults.hidden = true;
        byId('search-stop').hidden = true;
        byId('shelf-error').hidden = true;
        byId('text-suggestions').hidden = !fullText || Boolean(field.value);
        byId('clear-shelf').hidden = !field.value;
        heading.textContent = 'Search for a word or phrase inside all ' + books.size + ' books.';
        updateURL();
    }

    function changeScope(text) {
        fullText = text;
        byId('scope-book').setAttribute('aria-pressed', String(!text));
        byId('scope-text').setAttribute('aria-pressed', String(text));
        shelf.hidden = viewButton.hidden = text;
        byId('shelf-submit').hidden = !text;
        field.placeholder = text ? 'Search for a word or phrase' : 'Search by title or author';
        byId('search-label').textContent = field.placeholder;
        clearResults();
        if (!text) filterBooks();
    }

    function showError(message) {
        const error = byId('shelf-error');
        error.textContent = message;
        error.hidden = false;
    }

    function onWorkerError() {
        comparison.close();
        worker?.terminate();
        worker = null;
        clearResults();
        showError('Full-text search is unavailable. Try again or search inside an individual book.');
    }

    function onWorkerMessage({data}) {
        if (data.id !== searchId) return;
        if (data.type === 'passage') {
            if (data.comparisonId === comparisonId) comparePanels.get(data.slug)?.(data.result);
        } else if (data.type === 'progress') {
            if (data.result) addResult(data.slug, data.result, data.shared);
            heading.textContent = 'Searching ' + data.completed + ' of ' + data.total + (data.total === 1 ? ' book…' : ' books…');
        } else if (data.type === 'done') {
            byId('search-stop').hidden = true;
            byId('clear-shelf').hidden = false;
            const matches = totalHits.toLocaleString() + (totalHits === 1 ? ' match' : ' matches');
            heading.textContent = totalHits
                ? matches + ' in ' + results.size + (results.size === 1 ? ' book' : ' books')
                : 'No matches found. Try a shorter phrase.';
            if (data.failed.length) showError('Could not check ' + data.failed.map(slug => books.get(slug).title).join(', ') + '.');
            if (results.size < 2) {
                setPin(null);
                for (const entry of results.values()) entry.button.hidden = true;
            }
            if (requestedPair.length === 2 && requestedPair[0] !== requestedPair[1] && requestedPair.every(id => results.has(id))) {
                setPin(requestedPair[0]);
                compare(requestedPair[1], true);
            } else if (requestedPair.length && !data.failed.length) {
                showError('The shared comparison could not be found in these editions.');
            }
        } else if (data.type === 'error') onWorkerError();
    }

    function submitSearch(pair = [], positions = [], anchors = []) {
        clearResults();
        const query = field.value.trim();
        if (!HyperText.tokens(query).length) {
            heading.textContent = 'Enter a word or phrase to search.';
            return;
        }
        phrase = query;
        requestedPair = pair;
        requestedPositions = positions;
        requestedAnchors = anchors;
        updateURL();
        byId('clear-shelf').hidden = true;
        byId('search-stop').hidden = false;
        textResults.hidden = false;
        heading.textContent = 'Finding books…';
        try {
            if (!worker) {
                worker = new Worker('js/library-worker.js');
                worker.onmessage = onWorkerMessage;
                worker.onerror = onWorkerError;
            }
            worker.postMessage({id: searchId, type: 'search', query, books: book_list, pair, positions, anchors});
        } catch {
            onWorkerError();
        }
    }

    byId('jump-search').onclick = () => {
        byId('shelves').scrollIntoView();
        field.focus({preventScroll:true});
    };
    byId('scope-book').addEventListener('click', () => {
        if (fullText) changeScope(false);
        field.focus();
    });
    byId('scope-text').addEventListener('click', () => {
        if (!fullText) changeScope(true);
        field.focus();
    });
    field.addEventListener('input', () => fullText ? clearResults() : filterBooks());
    byId('shelf-form').addEventListener('submit', event => {
        event.preventDefault();
        field.blur();
        if (fullText) submitSearch();
        else filterBooks();
    });
    byId('search-stop').addEventListener('click', () => {
        clearResults();
        field.focus();
    });
    byId('clear-shelf').addEventListener('click', () => {
        field.value = '';
        if (fullText) clearResults();
        else filterBooks();
        field.focus();
    });
    byId('text-suggestions').querySelectorAll('button').forEach(button => {
        button.addEventListener('click', () => {
            field.value = button.textContent;
            submitSearch();
        });
    });

    const params = new URLSearchParams(location.search);
    if (params.get('q')) {
        field.value = params.get('q').slice(0, field.maxLength);
        changeScope(true);
        const pair = params.has('compare') ? params.get('compare').split(',') : [];
        const positions = params.has('positions') ? params.get('positions').split(',').map(Number) : [];
        const anchors = params.has('at') ? params.get('at').split(',') : [];
        submitSearch(pair, positions, anchors);
        byId('shelves').scrollIntoView();
    } else filterBooks();

    if (location.hash === '#collection' || params.has('collection')) {
        byId('open-collection').click();
        const url = new URL(location.href);
        url.searchParams.delete('collection');
        url.hash = '';
        history.replaceState(null, '', url);
    }
})();
