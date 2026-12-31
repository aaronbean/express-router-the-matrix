import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { parse } from 'parse5';
import { theMatrixRoute } from 'express-router-the-matrix';

const require = createRequire(import.meta.url);
const { buildHtml } = require('../dist/lib/matrix');

async function request(route, query = {}) {
    let status = 200;
    let body;
    await route({ query }, {
        status(value) { status = value; return this; },
        send(value) { body = value; return this; },
    });
    return { status, body };
}

function elements(node, tag) {
    return [
        ...(node.tagName === tag ? [ node ] : []),
        ...(node.childNodes || []).flatMap((child) => elements(child, tag)),
    ];
}

test('untrusted values remain data in HTML and JavaScript', async () => {
    const payload = '</script><img src=x onerror=alert(1)>\'"\\\n\u2028😀';
    const title = '</title><img src=x onerror=alert(1)>';
    const options = {
        pageTitle: title,
        rainText: payload,
        addKatakanaRain: false,
        rainFontFamily: payload,
    };
    const outputs = [
        await buildHtml('the_matrix', { ...options }, { noEscape: true }, false),
        (await request(theMatrixRoute({ compile: { noEscape: true } }), options)).body,
        (await request(theMatrixRoute({ minify: { minify_js: true, minify_css: true } }), options)).body,
    ];

    for (const html of outputs) {
        const document = parse(html);
        const scripts = elements(document, 'script');
        assert.equal(scripts.length, 1);
        assert.equal(elements(document, 'img').length, 0);
        assert.equal(elements(document, 'title')[ 0 ].childNodes[ 0 ].value, title);

        const canvas = { style: {}, getContext: () => ({ setTransform() {} }), addEventListener() {} };
        const canvasStatus = { hidden: true };
        const motionToggle = { addEventListener() {}, setAttribute() {}, hasAttribute: () => false, hidden: false, textContent: '' };
        const sandbox = vm.createContext({
            document: {
                documentElement: { style: {} },
                createElement: () => ({ style: {}, getContext: () => ({ setTransform() {} }), addEventListener() {} }),
                getElementById: () => canvas,
                querySelector: (selector) => selector === '[data-canvas-status]' ? canvasStatus : motionToggle,
                querySelectorAll: () => [],
                addEventListener() {},
            },
            window: {
                innerWidth: 100,
                innerHeight: 100,
                addEventListener() {},
                matchMedia: () => ({ matches: false, addEventListener() {} }),
            },
            setInterval() {},
            performance: { now: () => 0 },
        });
        new vm.Script(scripts[ 0 ].childNodes[ 0 ].value).runInContext(sandbox);
        assert.equal(sandbox.document.documentElement.style.backgroundColor, '#000');
        assert.equal(vm.runInContext('providedChars.join("")', sandbox), payload);
        assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(providedChars)', sandbox)), Array.from(payload));
    }
});

test('color options accept only three- or six-digit hexadecimal colors', async () => {
    const route = theMatrixRoute();
    const keys = [ 'backgroundColor', 'bg', 'background', 'rainColor', 'color', 'womanDressColor', 'womanHairColor', 'womanSkinColor' ];
    for (const key of keys) {
        for (const value of [ '#aBc', '#aBc123' ]) {
            assert.equal((await request(route, { [ key ]: value })).status, 200, `${ key }: ${ value }`);
        }
        for (const value of [ '', 'red', 'abc', '#abcd', '#12345678', '#ggg', '#1234zz', '</script>' ]) {
            assert.equal((await request(route, { [ key ]: value })).status, 400, `${ key }: ${ value }`);
        }
    }
    const html = await buildHtml('the_matrix', { backgroundColor: '#aBc', womanDressColor: '#aBc123' }, null, false);
    assert.match(html, /rgba\(170, 187, 204, 0\.05\)/);
    assert.match(html, /rgba\(171, 193, 35, 0\.6\)/);
    await assert.rejects(buildHtml('the_matrix', { backgroundColor: 'red' }), /Invalid option: backgroundColor/);
});

