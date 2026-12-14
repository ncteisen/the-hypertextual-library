'use strict';

// The reader and library use the same local catalogue of marginalia. Storage
// failures must not prevent reading, or silently claim that a note was saved.
const LibraryState = (() => {
    function read(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
        catch { return fallback; }
    }

    function write(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch { return false; }
    }

    const saved = 'hypertext-marginalia';
    const historyKey = 'hypertext-recent';
    function items(key) {
        const value = read(key, []);
        return Array.isArray(value) ? value.filter(x => x && /^[a-z0-9_-]+$/.test(x.slug)) : [];
    }

    function link(item) {
        const params = new URLSearchParams();
        const {revision: v, page, query, also, line, offset, endLine, end, pin, pinOffset, pinCheck, through, check} = item;
        for (const [key, value] of Object.entries({v, page, query, also, line, offset, endLine, end, pin, pinOffset, pinCheck, through, check})) {
            if (value != null && value !== '') params.set(key, value);
        }
        return item.slug + '/?' + params;
    }

    function remember(entry) {
        const recent = items(historyKey).filter(x => x.slug !== entry.slug);
        const record = {...entry, updated: Date.now()};
        return write(historyKey, [record, ...recent]);
    }

    function save(entry) {
        const id = entry.id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
        return write(saved, [{...entry, id, updated: Date.now()}, ...items(saved).filter(x => x.id !== id)]);
    }

    return {
        read, write, link, remember, save,
        recent: () => items(historyKey),
        list: () => items(saved),
        remove: id => write(saved, items(saved).filter(x => x.id !== id))
    };
})();

(() => {
    const css = document.getElementById('pagestyle');
    const toggle = document.getElementById('toggle-lights');
    if (!css || !toggle) return;
    function setTheme(dark) {
        const theme = dark ? 'dark' : 'light';
        const href = css.getAttribute('href').replace(/(light|dark)\.css$/, theme + '.css');
        if (css.getAttribute('href') !== href) css.setAttribute('href', href);
        document.documentElement.dataset.theme = theme;
        toggle.textContent = dark ? 'Lights On' : 'Lights Off';
        toggle.setAttribute('aria-pressed', String(dark));
    }
    let dark = false;
    try { dark = localStorage.getItem('hypertext-theme') === 'dark'; } catch {}
    setTheme(dark);
    toggle.addEventListener('click', () => {
        setTheme(document.documentElement.dataset.theme !== 'dark');
        try { localStorage.setItem('hypertext-theme', document.documentElement.dataset.theme); } catch {}
    });

})();

// Use the site's existing counter only on the public site. The private reader
// has no analytics script. Event payloads never need a query, quote or location.
const ReadingStats = (() => {
    const script = document.querySelector('script[data-website-id]');
    if (!script || !['hypertextlibrary.com', 'www.hypertextlibrary.com'].includes(location.hostname)) return null;
    function count(name) {
        function send() {
            window.umami?.track(data => ({
                ...data, referrer:'', url:name ? '/reader/' : location.pathname,
                ...(name ? {name, title:'Reader'} : {})
            }));
        }
        if (window.umami) send();
        else script.addEventListener('load', send, {once:true});
    }
    count();
    let started = false, first, compared = false, returned = false;
    return {
        visit(hit) {
            if (!started) { count('Trail started'); started = true; }
            if (!hit || compared) return;
            const location = [hit.line, hit.start].join('.');
            first ||= location;
            if (location !== first) { count('Second passage'); compared = true; }
        },
        resume() {
            if (compared && !returned) { count('Reading resumed'); returned = true; }
        }
    };
})();
