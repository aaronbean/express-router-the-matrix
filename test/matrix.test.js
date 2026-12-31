const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { theMatrixRoute } = require('express-router-the-matrix');
const { buildHtml } = require('../dist/lib/matrix');
const png = require('./fixtures/silhouette-png');

test('route renders minified HTML with valid JavaScript', async () => {
    const options = { pageTitle: 'Test Matrix', showControls: true, womanEnabled: true };
    const unminified = await buildHtml('the_matrix', { ...options }, null, false);
    let rendered;
    await theMatrixRoute(options)({ query: {} }, {
        status(code) { throw new Error(`Unexpected status: ${ code }`); },
        send(html) { rendered = html; },
    });

    assert.match(rendered, /<title>Test Matrix<\/title>/);
    assert.match(rendered, /<style/);
    assert.ok(rendered.length < unminified.length);
    assert.doesNotMatch(rendered, /<!--|[\r\n]/);
    for (const tag of [ 'style', 'script' ]) {
        const pattern = new RegExp(`<${ tag }[^>]*>([\\s\\S]*?)<\\/${ tag }>`);
        assert.ok(rendered.match(pattern)[ 1 ].length < unminified.match(pattern)[ 1 ].length, `${ tag } is minified`);
    }
    const script = rendered.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(script);
    assert.doesNotMatch(script[ 1 ], /inspired by Adam Nagy|Maps coordinates|tunable settings/);
    new vm.Script(script[ 1 ]);
});

test('CSS is always minified with custom options while JavaScript can remain unchanged', async () => {
    const options = { pageTitle: 'Custom', showControls: true, womanEnabled: true };
    const unminified = await buildHtml('the_matrix', options, null, false);
    const stylePattern = /<style[^>]*>([\s\S]*?)<\/style>/;
    const scriptPattern = /<script[^>]*>([\s\S]*?)<\/script>/;
    for (const minify of [ {}, { minify_css: false, minify_js: false, keep_closing_tags: true } ]) {
        const html = await buildHtml('the_matrix', options, null, true, minify);
        assert.match(html, /<title>Custom<\/title>/);
        const css = html.match(stylePattern)[ 1 ];
        assert.ok(css.length < unminified.match(stylePattern)[ 1 ].length);
        assert.doesNotMatch(css, /[\r\n]/);
        const inlineStyle = html.match(/<label style=("[^"]*"|'[^']*'|[^\s>]+)/)[ 1 ];
        assert.match(inlineStyle, /display:flex/);
        assert.match(inlineStyle, /align-items:center/);
        assert.match(inlineStyle, /gap:8px/);
        assert.equal(html.match(scriptPattern)[ 1 ].trim(), unminified.match(scriptPattern)[ 1 ].trim());
        assert.ok(html.length < unminified.length);
    }
});

test('PNG paths and Buffers are embedded and captured when the route is created', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-image-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const file = path.join(directory, 'silhouette.png');
    fs.writeFileSync(file, png);
    const image = Buffer.from(png);
    const routes = [
        theMatrixRoute({ silhouetteImage: file, showControls: true }),
        theMatrixRoute({ silhouetteImage: image, showControls: true }),
    ];
    const standalone = await buildHtml('the_matrix', { silhouetteImage: file, showControls: true });
    fs.unlinkSync(file);
    image.fill(0);
    for (const route of routes) {
        let rendered;
        await route({ query: {} }, {
            status(code) { throw new Error(`Unexpected status: ${ code }`); },
            send(html) { rendered = html; },
        });
        assert.equal(rendered, standalone);
        assert.ok(rendered.includes(`data:image/png;base64,${ png.toString('base64') }`));
        assert.match(rendered, /MATRIX CONTROLS/);
        assert.match(rendered, /<legend>SILHOUETTE<\/legend>/);
        assert.doesNotMatch(rendered, /THE WOMAN IN THE RED DRESS/);
        assert.doesNotMatch(rendered, /[\r\n]/);
        new vm.Script(rendered.match(/<script[^>]*>([\s\S]*?)<\/script>/)[ 1 ]);
    }
    const disabled = await buildHtml('the_matrix', { silhouetteImage: png, silhouetteEnabled: false });
    assert.doesNotMatch(disabled, /data:image\/png|<p data-image-status/);
    const preferred = await buildHtml('the_matrix', { silhouetteImage: png, womanEnabled: false });
    assert.match(preferred, /data:image\/png/);
    assert.doesNotMatch(preferred, /id=walkToggle/);
});

test('invalid PNG inputs are rejected before the route is served', () => {
    for (const image of [ '', {}, new Uint8Array(png), Buffer.alloc(0), Buffer.from('not a PNG') ]) {
        assert.throws(() => theMatrixRoute({ silhouetteImage: image }), /Invalid option: silhouetteImage|Image must contain PNG data/);
    }
    assert.throws(() => theMatrixRoute({ silhouetteImage: path.join(__dirname, 'missing-image.png') }), /Unable to read PNG image/);
    for (const [ width, height ] of [ [ 0, 2 ], [ 8193, 2 ], [ 5000, 5000 ] ]) {
        const image = Buffer.from(png);
        image.writeUInt32BE(width, 16);
        image.writeUInt32BE(height, 20);
        assert.throws(() => theMatrixRoute({ silhouetteImage: image }), /PNG image dimensions exceed supported limits/);
    }
});

test('the woman is opt-in and control sections follow the selected silhouette', async () => {
    for (const [ options, common, woman ] of [
        [ {}, false, false ],
        [ { womanEnabled: true }, true, true ],
        [ { womanEnabled: 'true' }, true, true ],
        [ { womanEnabled: '1' }, true, true ],
        [ { silhouetteImage: png, womanEnabled: true }, true, false ],
        [ { silhouetteImage: png, womanEnabled: true, silhouetteEnabled: false }, false, false ],
    ]) {
        const html = await buildHtml('the_matrix', options, null, false);
        assert.match(html, /MATRIX CONTROLS/);
        assert.equal(html.includes('<legend>SILHOUETTE</legend>'), common);
        assert.equal(html.includes('<legend>THE WOMAN IN THE RED DRESS</legend>'), woman);
        assert.equal(html.includes('id="walkToggle"'), woman);
        assert.match(html, new RegExp(`enabled: ${ common },`));
    }
});
