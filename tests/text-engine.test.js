'use strict';

const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const {create, tokens} = require('../js/text-engine.js');
const {books} = require('../data.json');

function open(slug) {
    const dir = join(__dirname, '..', 'books', slug);
    const chapters = join(dir, 'chapters.json');
    return create(readFileSync(join(dir, 'text.txt'), 'utf8'), {
        ...books.find(book => book.uniquename === slug),
        chapters: existsSync(chapters) ? JSON.parse(readFileSync(chapters, 'utf8')) : undefined
    });
}

test('word links use Unicode keys and retain typography and original offsets', () => {
    const text = '“Heathcliff?” _don’t_ — Rabbit-Hole, Brontë! ДОМ ٨½';
    const words = tokens(text);
    assert.deepEqual(words.map(w => w.key), [
        'heathcliff', "don't", 'rabbit', 'hole', 'brontë', 'дом', '٨½'
    ]);
    for (const w of words) {
        assert.equal(w.text, text.slice(w.start, w.end));
        const [hit] = create(text).search(w.key);
        assert.deepEqual([hit.start, hit.end], [w.start, w.end]);
    }
    assert.equal(words[1].text, 'don’t');
    const book = create("Don’t, don't! Don José. Donny. Señor’s.");
    assert.equal(book.search('don').length, 1);
    assert.equal(book.search("DON'T").length, 2);
    assert.equal(book.search('señor').length, 1);
    assert.deepEqual(book.search('.*[] \$^{}|'), []);
});

test('normalization preserves UTF-16 offsets even after case expansion and combining marks', () => {
    const book = create('🚲 İSTANBUL Cafe\u0301’s ☀ Straße\nCafé');
    const hits = book.search('café');
    assert.equal(hits.length, 2);
    assert.equal(book.snippet(hits[0], 0).text, 'Cafe\u0301');
    assert.equal(book.snippet(hits[1], 0).text, 'Café');
    assert.equal(book.snippet(book.search("CAFE\u0301'S")[0], 0).text, 'Cafe\u0301’s');
    assert.equal(book.snippet(book.search('straße')[0], 0).text, 'Straße');
});

test('a phrase produces one exact highlight per occurrence, including soft wraps', () => {
    const book = create('An apple, an\r\n  apple, an   apple.\r\n\r\nAn\r\napple.');
    const hits = book.search('An apple');
    assert.deepEqual(hits, [
        {line: 1, start: 0, endLine: 1, end: 8},
        {line: 1, start: 10, endLine: 2, end: 7},
        {line: 2, start: 9, endLine: 2, end: 19},
        {line: 4, start: 0, endLine: 5, end: 5}
    ]);
    for (const hit of hits) {
        const {text, start, end} = book.snippet(hit);
        assert.equal(text.slice(start, end).toLowerCase(), 'an apple');
    }
    assert.equal(book.snippet(hits[1]).text, 'An apple, an apple, an apple.');
    assert.equal(book.search('apple an').length, 2);
});

test('snippets prefer sentence boundaries and fall back to whole words for long passages', () => {
    const gatsby = open('great_gatsby');
    const first = gatsby.search('green light')[0];
    const full = gatsby.snippet(first, 105);
    assert.ok(full.text.startsWith('Involuntarily I glanced seaward'));
    assert.ok(full.text.endsWith('of a dock.'));
    const short = gatsby.snippet(first, 54);
    assert.ok(short.text.startsWith('… seaward'));
    assert.ok(short.text.endsWith('the end of …'));
    for (const {text, start, end} of [full, short]) assert.equal(text.slice(start, end), 'green light');
    const book = create('The company is waiting. Mr. Jenkins found the cat. Everyone looked at him.');
    assert.equal(book.snippet(book.search('Jenkins')[0], 20).text, 'Mr. Jenkins found the cat.');
});

test('headings, paragraphs, verse and the progress limit are hard boundaries', () => {
    const book = create("one\n-------- two --------\nthree\n  \nfour\nfive\nsix");
    for (const term of ['one two', 'two three', 'three four']) {
        assert.equal(book.search(term).length, 0, term);
    }
    assert.equal(book.search('four five', 5).length, 0);
    assert.equal(book.search('four five', 6).length, 1);
    assert.equal(book.search('one', 0).length, 0);
    assert.equal(book.snippet(book.search('four')[0], 85, 6).text, 'four five');
    assert.equal(create('one\ntwo', {verse: true}).search('one two').length, 0);
    const lines = Array(34).fill('filler').concat(['soft', 'wrap']);
    const across = create(lines.join('\n'));
    assert.deepEqual(across.search('soft wrap'), [{line: 35, start: 0, endLine: 36, end: 4}]);
    assert.equal(across.search('soft wrap', 35).length, 0);
});