test('query options are isolated between requests and do not mutate configured options', async () => {
    const options = { pageTitle: 'Default' };
    const route = theMatrixRoute(options);
    const [ first, second ] = await Promise.all([
        request(route, { pageTitle: 'First' }),
        request(route, { pageTitle: 'Second' }),
    ]);
    assert.match(first.body, /<title>First<\/title>/);
    assert.match(second.body, /<title>Second<\/title>/);
    assert.match((await request(route)).body, /<title>Default<\/title>/);
    assert.match((await request(route, { title: 'Alias' })).body, /<title>Alias<\/title>/);
    assert.deepEqual(options, { pageTitle: 'Default' });
});

test('invalid, unsupported, repeated, and oversized query values return 400', async () => {
    const route = theMatrixRoute();
    for (const query of [
        { rainFontSize: '1;alert(1)' },
        { rainFontSize: '0' },
        { rainInterval: 'Infinity' },
        { interval: 33 },
        { rainAlpha: '1.1' },
        { womanEnabled: 'maybe' },
        { addKatakanaRain: 'maybe' },
        { textColor: '#f00' },
        { pageTitle: [ 'a', 'b' ] },
        { pageTitle: 'x'.repeat(4097) },
        { rainText: '😀'.repeat(4097) },
        { compile: { noEscape: true } },
        { silhouetteImage: 'silhouette.png' },
        { unexpected: 'value' },
        { toString: 'value' },
    ]) {
        const result = await request(route, query);
        assert.equal(result.status, 400);
        assert.equal(result.body, 'Invalid query parameters');
    }
    assert.equal((await request(route, { rainText: '😀'.repeat(4096) })).status, 200);
});

test('rainColor replaces textColor and its color alias overrides configured colors', async () => {
    assert.throws(() => theMatrixRoute({ textColor: '#f00' }), /Unsupported option: textColor/);
    await assert.rejects(buildHtml('the_matrix', { textColor: '#f00' }), /Unsupported option: textColor/);
    assert.throws(() => theMatrixRoute({ addKatakanaRain: 'maybe' }), /Invalid option: addKatakanaRain/);
    const route = theMatrixRoute({ rainColor: '#111', rainText: 'A' });
    const alias = await request(route, { color: '#222', addKatakanaRain: 'false' });
    assert.equal(alias.status, 200);
    assert.ok(alias.body.includes('#222'));
    assert.ok(!alias.body.includes('#111'));
    const canonical = await request(route, { rainColor: '#333', color: '#444', addKatakanaRain: '1' });
    assert.equal(canonical.status, 200);
    assert.ok(canonical.body.includes('#333'));
    assert.ok(!canonical.body.includes('#444'));
});

test('rainInterval replaces interval and retains frame interval limits', async () => {
    assert.throws(() => theMatrixRoute({ interval: 33 }), /Unsupported option: interval/);
    await assert.rejects(buildHtml('the_matrix', { interval: 33 }), /Unsupported option: interval/);
    assert.throws(() => theMatrixRoute({ rainInterval: 5 }), /Invalid option: rainInterval/);
    assert.doesNotThrow(() => theMatrixRoute({ rainInterval: 16 }));
});

test('renamed rain and controls options reject their old canonical names', async () => {
    const legacy = {
        characters: 'NEO',
        characterColor: '#f00',
        alpha: 0.05,
        addKatakana: true,
        katakanaColor: '#0f0',
        katakanaRainColor: '#0f0',
        fontFamily: 'monospace',
        fontSize: 16,
        silhouetteShowControls: true,
    };
    const route = theMatrixRoute();
    for (const [ key, value ] of Object.entries(legacy)) {
        assert.throws(() => theMatrixRoute({ [ key ]: value }), new RegExp(`Unsupported option: ${ key }`));
        await assert.rejects(buildHtml('the_matrix', { [ key ]: value }), new RegExp(`Unsupported option: ${ key }`));
        assert.equal((await request(route, { [ key ]: value })).status, 400);
    }
    const aliases = await request(theMatrixRoute({
        rainText: 'DEFAULT',
        rainColor: '#111',
        rainAlpha: 0.2,
        rainFontFamily: 'monospace',
        rainFontSize: 16,
    }), { chars: 'NEO', color: '#222', transparency: '0.3', font: 'serif', size: '24' });
    assert.equal(aliases.status, 200);
    assert.ok(aliases.body.includes('"NEO"'));
    assert.ok(aliases.body.includes('#222'));
    assert.ok(aliases.body.includes('rgba(0, 0, 0, 0.3)'));
    assert.ok(aliases.body.includes('px serif'));
    assert.match(aliases.body, /fontSize=24\b/);
});

