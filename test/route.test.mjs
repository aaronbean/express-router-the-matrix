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
        characters: payload,
        fontFamily: payload,
    };
    const outputs = [
        await buildHtml('the_matrix', { ...options }, { noEscape: true }, false),
        (await request(theMatrixRoute({ compile: { noEscape: true } }), options)).body,
        (await request(theMatrixRoute({ minify: { minifyJS: true, decodeEntities: true } }), options)).body,
    ];

    for (const html of outputs) {
        const document = parse(html);
        const scripts = elements(document, 'script');
        assert.equal(scripts.length, 1);
        assert.equal(elements(document, 'img').length, 0);
        assert.equal(elements(document, 'title')[ 0 ].childNodes[ 0 ].value, title);

        const canvas = { style: {}, getContext: () => ({ setTransform() {} }), addEventListener() {} };
        const canvasStatus = { hidden: true };
        const motionToggle = { addEventListener() {}, hasAttribute: () => false, hidden: false, textContent: '' };
        const sandbox = vm.createContext({
            document: {
                documentElement: { style: {} },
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
        assert.equal(vm.runInContext('chars.join("")', sandbox), payload);
        assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(chars)', sandbox)), Array.from(payload));
    }
});

test('color options accept only three- or six-digit hexadecimal colors', async () => {
    const route = theMatrixRoute();
    const keys = [ 'backgroundColor', 'bg', 'background', 'textColor', 'color', 'womanDressColor', 'womanHairColor', 'womanSkinColor' ];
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
        { fontSize: '1;alert(1)' },
        { fontSize: '0' },
        { interval: 'Infinity' },
        { alpha: '1.1' },
        { womanEnabled: 'maybe' },
        { pageTitle: [ 'a', 'b' ] },
        { pageTitle: 'x'.repeat(4097) },
        { characters: '😀'.repeat(4097) },
        { compile: { noEscape: true } },
        { unexpected: 'value' },
        { toString: 'value' },
    ]) {
        const result = await request(route, query);
        assert.equal(result.status, 400);
        assert.equal(result.body, 'Invalid query parameters');
    }
    assert.equal((await request(route, { characters: '😀'.repeat(4096) })).status, 200);
});

test('invalid constructor and build options are rejected', async (t) => {
    assert.throws(() => theMatrixRoute({ womanDuratonMin: 5 }), /Unsupported option: womanDuratonMin/);
    assert.throws(() => theMatrixRoute({ unexpected: undefined }), /Unsupported option: unexpected/);
    for (const options of [
        { fontSize: 0 },
        { womanEnabled: 'maybe' },
        { womanIntervalMin: 21 },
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
        [ 'fontSize', '1', '512', '0.999', '512.001' ],
        [ 'size', '1', '512', '0.999', '512.001' ],
        [ 'interval', '16', '60000', '15.999', '60000.001' ],
        [ 'womanCooldown', '0', '86400', '-0.001', '86400.001' ],
        [ 'cooldown', '0', '86400', '-0.001', '86400.001' ],
        [ 'womanDurationMin', '0', '86400', '-0.001', '86400.001' ],
        [ 'womanDurationMax', '0', '86400', '-0.001', '86400.001' ],
        [ 'womanIntervalMin', '0', '86400', '-0.001', '86400.001' ],
        [ 'womanIntervalMax', '0', '86400', '-0.001', '86400.001' ],
        [ 'womanShadowBlur', '0', '512', '-0.001', '512.001' ],
        [ 'alpha', '0', '1', '-0.001', '1.001' ],
        [ 'transparency', '0', '1', '-0.001', '1.001' ],
        [ 'womanDressGlowOpacity', '0', '1', '-0.001', '1.001' ],
        [ 'womanHairGlowOpacity', '0', '1', '-0.001', '1.001' ],
        [ 'womanSkinGlowOpacity', '0', '1', '-0.001', '1.001' ],
    ];
    for (const [ key, min, max, below, above ] of cases) {
        const paired = {
            womanDurationMin: { womanDurationMax: '86400' },
            womanDurationMax: { womanDurationMin: '0' },
            womanIntervalMin: { womanIntervalMax: '86400' },
            womanIntervalMax: { womanIntervalMin: '0' },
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
    const route = theMatrixRoute({ womanDurationMin: 4, womanDurationMax: 12, womanIntervalMax: 30 });
    for (const query of [
        { womanDurationMin: '13' },
        { womanDurationMax: '3' },
        { womanIntervalMin: '31' },
        { womanIntervalMax: '9' },
        { womanDurationMin: '8', womanDurationMax: '7' },
        { womanIntervalMin: '30', womanIntervalMax: '29' },
    ]) {
        assert.equal((await request(route, query)).status, 400);
    }
    assert.equal((await request(route, { womanDurationMin: '12', womanDurationMax: '12' })).status, 200);
    assert.equal((await request(route, { womanIntervalMin: '30', womanIntervalMax: '30' })).status, 200);
    assert.equal((await request(theMatrixRoute(), { womanDurationMin: '11' })).status, 400);
    assert.equal((await request(theMatrixRoute(), { womanIntervalMax: '9' })).status, 400);
    await assert.rejects(buildHtml('the_matrix', { womanDurationMin: 11 }), /Timing minimum/);
    assert.throws(() => theMatrixRoute({ womanIntervalMin: 21 }), /Timing minimum/);
});

test('numeric strings are rendered as decimal numbers', async () => {
    const html = await buildHtml('the_matrix', {
        fontSize: '0016',
        interval: '0033',
        womanCooldown: '000.5',
    }, null, false);
    const script = elements(parse(html), 'script')[ 0 ].childNodes[ 0 ].value;
    assert.match(script, /const fontSize = 16;/);
    assert.match(script, /initialDelay: 0\.5,/);
    assert.match(script, /setInterval\(draw, 33\)/);
    new vm.Script(script);
});

test('generation failures end the response with status 500', async (t) => {
    t.mock.method(console, 'error', () => {});
    const result = await request(theMatrixRoute({ minify: { maxInputLength: 1 } }));
    assert.equal(result.status, 500);
    assert.equal(result.body, 'Failed to generate matrix HTML');
});

test('zero values and control visibility are preserved', async () => {
    const html = await buildHtml('the_matrix', {
        alpha: 0,
        womanCooldown: 0,
        womanDurationMin: 0,
        womanIntervalMin: 0,
        womanDressGlowOpacity: 0,
        womanHairGlowOpacity: 0,
        womanSkinGlowOpacity: 0,
        womanShadowBlur: 0,
        womanShowControls: true,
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

    assert.doesNotMatch(await buildHtml('the_matrix', { womanShowControls: 'false' }, null, false), /id="controls"/);
    assert.match(await buildHtml('the_matrix', { showControls: '1' }, null, false), /id="controls"/);
    assert.doesNotMatch(await buildHtml('the_matrix', { womanShowControls: true, womanEnabled: false }, null, false), /id="controls"/);
    const route = theMatrixRoute({ womanShowControls: true });
    assert.match((await request(route)).body, /id=["']?controls/);
    assert.doesNotMatch((await request(route, { showControls: 'false' })).body, /id=["']?controls/);
});
