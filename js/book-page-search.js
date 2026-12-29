'use strict';

(() => {
    const $ = id => document.getElementById(id);
    const book = JSON.parse($('book-meta').textContent);
    const local = document.body.dataset.local === 'true';
    const slug = book.uniquename;
    const {element} = ReaderView;
    const narrow = matchMedia('(max-width: 900px)');
    const sheet = $('mobile-sheet');
    const panel = $('search-results');
    const sidebar = $('side-slot');
    const settingsKey = 'hypertext-reader-settings';
    const settings = LibraryState.read(settingsKey, {});
    let toastTimer;

    function notice(message) {
        clearTimeout(toastTimer);
        $('notice').textContent = message;
        toastTimer = setTimeout(() => $('notice').textContent = '', 3200);
    }

    function preferences() {
        document.documentElement.dataset.readerTextSize = $('text-size').value;
        document.documentElement.dataset.spacing = $('spacing').value;
        LibraryState.write(settingsKey, {textSize:$('text-size').value, spacing:$('spacing').value});
    }
    $('text-size').value = settings.textSize || 'default';
    $('spacing').value = settings.spacing || 'normal';
    $('spacing').onchange = $('text-size').onchange = preferences;
    preferences();

    function focusMode(active) {
        document.body.classList.toggle('focus-mode', active);
        const word = $('page-text').querySelector('.result-word[tabindex="0"]') || $('page-text').querySelector('.result-word');
        if (word) word.tabIndex = active ? -1 : 0;
        $('focus-check').checked = active;
        $('focus').setAttribute('aria-pressed', String(active));
        $('focus').textContent = active ? 'Exit focus' : 'Focus';
    }
    $('focus').onclick = () => focusMode(!document.body.classList.contains('focus-mode'));
    $('focus-check').onchange = e => focusMode(e.target.checked);
    $('settings').onclick = $('reader-text-size-toggle').onclick = () => $('reader-settings').showModal();
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
    document.querySelectorAll('dialog').forEach(dialog => {
        dialog.addEventListener('click', e => {
            if (e.target !== dialog) return;
            const bounds = dialog.getBoundingClientRect();
            if (e.clientX < bounds.left || e.clientX > bounds.right ||
                e.clientY < bounds.top || e.clientY > bounds.bottom) dialog.close();
        });
    });

    function arrangePanel() {
        sheet.close();
        (narrow.matches ? sheet : sidebar).append(panel);
        if (narrow.matches) $('mobile-dock').prepend($('return-bar'));
        else document.querySelector('.brand').after($('return-bar'));
    }
    narrow.addEventListener('change', arrangePanel);
    arrangePanel();

    // The panel starts below the book title, then sticks just below the site header.
    function fitSidebar() {
        if (narrow.matches) return;
        sidebar.style.setProperty('--panel-top', sidebar.getBoundingClientRect().top + 'px');
    }
    new ResizeObserver(fitSidebar).observe(document.querySelector('.work-info'));
    window.addEventListener('scroll', fitSidebar, {passive:true});
    window.addEventListener('resize', fitSidebar);

    function openPane(notes = false, focus = false) {
        if (!narrow.matches) focusMode(false);
        $('explore').hidden = notes;
        $('notebook').hidden = !notes;
        $('explore-tab').setAttribute('aria-pressed', String(!notes));
        $('notes-tab').setAttribute('aria-pressed', String(notes));
        $('toggle-options').hidden = notes;
        if (narrow.matches && !sheet.open) sheet.showModal();
        panel.scrollTop = 0;
        if (focus) $('search-box').focus();
    }
    $('close-sheet').onclick = () => sheet.close();
    $('margins').onclick = $('notes-tab').onclick = () => openPane(true);
    $('explore-tab').onclick = () => openPane(false, !$('explore').hidden || !$('search-box').value);

    const dictionaries = new Map();
    async function define(text) {
        const word = HyperText.tokens(text)[0]?.key;
        if (!word) return;
        $('dictionary-word').textContent = word;
        const out = $('senses');
        out.textContent = 'Looking up this word…';
        $('definition').showModal();
        try {
            let senses;
            if (/^[a-z]/.test(word)) {
                const initial = word[0];
                if (!dictionaries.has(initial)) {
                    const response = await fetch('../dictionary/letters/' + initial + '.json');
                    if (!response.ok) throw new Error();
                    dictionaries.set(initial, await response.json());
                }
                if ($('dictionary-word').textContent !== word) return;
                const words = dictionaries.get(initial);
                const choices = [word, word.replace(/'s$/, ''), word.replace(/ies$/, 'y'), word.replace(/s$/, '')];
                const found = choices.find(q => Object.hasOwn(words, q));
                if (found) {
                    senses = words[found];
                    if (found !== word) $('dictionary-word').textContent = found;
                }
            }
            out.replaceChildren();
            if (!senses) out.textContent = 'No entry in this historical dictionary. Try the base form of the word.';
            else senses.forEach((sense, i) => out.append(element('p', '', (i + 1) + '. ' + sense)));
        } catch {
            out.textContent = 'The dictionary could not be loaded. Try again later.';
        }
    }

    function start(text) {
        const model = HyperText.create(text, book);
        if (!model.pages.length) throw new Error('This file has no readable text.');
        $('reader').hidden = false;
        $('import-panel').hidden = true;
        if (local) {
            $('work-title').textContent = book.title;
            document.querySelector('.new-file').hidden = false;
            $('work-author').textContent = 'Private · This tab only';
        }
        if (book.translator) $('edition').append(' · Translated by ' + book.translator);
        if (book.source) {
            const source = element('a', '', (book.sourceName || 'Source') + ' ↗');
            source.href = book.source;
            source.target = '_blank';
            source.rel = 'noreferrer';
            $('edition').append(' · ', source);
        }

        const total = model.pages.length;
        const clamp = n => Math.max(1, Math.min(total, Math.floor(n) || 1));
        const lastLine = n => model.pages[n - 1].at(-1);
        const firstLine = n => model.pages[n - 1][0];
        const chapterAt = n => model.chapterForLine(lastLine(n));
        const previous = !local && LibraryState.recent().find(x => x.slug === slug);
        const legacy = LibraryState.read('hypertext-reader-state:/' + slug + '/', {});
        const opening = !local && model.chapters[0].title === 'Front matter' ? model.chapters[1]?.page || 1 : 1;
        let home = previous ? model.pageForLine(previous.line) :
            !local && legacy.page ? model.legacyPage(legacy.page) : opening;
        let page = home;
        let target = null;
        let selected = null;
        let origin = null;
        let trail;
        const notebook = createNotebook({book, model, local, currentPage:() => page, refresh:render, notice,
            locationOf, navigate:entry => {
                sheet.close();
                openBookState(entry);
                if (entry.kind === 'search') {
                    openPane();
                    trail.reveal();
                }
                writeUrl();
            }});
        trail = createTrail({model, slug, local, preview, save:notebook.add, share, define, openPane, locationOf,
            pageEnd:() => lastLine(page)});

        function remember() {
            if (local) return;
            LibraryState.remember({slug, page:home, total, line:firstLine(home),
                revision:book.revision, chapter:chapterAt(home).title});
        }

        function locationOf(hit) {
            if (!hit) return {};
            const line = model.lines.slice(hit.line - 1, hit.endLine || hit.line).join('\n');
            // A local fingerprint detects changed source lines without copying
            // selected prose or annotations into the URL.
            let hash = 0;
            for (let i = 0; i < line.length; i++) hash = (hash * 31 + line.charCodeAt(i)) | 0;
            return {line:hit.line, offset:hit.start, endLine:hit.endLine, end:hit.end, check:(hash >>> 0).toString(36)};
        }

        function urlFor(hit = target, includeSearch = true) {
            const state = {slug, page:hit ? model.pageForLine(hit.line) : page, revision:book.revision,
                ...(includeSearch ? trail.state() : {}), ...locationOf(hit)};
            return new URL('../' + LibraryState.link(state), location.href);
        }
        function writeUrl(replace = false) {
            if (local) return;
            $('echo-nav')?.remove();
            const url = urlFor();
            const action = replace || url.href === location.href ? 'replaceState' : 'pushState';
            history[action]({home, page}, '', url);
        }
        async function share(hit = target, includeSearch = true) {
            if (local) return;
            const url = urlFor(hit, includeSearch).href;
            try {
                await navigator.clipboard.writeText(url);
                notice('Link copied');
                if (sheet.open) {
                    const btn = $('share-hit');
                    btn.textContent = 'Copied';
                    setTimeout(() => btn.textContent = 'Copy link', 1800);
                }
            } catch { window.prompt('Copy this link', url); }
        }
        $('copy-reader-link').onclick = () => share();

        function render() {
            $('selection-tools').hidden = true;
            selected = null;
            ReaderView.page(model, page, trail.matches, notebook.items(), target, book.verse, turn);
            for (const button of document.querySelectorAll('.last')) button.disabled = page === 1;
            for (const button of document.querySelectorAll('.next')) button.disabled = page === total;
            for (const number of document.querySelectorAll('.page_number')) {
                number.textContent = number.closest('#mobile-tools') ? page + ' / ' + total : 'Page ' + page + ' of ' + total;
            }
            $('reader-progress-bar').style.width = (page / total * 100) + '%';
            $('return-bar').hidden = !origin;
            $('return').textContent = '← Return to page ' + home;
            $('mobile-reader-search-toggle').textContent = trail.query ? 'Results' : 'Search';
            $('mobile-reader-search-toggle').setAttribute('aria-label', trail.query ? 'View search results' : 'Search this book');
            notebook.render();
        }

        function scrollToReading(hit, keepFocus = false) {
            const node = hit && ($('page-text').querySelector('.selected-passage') || $('L'+hit.line));
            const anchor = node || (document.body.classList.contains('focus-mode') ? $('chapter-title') : $('page-start'));
            if (!sheet.open && !keepFocus) {
                if (node) $('page-text').focus({preventScroll:true});
                else anchor.focus({preventScroll:true});
            }
            anchor.scrollIntoView({block:node ? 'center' : 'start'});
        }

        function updateScope() {
            if (!$('spoilers').checked) return;
            const state = trail.state();
            trail.run(state.query, state.also, {...state, ...locationOf(target), restore:true, through:lastLine(page)});
        }
        function turn(n) {
            if (origin) ReadingStats?.resume();
            page = home = clamp(n);
            origin = target = null;
            updateScope();
            remember();
            render();
            writeUrl();
            scrollToReading();
        }
        function preview(hit, close, keepPlace = false) {
            const previousPage = page;
            const fromPanel = panel.contains(document.activeElement);
            const through = trail.state().through;
            if (through && page > model.pageForLine(through)) page = model.pageForLine(through);
            if (hit) {
                target = hit;
                page = model.pageForLine(hit.line);
            } else {
                target = null;
            }
            if (page !== home && !origin) origin = {scroll:scrollY};
            else if (page === home) origin = null;
            render();
            writeUrl();
            if (close) sheet.close();
            if (page !== previousPage || (hit && !keepPlace)) scrollToReading(hit, fromPanel && !close);
        }
        $('return').onclick = () => {
            ReadingStats?.resume();
            const scroll = origin.scroll;
            page = home;
            origin = target = null;
            const state = trail.state();
            trail.run(state.query, state.also, {...state, restore:true,
                through:$('spoilers').checked ? lastLine(home) : undefined});
            render();
            writeUrl();
            if (scroll != null) window.scrollTo(0, scroll);
            else scrollToReading();
        };
        $('stay').onclick = () => {
            ReadingStats?.resume();
            home = page;
            origin = null;
            updateScope();
            remember();
            render();
            writeUrl(true);
        };

        function parseURL() {
            if (local) return {};
            const params = new URLSearchParams(location.search);
            const state = {query:params.get('query') || params.get('q') || '', also:params.get('also') || '',
                revision:params.get('v'), check:params.get('check'), pinCheck:params.get('pinCheck')};
            for (const key of ['page','p','line','offset','endLine','end','pin','pinOffset','through']) {
                const value = Number(params.get(key));
                if (params.has(key) && Number.isSafeInteger(value) && value >= 0) state[key] = value;
            }
            state.page ||= state.p;
            return state;
        }

        async function showEcho(state) {
            $('echo-nav')?.remove();
            if (local || !target) return;
            const href = location.href;
            const id = new URL(href).searchParams.get('echo');
            if (!id) return;
            try {
                const {readerNav, trails} = await import('./echoes.js');
                const nav = readerNav(await trails, id, slug, state);
                if (nav && location.href === href && !$('echo-nav')) {
                    $('page').prepend(nav);
                }
            } catch {
                // The passage itself remains usable offline.
                if (location.href === href) notice('Could not load the rest of this trail.');
            }
        }

        function openBookState(state) {
            const {line, query, revision, through} = state;
            const validLine = line > 0 && line <= model.lines.length;
            page = state.page ? (revision ? clamp(state.page) : model.legacyPage(state.page)) : home;
            const limit = through > 0 && through <= model.lines.length ? through : undefined;
            $('spoilers').checked = !!limit;
            trail.run(query || '', state.also || '', {...state, through:limit, restore:true});
            target = origin = null;
            const missingPin = state.pin && !trail.state().pin;
            const otherEdition = revision && revision !== book.revision;
            let changed = false;
            if (validLine && (!limit || line <= limit)) {
                const offset = Math.min(state.offset || 0, model.lines[line-1].length);
                const endLine = Math.max(line, Math.min(state.endLine || line, limit || model.lines.length));
                const end = Math.min(state.end ?? offset, model.lines[endLine-1].length);
                const direct = {line, start:offset, endLine, end};
                const found = trail.selected;
                const exact = found?.line === line && (state.offset == null || state.offset === found.start || state.offset === found.partner?.start);
                changed = (state.check && locationOf(direct).check !== state.check) || (query && !exact);
                if (!changed) target = exact ? found : direct;
                page = model.pageForLine(line);
            }
            if (changed || (line && !validLine)) notice('The linked passage could not be verified in this edition.');
            else if (missingPin) notice('The pinned passage could not be found in this edition.');
            else if (otherEdition) notice('The edition has changed. Check the passage at the shared line.');
            if (page !== home && (line || query)) origin = {scroll:null};
            else if (!line && !query) { home = page; remember(); }
            render();
            if (target) scrollToReading(target);
            else if (state.page) scrollToReading();
            showEcho(state);
            if (trail.state().pin && !narrow.matches) trail.reveal();
        }

        function showMenu() {
            const list = document.querySelector('.chapter-list');
            const term = $('find-chapter').value.toLowerCase();
            list.replaceChildren();
            for (const chapter of model.chapters) {
                if (!chapter.title.toLowerCase().includes(term)) continue;
                const item = element('li');
                const btn = element('button', 'chapter-dropdown', chapter.title);
                if (chapter === chapterAt(page)) btn.setAttribute('aria-current', 'true');
                btn.onclick = () => {
                    document.querySelector('.chapter-menu').open = false;
                    turn(chapter.page);
                };
                item.append(btn);
                list.append(item);
            }
            if (!list.children.length) list.append(element('li', '', 'No matching chapters'));
        }
        const menu = document.querySelector('.chapter-menu');
        $('find-chapter').hidden = model.chapters.length < 12;
        menu.ontoggle = () => {
            if (!menu.open) return;
            $('find-chapter').value = '';
            showMenu();
            const active = menu.querySelector('[aria-current]');
            if (active) document.querySelector('.chapter-list').scrollTop = active.offsetTop - 44;
        };
        $('find-chapter').oninput = showMenu;
        document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
        document.querySelectorAll('.next').forEach(b => b.onclick = () => turn(page + 1));
        document.querySelectorAll('.last').forEach(b => b.onclick = () => turn(page - 1));
        document.querySelectorAll('.page_number').forEach(b => b.onclick = () => {
            $('jump-total').textContent = 'Page 1 to ' + total;
            $('jump-number').max = total;
            $('jump-number').value = page;
            $('jump-dialog').showModal();
            $('jump-number').select();
        });
        $('jump-form').onsubmit = e => { e.preventDefault(); $('jump-dialog').close(); turn($('jump-number').value); };
        $('mobile-reader-search-toggle').onclick = () => {
            openPane(false, !trail.query);
            if (trail.state().pin) trail.reveal();
        };

        // Avoid intercepting a drag-selection as a word click.
        for (const id of ['page-text','work-title','work-author']) {
            const region = $(id);
            if (id !== 'page-text' && !local) {
                const text = region.textContent;
                region.replaceChildren();
                ReaderView.renderText(region, text, []);
            }
            region.addEventListener('click', e => {
                const link = e.target.closest('[data-word]');
                if (!link) return;
                e.preventDefault();
                if (!window.getSelection().isCollapsed) return;
                if (e.altKey) return define(link.dataset.word);
                const line = Number(link.closest('[data-line]')?.dataset.line);
                trail.run(link.dataset.word, '', {line, offset:Number(link.dataset.start), keepPlace:true});
            });
        }
        document.addEventListener('selectionchange', () => {
            if ($('note-dialog').open) return;
            selected = ReaderView.selection(model);
            $('selection-tools').hidden = !selected || !window.getSelection().toString().trim();
        });
        $('selection-tools').onpointerdown = e => e.preventDefault();
        function useSelection(action) {
            if (!selected) return;
            const saved = selected;
            window.getSelection().removeAllRanges();
            $('selection-tools').hidden = true;
            action(saved);
        }
        $('highlight').onclick = () => useSelection(hit => notebook.add('highlight', hit));
        $('selection-note').onclick = () => useSelection(hit => notebook.add('note', hit));
        $('selection-search').onclick = () => useSelection(hit => {
            const quote = ReaderView.quote(model, hit);
            for (let line = hit.line; line <= hit.endLine; line++) {
                const offset = line === hit.line ? hit.start : 0;
                const end = line === hit.endLine ? hit.end : undefined;
                const token = HyperText.tokens(model.lines[line - 1].slice(offset, end))[0];
                if (token) return trail.run(quote, '', {line, offset:offset + token.start, keepPlace:true});
            }
        });
        $('selection-share').onclick = () => useSelection(hit => share(hit, false));

        document.addEventListener('keydown', e => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || document.querySelector('dialog[open]')) return;
            if (e.key === 'Escape') {
                if (menu.open) { menu.open = false; $('chapter-title').focus(); }
                else if (document.body.classList.contains('focus-mode')) focusMode(false);
                else if (origin) $('return').click();
                return;
            }
            if (e.target.matches('input,textarea,select')) return;
            if (e.key === '/') { e.preventDefault(); openPane(false, true); return; }
            if (e.key === '[' || e.key === ']') { trail.step(e.key === '[' ? -1 : 1); return; }
            if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
            e.preventDefault();
            const move = e.key === 'ArrowLeft' ? -1 : 1;
            if (e.target.matches('#page-text .result-word')) {
                const words = Array.from($('page-text').querySelectorAll('.result-word'));
                const next = words[words.indexOf(e.target) + move];
                if (next) { e.target.tabIndex = -1; next.tabIndex = 0; next.focus(); }
            } else if (page + move >= 1 && page + move <= total) turn(page + move);
        });
        if (!local) {
            window.addEventListener('storage', render);
            window.addEventListener('popstate', event => {
                sheet.close();
                const state = parseURL();
                if (event.state?.home) {
                    home = clamp(event.state.home);
                    if (!state.page && !state.line) {
                        state.page = event.state.page;
                        state.revision = book.revision;
                    }
                    remember();
                }
                openBookState(state);
            });
        }
        openBookState(parseURL());
        // The initial URL can be clean, even when resuming halfway through a book.
        if (!local) history.replaceState({home, page}, '', location.href);
    }

    // Files are read with the browser File API. No uploads, persistent storage,
    // third-party scripts, share links or URL history on this route.
    async function readFile(file) {
        if (!file) return;
        const error = $('file-error');
        error.textContent = '';
        try {
            const input = await file.text();
            if (!input.trim() || input.includes('\0')) throw new Error('Choose a nonempty plain text file.');
            book.title = file.name.replace(/\.(txt|md)$/i, '');
            book.verse = $('file-verse').checked;
            const lines = [];
            const headers = [];
            for (const line of input.split(/\r\n?|\n/)) {
                const match = line.trim().match(/^(?:#{1,6}\s+(.+)|((?:chapter|book|part|volume)\s+(?:\d+|[ivxlcdm]+|one|two|three)\b.{0,85})|--------\s*(.+?)\s*--------)$/i);
                if (match) {
                    headers.push({line:lines.length + 1, title:match[1] || match[2] || match[3]});
                    lines.push(line);
                } else if (book.verse || line.length <= 80) lines.push(line);
                else {
                    let segment = '';
                    for (const word of line.split(/\s+/)) {
                        if (segment && segment.length + word.length >= 73) { lines.push(segment); segment = ''; }
                        segment += (segment ? ' ' : '') + word;
                    }
                    lines.push(segment);
                }
            }
            if (headers.length) book.chapters = headers;
            start(lines.join('\n'));
        } catch (e) {
            error.textContent = e.message || 'Could not read this file.';
        }
    }
    if (local) {
        const drop = $('import-panel');
        drop.hidden = false;
        $('file-picker').onchange = e => readFile(e.target.files[0]);
        document.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dragging'); });
        document.addEventListener('dragleave', () => drop.classList.remove('dragging'));
        document.addEventListener('drop', e => {
            e.preventDefault();
            drop.classList.remove('dragging');
            if (!drop.hidden) readFile(e.dataTransfer.files[0]);
        });
    } else if (typeof raw_text === 'string') start(raw_text);
    else $('reader').before(element('p', '', 'This book could not be loaded. Refresh the page to retry.'));
})();
