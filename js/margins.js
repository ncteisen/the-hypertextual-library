'use strict';

function createNotebook({book, model, local, currentPage, refresh, navigate, notice, locationOf}) {
    const $ = id => document.getElementById(id);
    const {element} = ReaderView;
    const slug = book.uniquename;
    const kinds = {search:'Saved trail', note:'Note', bookmark:'Bookmark', highlight:'Highlight'};
    const dialog = $('note-dialog');
    const temporary = new Map();
    const items = () => local ? [...temporary.values()].reverse() : LibraryState.list().filter(x => x.slug === slug);
    let draft;

    if (local) $('notebook-help').textContent = 'Notes and highlights for this private text disappear when you close or reload this tab.';
    function onPage(entry) {
        return entry.kind === 'bookmark' && model.pageForLine(entry.line) === currentPage();
    }

    function render() {
        const entries = items();
        $('bookmark').setAttribute('aria-pressed', String(entries.some(onPage)));
        $('bookmark').title = entries.some(onPage) ? 'Edit bookmark' : 'Bookmark this page';
        const list = $('saved-items');
        list.replaceChildren();
        $('note-count').textContent = entries.length ? ' ' + entries.length : '';
        $('notebook-help').hidden = !local && !!entries.length;
        for (const entry of entries) {
            const row = element('article', 'note-row');
            const label = [kinds[entry.kind], entry.collection, 'Page ' + model.pageForLine(entry.line)].filter(Boolean).join(' · ');
            const link = element('button', 'note-link');
            link.append(element('small', '', label));
            if (entry.kind === 'search') link.append(element('strong', '', [entry.query, entry.also].filter(Boolean).join(' + ')));
            if (entry.quote) link.append(element('blockquote', '', entry.quote));
            if (entry.note) link.append(element('span', '', entry.note));
            link.onclick = () => navigate(entry);
            const edit = element('button', 'note-edit', 'Edit');
            edit.onclick = () => editItem(entry);
            row.append(link, edit);
            list.append(row);
        }
    }

    function editItem(entry) {
        draft = entry;
        $('note-title').textContent = (entry.id ? 'Edit ' : 'Save ') + kinds[entry.kind].replace('Saved ', '').toLowerCase();
        $('note-quote').textContent = entry.kind === 'search' ?
            [entry.query,entry.also].filter(Boolean).join(' + ') : entry.quote || 'Page ' + currentPage();
        $('note-content').value = entry.note || '';
        $('collection-name').value = entry.collection || '';
        $('note-error').textContent = '';
        const groups = new Set((local ? items() : LibraryState.list()).map(x => x.collection).filter(Boolean));
        $('collection-list').replaceChildren(...Array.from(groups, name => new Option(name, name)));
        $('delete-note').hidden = !entry.id;
        $('delete-note').textContent = 'Delete';
        dialog.showModal();
        $('note-content').focus();
    }

    function add(kind, hit, state = {}) {
        const page = currentPage();
        const start = model.pages[page - 1].find(n => {
            const ch = model.chapterForLine(n);
            return (!ch.skip || n !== ch.line) && model.lines[n-1].trim();
        }) || model.pages[page-1][0];
        let quote = hit ? ReaderView.quote(model, hit) : model.plainText(model.lines[start - 1].trim());
        if (quote.length > 500) quote = quote.slice(0, 500) + '…';
        editItem({slug, kind, revision:book.revision, page:hit ? model.pageForLine(hit.line) : page,
            line:start, quote:kind === 'search' && !hit ? '' : quote, ...locationOf(hit), ...state});
    }

    function changed(message) {
        dialog.close();
        refresh();
        notice(message);
    }

    $('note-form').onsubmit = event => {
        event.preventDefault();
        const entry = {...draft, note:$('note-content').value.trim(), collection:$('collection-name').value.trim()};
        if (entry.kind === 'note' && !entry.note && entry.endLine) entry.kind = 'highlight';
        if (entry.kind === 'note' && !entry.note) {
            $('note-error').textContent = 'Write a note to save it.';
            return;
        }
        if (local) {
            entry.id ||= String(Date.now());
            temporary.set(entry.id, entry);
        } else if (!LibraryState.save(entry)) {
            $('note-error').textContent = 'Unable to save in this browser. Check your storage settings.';
            return;
        }
        changed(local ? 'Saved in this tab' : 'Saved to your collection');
    };
    $('delete-note').onclick = event => {
        if (event.currentTarget.textContent === 'Delete') {
            event.currentTarget.textContent = 'Confirm deletion';
            return;
        }
        if (!(local ? temporary.delete(draft.id) : LibraryState.remove(draft.id))) {
            $('note-error').textContent = 'Unable to remove this item.';
            return;
        }
        changed('Removed');
    };
    $('add-note').onclick = () => add('note');
    $('bookmark').onclick = () => {
        const existing = items().find(onPage);
        if (existing) editItem(existing);
        else add('bookmark');
    };
    return {items, render, add};
}