test('invalid constructor and build options are rejected', async (t) => {
    assert.throws(() => theMatrixRoute({ womanDuratonMin: 5 }), /Unsupported option: womanDuratonMin/);
    assert.throws(() => theMatrixRoute({ unexpected: undefined }), /Unsupported option: unexpected/);
    for (const options of [
        { rainFontSize: 0 },
        { womanEnabled: 'maybe' },
        { silhouetteIntervalMin: 21 },
        { compile: 'invalid' },
        { minify: [] },
        [],
    ]) {
        assert.throws(() => theMatrixRoute(options), /Invalid option|Timing minimum|Options must be an object/);
    }
    assert.doesNotThrow(() => theMatrixRoute({ compile: {}, minify: {}, chars: 'A', showControls: true }));
    await assert.rejects(buildHtml('the_matrix', { womanDuratonMin: 5 }), /Unsupported option: womanDuratonMin/);

    const options = { pageTitle: 'Matrix' };
    const route = theMatrixRoute(options);
    options.unexpected = true;
    t.mock.method(console, 'error', () => {});
    assert.equal((await request(route)).status, 500);
});

test('numeric limits accept boundaries and reject values outside them', async () => {
    const route = theMatrixRoute();
    const cases = [
        [ 'rainFontSize', '1', '512', '0.999', '512.001' ],
        [ 'size', '1', '512', '0.999', '512.001' ],
        [ 'rainInterval', '16', '60000', '15.999', '60000.001' ],
        [ 'silhouetteCooldown', '0', '86400', '-0.001', '86400.001' ],
        [ 'cooldown', '0', '86400', '-0.001', '86400.001' ],
        [ 'silhouetteDurationMin', '0', '86400', '-0.001', '86400.001' ],
        [ 'silhouetteDurationMax', '0', '86400', '-0.001', '86400.001' ],
        [ 'silhouetteIntervalMin', '0', '86400', '-0.001', '86400.001' ],
        [ 'silhouetteIntervalMax', '0', '86400', '-0.001', '86400.001' ],
        [ 'silhouetteShadowBlur', '0', '512', '-0.001', '512.001' ],
        [ 'rainAlpha', '0', '1', '-0.001', '1.001' ],
        [ 'transparency', '0', '1', '-0.001', '1.001' ],
        [ 'womanDressGlowOpacity', '0', '1', '-0.001', '1.001' ],
        [ 'womanHairGlowOpacity', '0', '1', '-0.001', '1.001' ],
        [ 'womanSkinGlowOpacity', '0', '1', '-0.001', '1.001' ],
    ];
    for (const [ key, min, max, below, above ] of cases) {
        const paired = {
            silhouetteDurationMin: { silhouetteDurationMax: '86400' },
            silhouetteDurationMax: { silhouetteDurationMin: '0' },
            silhouetteIntervalMin: { silhouetteIntervalMax: '86400' },
            silhouetteIntervalMax: { silhouetteIntervalMin: '0' },
        }[ key ] || {};
        for (const value of [ min, max ]) {
            assert.equal((await request(route, { ...paired, [ key ]: value })).status, 200, `${ key }: ${ value }`);
        }
        for (const value of [ below, above ]) {
            assert.equal((await request(route, { ...paired, [ key ]: value })).status, 400, `${ key }: ${ value }`);
        }
    }
});

