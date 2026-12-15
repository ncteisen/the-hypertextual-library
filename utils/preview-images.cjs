// Optional art export. The site generator uses the checked-in JPEGs.
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const previews = require('../graphics/previews.json');

async function render(slugs) {
    const destination = path.resolve(__dirname, '../graphics/previews');
    fs.mkdirSync(destination, {recursive:true});
    const browser = await chromium.launch({channel:'chrome', headless:true});
    try {
        const page = await browser.newPage({viewport:{width:1200, height:800}});
        for (const slug of slugs) {
            if (!Object.hasOwn(previews, slug) || !/^[a-z0-9_-]+$/.test(slug)) {
                throw Error('Unknown preview: ' + slug);
            }
            // Frame the illustration below the cover lettering. Position is CSS object-position.
            const {position = 71} = previews[slug];
            if (!Number.isFinite(position) || position < 0 || position > 100) {
                throw Error('Expected a vertical position from 0 to 100 for ' + slug);
            }
            const cover = fs.readFileSync(path.resolve(__dirname, '../books', slug, 'cover.jpg'));
            await page.setContent(`<!doctype html><style>
                body { margin:0 }
                img { display:block; width:100vw; height:100vh; object-fit:cover; object-position:50% ${position}% }
            </style><img src="data:image/jpeg;base64,${cover.toString('base64')}">`);
            await page.locator('img').evaluate(image => image.decode());
            await page.screenshot({path:path.join(destination, slug + '.jpg'), quality:82});
        }
    } finally {
        await browser.close();
    }
}

render(process.argv.length > 2 ? process.argv.slice(2) : Object.keys(previews))
    .catch(error => { console.error(error); process.exitCode = 1; });
