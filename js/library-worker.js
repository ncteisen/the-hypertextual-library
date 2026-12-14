'use strict';

// The term index can rule out books, but only the reader can confirm a match.
importScripts('text-engine.js');

let index;
let search;
const previews = new Map();

async function candidates(books, query) {
    if (/[^\x00-\x7f]/.test(query)) return books;
    if (!index) {
        try {
            const response = await fetch('word-index.json');
            if (!response.ok) return books;
            index = await response.json();
        } catch {
            return books;
        }
    }
    const terms = new Set(query.toLowerCase().match(/[a-z0-9]+/g));
    return books.filter((_, i) => {
        for (const term of terms) {
            if (!Object.hasOwn(index, term)) return false;
            if (index[term] !== '*' && !index[term].includes(i)) return false;
        }
        return true;
    });
}

async function readBook(book, job) {
    const response = await fetch('../books/' + book.uniquename + '/text.txt', {signal: job.controller.signal});
    if (!response.ok) throw new Error('Cannot load book');
    const model = HyperText.create(await response.text(), book);
    return {hits: model.search(job.query), model};
}

function passage({hits, model}, position) {
    const hit = hits[position];
    if (!hit) return null;
    return {
        position,
        count: hits.length,
        line: hit.line,
        offset: hit.start,
        chapter: model.chapterForLine(hit.line).title,
        snippet: model.snippet(hit, 110)
    };
}

// Restore from the same text used for the result count. An ordinal alone
// moves when a previous occurrence is added or removed from the text.
function sharedPassage(job, book, found) {
    const side = job.pair.indexOf(book.uniquename);
    if (side < 0) return;
    if (!job.anchors.length) return {hit: passage(found, job.positions[side] ?? 0)};
    const anchor = /^(\d+):(\d+):([a-z0-9]+)$/i.exec(job.anchors[side]);
    if (!anchor) return {hit: null};
    const [, line, offset, revision] = anchor;
    const index = found.hits.findIndex(hit => hit.line === Number(line) && hit.start === Number(offset));
    return {hit: passage(found, index), changed: book.revision !== revision};
}

async function run(job) {
    const list = await candidates(job.books, job.query);
    const failed = [];
    for (const [i, book] of list.entries()) {
        if (search !== job) return;
        const slug = book.uniquename;
        let result, shared;
        try {
            const found = await readBook(book, job);
            if (found.hits.length) {
                result = passage(found, 0);
                shared = sharedPassage(job, book, found);
            }
        } catch {
            failed.push(slug);
        }
        if (search !== job) return;
        postMessage({id: job.id, type: 'progress', slug, result, shared, completed: i + 1, total: list.length});
    }
    if (search === job) postMessage({id: job.id, type: 'done', failed});
}

// Only hold a full text in memory when paging through comparison excerpts.
async function navigate(job, slug, position, comparisonId) {
    let result;
    try {
        if (!previews.has(slug)) {
            const entry = await readBook(job.books.find(book => book.uniquename === slug), job);
            if (search !== job) return;
            if (previews.size >= 2) previews.delete(previews.keys().next().value);
            previews.set(slug, entry);
        }
        result = passage(previews.get(slug), position);
    } catch {
        result = null;
    }
    if (search === job) postMessage({type: 'passage', id: job.id, slug, result, comparisonId});
}

self.onmessage = ({data}) => {
    if (data.type === 'passage') {
        if (search?.id === data.id) navigate(search, data.slug, data.position, data.comparisonId);
        return;
    }
    search?.controller.abort();
    previews.clear();
    search = null;
    if (data.type === 'search') {
        search = {pair: [], positions: [], anchors: [], ...data, controller: new AbortController()};
        run(search).catch(() => postMessage({id: data.id, type: 'error'}));
    }
};
