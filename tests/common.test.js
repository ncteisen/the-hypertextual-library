const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../js/common.js'), 'utf8');
function setup(hostname, script = true) {
    const sent = [];
    const document = {
        getElementById() { return null; },
        querySelector() { return script ? {} : null; }
    };
    const umami = {
        track(callback) {
            sent.push(callback({url:'/alice/?query=secret', referrer:'/?q=private', title:'Alice'}));
        }
    };
    const state = vm.runInNewContext(source + '\n;({LibraryState, ReadingStats})', {
        document, URLSearchParams, location:{hostname, pathname:'/alice/'}, window:{umami}
    });
    return {...state, sent};
}

test('personal notes, collection labels and quotes stay out of shared links', () => {
    const {LibraryState, sent, ReadingStats} = setup('localhost');
    const link = LibraryState.link({slug:'alice', query:'on the bank', line:3, offset:0,
        note:'my secret', collection:'private', quote:'long passage', pin:40, pinOffset:1});
    assert.equal(link, 'alice/?query=on+the+bank&line=3&offset=0&pin=40&pinOffset=1');
    assert.equal(ReadingStats, null);
    assert.equal(sent.length, 0);
    assert.equal(setup('www.hypertextlibrary.com', false).ReadingStats, null);
});

test('aggregate events count each step once and omit reader locations', () => {
    const {ReadingStats, sent} = setup('www.hypertextlibrary.com');
    ReadingStats.visit({line:3, start:0});
    ReadingStats.visit({line:3, start:0});
    ReadingStats.resume();
    ReadingStats.visit({line:3, start:14});
    ReadingStats.visit({line:4, start:6});
    ReadingStats.resume();
    ReadingStats.resume();
    assert.deepEqual(sent.map(e => e.name), [undefined,'Trail started','Second passage','Reading resumed']);
    assert.equal(sent[0].url, '/alice/');
    assert(sent.slice(1).every(e => e.url === '/reader/' && e.title === 'Reader'));
    assert(sent.every(e => !e.referrer));
    assert.doesNotMatch(JSON.stringify(sent), /secret|private|line|offset/);
});
