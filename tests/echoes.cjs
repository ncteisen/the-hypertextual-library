// SITE_URL=http://127.0.0.1:8275/ node tests/echoes.cjs
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const trails = require('../echoes/trails.json');
const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:8000/');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));

async function test(browser) {
    const context = await browser.newContext({viewport:{width:1366,height:900}});
    await context.route('**/*', route => route.request().url().startsWith(base.href)
        ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    const at = selector => page.locator(selector);
    const open = path => page.goto(new URL(path, base).href);
    const fits = async () => assert(await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth), page.url());

    await open('./');
    await at('.echo-link').click();
    await at('#browse').click();
    assert.equal(await at('#results a').count(), trails.length);
    await at('#filter').fill('Muscatel');
    assert.equal(await at('#results a').count(), 1);
    await at('#type').selectOption('Motif');
    assert.equal(await at('#results a').count(), 0);
    await at('#type').selectOption('Allusion');
    await at('#results a').press('Enter');
    await page.waitForURL('**/#never-muscatel');
    await at('#previous').click();
    await page.waitForURL('**/#the-last-man');
    await at('#toggle-lights').click();
    assert.equal(await at('html').getAttribute('data-theme'), 'dark');
    await at('#toggle-lights').click();

    await page.setViewportSize({width:320,height:568});
    const links = [];
    for (const trail of trails) {
        await at('#title').filter({hasText:trail.title}).waitFor({state:'attached'});
        assert.equal(await at('#title').textContent(), trail.title);
        const hrefs = await at('#passages a').evaluateAll(nodes => nodes.map(a => a.href));
        assert.equal(hrefs.length, trail.passages.length);
        hrefs.forEach((url, i) => links.push({url, trail, i, next:hrefs[i+1]}));
        await fits();
        await at('#next').click();
    }

    for (const [index, {url, trail, i, next}] of links.entries()) {
        if (index === 0) await page.setViewportSize({width:1366,height:900});
        if (index === 4) await page.setViewportSize({width:390,height:844});
        await open(url);
        await at('#echo-nav').waitFor();
        assert.equal(await at('#echo-nav a').first().getAttribute('href'), '../echoes/#' + trail.id);
        if (next) assert.equal(await at('#echo-nav a').last().evaluate(a => a.href), next);
        const passage = trail.passages[i];
        if (index % 50 === 0) console.log('Checking passage ' + (index + 1));
        const selected = await page.evaluate(() => Array.from(document.querySelectorAll('.reader-line'))
            .filter(line => line.querySelector('.selected-passage')).map(line => [
                line.id, Array.from(line.querySelectorAll('.selected-passage'), el => el.textContent).join('')
            ]));
        assert.equal(selected[0]?.[0], 'L' + passage.line, url);
        assert.equal(selected.at(-1)[0], 'L' + passage.endLine, url);
        const normalize = value => value.replaceAll('_','').replaceAll('--','—').replace(/\s+/g,' ').trim();
        assert.equal(normalize(selected.map(pair => pair[1]).join(' ')), normalize(passage.quote), url);
        await fits();
        assert.equal(await page.evaluate(() => localStorage.getItem('hypertext-recent')), null);
    }
    await page.setViewportSize({width:320,height:568});
    await open('echoes/#the-last-man');
    await at('#passages a').first().click();
    await at('#echo-nav a').last().click();
    await at('#echo-nav').waitFor();
    assert.equal(new URL(page.url()).pathname, '/emma/');
    await fits();
    await at('.selected-passage a').first().click();
    await at('#echo-nav').waitFor({state:'detached'});
    await page.goBack();
    await at('#echo-nav a').first().click();
    await at('#browse').click();
    await fits();
    await page.keyboard.press('Escape');
    await at('#random').click();
    await page.waitForURL(url => url.hash !== '#the-last-man');
    await fits();
    assert.deepEqual(errors, []);
    console.log(trails.length + ' trails and ' + links.length + ' highlighted reader links passed.');
}

(async () => {
    const browser = await chromium.launch({channel:'chrome',headless:true});
    try { await test(browser); }
    finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