test('timing minimums cannot exceed maximums after applying defaults and overrides', async () => {
    const route = theMatrixRoute({ silhouetteDurationMin: 4, silhouetteDurationMax: 12, silhouetteIntervalMax: 30 });
    for (const query of [
        { silhouetteDurationMin: '13' },
        { silhouetteDurationMax: '3' },
        { silhouetteIntervalMin: '31' },
        { silhouetteIntervalMax: '9' },
        { silhouetteDurationMin: '8', silhouetteDurationMax: '7' },
        { silhouetteIntervalMin: '30', silhouetteIntervalMax: '29' },
    ]) {
        assert.equal((await request(route, query)).status, 400);
    }
    assert.equal((await request(route, { silhouetteDurationMin: '12', silhouetteDurationMax: '12' })).status, 200);
    assert.equal((await request(route, { silhouetteIntervalMin: '30', silhouetteIntervalMax: '30' })).status, 200);
    assert.equal((await request(theMatrixRoute(), { silhouetteDurationMin: '11' })).status, 400);
    assert.equal((await request(theMatrixRoute(), { silhouetteIntervalMax: '9' })).status, 400);
    await assert.rejects(buildHtml('the_matrix', { silhouetteDurationMin: 11 }), /Timing minimum/);
    assert.throws(() => theMatrixRoute({ silhouetteIntervalMin: 21 }), /Timing minimum/);
});

test('numeric strings are rendered as decimal numbers', async () => {
    const html = await buildHtml('the_matrix', {
        rainFontSize: '0016',
        rainInterval: '0033',
        silhouetteCooldown: '000.5',
    }, null, false);
    const script = elements(parse(html), 'script')[ 0 ].childNodes[ 0 ].value;
    assert.match(script, /let fontSize = 16;/);
    assert.match(script, /initialDelay: 0\.5,/);
    assert.match(script, /let rainInterval = 33;/);
    assert.match(script, /setInterval\(draw, rainInterval\)/);
    new vm.Script(script);
});

test('generation failures end the response with status 500', async (t) => {
    t.mock.method(console, 'error', () => {});
    const result = await request(theMatrixRoute({ minify: { minify_js: 'invalid' } }));
    assert.equal(result.status, 500);
    assert.equal(result.body, 'Failed to generate matrix HTML');
});

test('zero values and control visibility are preserved', async () => {
    const html = await buildHtml('the_matrix', {
        rainAlpha: 0,
        silhouetteCooldown: 0,
        silhouetteDurationMin: 0,
        silhouetteIntervalMin: 0,
        womanDressGlowOpacity: 0,
        womanHairGlowOpacity: 0,
        womanSkinGlowOpacity: 0,
        silhouetteShadowBlur: 0,
        showControls: true,
    }, null, false);
    assert.match(html, /id="controls"/);
    assert.match(html, /initialDelay: 0,/);
    assert.match(html, /minInterval: 0,/);
    assert.match(html, /minDuration: 0,/);
    assert.match(html, /rgba\(0, 0, 0, 0\)/);
    assert.match(html, /rgba\(230, 0, 18, 0\)/);
    assert.match(html, /rgba\(242, 202, 101, 0\)/);
    assert.match(html, /rgba\(248, 206, 176, 0\)/);
    assert.match(html, /ctx\.shadowBlur = 0;/);

    function controlsHidden(html) {
        const controls = elements(parse(html), 'div').find((element) =>
            element.attrs.some((attribute) => attribute.name === 'id' && attribute.value === 'controls'));
        return controls.attrs.some((attribute) => attribute.name === 'hidden');
    }
    assert.equal(controlsHidden(await buildHtml('the_matrix', { showControls: 'false' }, null, false)), true);
    assert.match(await buildHtml('the_matrix', { showControls: '1' }, null, false), /id="controls"/);
    assert.equal(controlsHidden(await buildHtml('the_matrix', { showControls: true, womanEnabled: false }, null, false)), false);
    const route = theMatrixRoute({ showControls: true });
    assert.match((await request(route)).body, /id=["']?controls/);
    assert.equal(controlsHidden((await request(route, { showControls: 'false' })).body), true);
});

test('renamed silhouette options reject legacy names', async () => {
    for (const key of [
        'womanCooldown',
        'womanDurationMin',
        'womanDurationMax',
        'womanIntervalMin',
        'womanIntervalMax',
        'womanShadowBlur',
        'womanShowControls',
        'image',
    ]) {
        assert.throws(() => theMatrixRoute({ [key]: true }), new RegExp(`Unsupported option: ${ key }`));
        assert.equal((await request(theMatrixRoute(), { [key]: '1' })).status, 400);
    }
    assert.doesNotThrow(() => theMatrixRoute({ silhouetteEnabled: true, womanEnabled: false, showControls: true }));
});
