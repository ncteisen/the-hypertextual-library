// Shared only by the trail catalogue and readers opened from it.
const url = new URL('../echoes/trails.json', import.meta.url);
export const trails = fetch(url).then(response => {
    if (!response.ok) throw Error('Missing trail catalogue');
    return response.json();
});

function link(trail, passage) {
    return '../' + LibraryState.link(passage) + '&echo=' + trail.id;
}

function node(tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
}

export function readerNav(all, id, slug, state) {
    const trail = all.find(t => t.id === id);
    const index = trail?.passages.findIndex(p => p.slug === slug &&
        ['line', 'offset', 'endLine', 'end', 'revision'].every(k => p[k] === state[k]));
    if (index == null || index < 0) return null;
    const nav = node('nav');
    nav.id = 'echo-nav';
    nav.setAttribute('aria-label', 'Literary trail');
    const back = node('a', '← ' + trail.title);
    back.href = '../echoes/#' + id;
    const next = trail.passages[index + 1];
    const forward = node('a', next ? 'Next passage →' : 'Finish trail →');
    forward.href = next ? link(trail, next) : back.href;
    nav.append(back, node('span', (index + 1) + ' / ' + trail.passages.length), forward);
    return nav;
}

const $ = id => document.getElementById(id);
const evidence = {
    Allusion: 'One text names, quotes or retells the other.',
    Echo: 'Shared language or a common reference. Influence is uncertain.',
    Motif: 'A suggested reading of two or more scenes.'
};

function excerpt(text, phrase) {
    const quote = node('blockquote');
    const i = phrase ? text.toLowerCase().indexOf(phrase.toLowerCase()) : -1;
    if (i < 0) quote.textContent = text;
    else quote.append(text.slice(0, i), node('mark', text.slice(i, i + phrase.length)), text.slice(i + phrase.length));
    return quote;
}

function catalogue(all) {
    const books = new Map(book_list.map(book => [book.uniquename, book]));
    const dialog = $('catalogue');
    const hash = t => '#' + t.id;
    const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{M}|['’_]/gu, '');
    const titles = trail => [...new Set(trail.passages.map(p => books.get(p.slug).title))].join(' · ');
    const keywords = all.map(t => fold([t.title, t.why, t.basis, titles(t),
        ...t.passages.flatMap(p => [books.get(p.slug).author, p.quote])].join(' ')));
    let current;

    function filter() {
        const query = fold($('filter').value.trim());
        const kind = $('type').value;
        const rows = [];
        all.forEach((t, i) => {
            if ((kind && t.kind !== kind) || !keywords[i].includes(query)) return;
            const row = node('li');
            const a = node('a');
            a.href = hash(t);
            if (t === current) a.setAttribute('aria-current', 'page');
            a.append(node('strong', t.title), node('small', titles(t)));
            a.onclick = () => dialog.close();
            row.append(a);
            rows.push(row);
        });
        $('results').replaceChildren(...rows);
        $('results').scrollTop = 0;
        $('count').textContent = rows.length ? rows.length + (rows.length === 1 ? ' trail' : ' trails') :
            'No trails found. Try a different book or phrase.';
    }

    function show() {
        const i = Math.max(0, all.findIndex(t => hash(t) === location.hash));
        current = all[i];
        document.title = current.title + ' · Literary trails · The Hypertext Library';
        $('previous').href = hash(all[(i + all.length - 1) % all.length]);
        const next = all[(i + 1) % all.length];
        $('next').href = $('continue').href = hash(next);
        $('continue').textContent = 'Next trail · ' + next.title + ' →';
        $('position').textContent = (i + 1) + ' / ' + all.length;
        $('kind').textContent = 'Literary trails  /  ' + current.kind;
        $('title').textContent = current.title;
        $('why').textContent = current.why;
        $('evidence').textContent = current.basis || (current.passages.every(p => books.get(p.slug).translator === 'Samuel Butler')
            ? 'The repeated wording is in Samuel Butler’s English translations.' : evidence[current.kind]);
        $('passages').replaceChildren(...current.passages.map(p => {
            const book = books.get(p.slug);
            const item = node('li');
            const a = node('a');
            a.href = link(current, p);
            const cover = node('img');
            cover.alt = '';
            cover.src = '../' + p.slug + '/cover.jpg';
            const body = node('div');
            const credit = node('p');
            credit.append(node('cite', book.title), ' · ' + book.author);
            const quote = book.gutenbergMarkup ? p.quote.replaceAll('_', '').replaceAll('--', '—') : p.quote;
            body.append(credit, excerpt(quote, current.phrase), node('small', 'Read line ' + p.line + ' →'));
            a.append(cover, body);
            item.append(a);
            return item;
        }));
    }

    $('filter').oninput = $('type').onchange = filter;
    $('browse').onclick = () => { filter(); dialog.showModal(); };
    $('random').onclick = () => {
        const other = all.filter(t => t !== current);
        location.hash = hash(other[Math.floor(Math.random() * other.length)]);
    };
    window.addEventListener('hashchange', () => {
        show();
        $('title').focus({preventScroll:true});
        window.scrollTo(0, 0);
    });
    show();
    $('loading').hidden = true;
    $('collection').hidden = false;
}

if ($('catalogue')) trails.then(catalogue).catch(() => {
    $('loading').textContent = 'The trails could not be loaded. Refresh to try again.';
});
