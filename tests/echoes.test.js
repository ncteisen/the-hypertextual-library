'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const {create} = require('../js/text-engine.js');
const {books} = require('../data.json');
const trails = require('../echoes/trails.json');
const read = path => readFileSync(join(__dirname, '..', path), 'utf8');

test('literary trails cover the shelf and distinguish textual evidence from interpretation', () => {
    assert.equal(trails.length, 100);
    assert.equal(new Set(trails.map(t => t.id)).size, trails.length);
    assert.deepEqual(new Set(trails.flatMap(t => t.passages.map(p => p.slug))),
        new Set(books.map(book => book.uniquename)));
    for (const t of trails) {
        assert(new Set(t.passages.map(p => p.slug)).size >= 2, t.title);
        if (t.kind === 'Allusion') assert(t.basis?.trim(), t.title);
        if (t.phrase) {
            assert(t.passages.filter(p => p.quote.toLowerCase().includes(t.phrase.toLowerCase())).length >= 2, t.title);
        }
    }
    const seed = trails.find(t => t.id === 'the-last-man');
    assert.deepEqual(seed.passages.map(p => p.slug), ['pride_and_prejudice','emma','moby_dick','war_of_the_worlds']);
    assert(seed.passages.every(p => /the last man/i.test(p.quote)));
});

test('every generated excerpt matches the reader edition and fits on one page', () => {
    const passages = trails.flatMap(t => t.passages);
    for (const {uniquename:slug} of books) {
        const metadata = JSON.parse(read(slug + '/index.html').match(/id="book-meta"[^>]*>(.*?)<\/script>/)[1]);
        const raw = JSON.parse(read(slug + '/raw_text.js').split('var raw_text = ')[1].trim().replace(/;$/, ''));
        assert.equal(raw, read('books/' + slug + '/text.txt').replace(/\r\n?/g, '\n'), slug);
        const model = create(raw, metadata);
        for (const p of passages.filter(p => p.slug === slug)) {
            const where = slug + ' line ' + p.line;
            assert.equal(p.revision, metadata.revision, where);
            const page = model.pages[model.pageForLine(p.line) - 1];
            assert(page.includes(p.line) && page.includes(p.endLine), where);
            const lines = model.lines.slice(p.line - 1, p.endLine);
            lines[lines.length - 1] = lines.at(-1).slice(0, p.end);
            lines[0] = lines[0].slice(p.offset);
            assert.equal(lines.join(' ').replace(/\s+/g, ' '), p.quote, where);
        }
    }
});