test('front matter, part titles, multi-line headings and superseded markers keep their source lines', () => {
    const chapters = [
        {line: 4, title: 'Part One'},
        {line: 5, title: 'I. The Door', skip: 3},
        {line: 9, title: 'Postscript', skip: 0}
    ];
    const book = create('Preface\n-------- Contents --------\n\nPART ONE\nI.\n\nTHE DOOR\nProse\nTail', {chapters});
    assert.deepEqual(book.pages, [[1, 2], [4, 5, 8], [9]]);
    assert.equal(book.lines[1], 'Contents');
    assert.equal(book.chapterForLine(2).title, 'Front matter');
    assert.equal(book.chapterForLine(8).title, 'I. The Door');
    assert.equal(book.chapterForLine(9).title, 'Postscript');
    assert.equal(book.chapterForLine(9).skip, 0);
    assert.equal(book.pageForLine(7), 2);
    assert.equal(book.lines[8], 'Tail');
    assert.equal(book.search('door').length, 1);
    assert.equal(book.snippet(book.search('door')[0]).text, 'I. The Door');
    assert.deepEqual(book.chapters.map(c => c.page), [1, 2, 2, 3]);
    assert.equal(chapters[0].page, undefined);
    assert.equal(book.search('prose tail').length, 0);
});

test('Gutenberg formatting is opt-in and survives a page break', () => {
    const book = create('line\n'.repeat(34) + '_first\nsecond_\nthird', {gutenbergMarkup:true});
    assert.equal(book.pageForLine(36), 2);
    assert.equal(book.startsItalic(36), true);
    assert.equal(book.startsItalic(37), false);
    const literal = '_3 May._--Left';
    const other = create(literal);
    assert.equal(other.snippet(other.search('left')[0]).text, literal);
});

test('legacy links survive blank pages, trailing blanks, and shifted chapter boundaries', () => {
    const book = create(['-------- One --------', ...Array(34).fill('story'), '', '', '-------- Two --------', 'end', ''].join('\n'));
    assert.equal(book.pages.length, 2);
    assert.deepEqual(book.pages[1], [38, 39]);
    assert.deepEqual([1, 2, 3, 4].map(book.legacyPage), [1, 2, 2, 2]);
    assert.equal(book.legacyPage(-1), 1);
    assert.equal(create('word\n'.repeat(35)).pages.length, 1);
    assert.equal(create('  \n').pages.length, 0);
    const shifted = create('Title\n-------- First --------\nWords\n-------- Second --------\nMore');
    assert.equal(shifted.legacyPage(2), 3);
    const noHeadings = create('first\n\nsecond\n');
    assert.deepEqual(noHeadings.pages, [[1, 2, 3]]);
    assert.equal(noHeadings.chapters[0].title, 'Opening');
});

test('literary trails include every known return and keep repeated words distinct', () => {
    const alice = open('alice');
    assert.deepEqual(alice.search('on the bank').map(h => h.line), [3, 408, 3227]);
    assert.equal(alice.search('white rabbit').length, 22);
    assert.equal(alice.search('rabbit').length, 51);
    const heights = open('wuthering_heights');
    assert.deepEqual(heights.search('Heathcliff?”'), heights.search('Heathcliff'));
    assert.equal(heights.search('Heathcliff').length, 476);
    const joyce = open('ulysses');
    assert.equal(joyce.search('metempsychosis').length, 10);
    const echoes = joyce.search('met him pike hoses');
    assert.equal(echoes.length, 8);
    assert.ok(echoes.some(h => h.line === 18185 && h.endLine === 18186));
    assert.equal(new Set(joyce.search('yes').filter(h => h.line === 32326).map(h => h.start)).size, 3);
    const gatsby = open('great_gatsby');
    assert.deepEqual(gatsby.search('green light').map(h => gatsby.pageForLine(h.line)), [22, 92, 92, 185, 185]);
    assert.equal(open('bible').search('the').length, 64005);
});

test('the shelf has no blank pages, lost text or duplicated source lines', () => {
    for (const {uniquename: slug} of books) {
        const book = open(slug);
        assert.ok(book.pages.length > 0, slug);
        const present = new Set();
        book.pages.forEach((page, index) => {
            const chapter = book.chapterForLine(page.at(-1));
            const body = page.filter(n => !chapter.skip || n !== chapter.line);
            assert.ok(body.some(n => book.lines[n - 1].trim()), slug + ' page ' + (index + 1));
            for (const n of page) {
                assert.equal(book.pageForLine(n), index + 1);
                assert.ok(!present.has(n), slug);
                present.add(n);
            }
        });
        for (const chapter of book.chapters) {
            assert.equal(book.pageForLine(chapter.line), chapter.page);
            if (chapter.skip) assert.ok(present.has(chapter.line), slug);
            for (let i = 1; i < chapter.skip; i++) present.add(chapter.line + i);
        }
        book.lines.forEach((line, i) => {
            if (line.trim()) assert.ok(present.has(i + 1), slug + ' line ' + (i + 1));
        });
    }
});
