const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { theMatrixRoute } = require('express-router-the-matrix');
const png = require('./fixtures/silhouette-png');

test('repeated options reuse output while changed options are rendered', async (t) => {
    const readFileSync = fs.readFileSync;
    let templateReads = 0;
    t.mock.method(fs, 'readFileSync', function (...args) {
        if (String(args[ 0 ]).endsWith('the_matrix.hbs')) templateReads++;
        return readFileSync.apply(this, args);
    });

    const stringify = JSON.stringify;
    let renders = 0;
    t.mock.method(JSON, 'stringify', function (...args) {
        if (args[ 0 ] === 'CACHE_SENTINEL') renders++;
        return stringify.apply(this, args);
    });

    const options = { rainText: 'CACHE_SENTINEL', pageTitle: 'First' };
    const route = theMatrixRoute(options);
    let body;
    const res = {
        status(code) { throw new Error(`Unexpected status ${ code }`); },
        send(html) { body = html; },
    };
    await route({ query: {} }, res);
    assert.match(body, /<title>First<\/title>/);
    assert.equal(renders, 1);
    await route({ query: {} }, res);
    assert.equal(renders, 1);
    options.pageTitle = 'Second';
    await route({ query: {} }, res);
    assert.match(body, /<title>Second<\/title>/);
    assert.equal(renders, 2);
    assert.equal(templateReads, 1);

    const customRoute = theMatrixRoute({ rainText: 'CACHE_SENTINEL', compile: { noEscape: false } });
    await customRoute({ query: {} }, res);
    await customRoute({ query: {} }, res);
    assert.equal(renders, 4);
    assert.equal(templateReads, 3);
});

test('embedded PNG images do not prevent response caching', async (t) => {
    const stringify = JSON.stringify;
    let renders = 0;
    t.mock.method(JSON, 'stringify', function (...args) {
        if (args[ 0 ] === 'PNG_CACHE_SENTINEL') renders++;
        return stringify.apply(this, args);
    });
    const options = { silhouetteImage: png, rainText: 'PNG_CACHE_SENTINEL' };
    const route = theMatrixRoute(options);
    const response = { status(code) { throw new Error(`Unexpected status ${ code }`); }, send() {} };
    await route({ query: {} }, response);
    await route({ query: {} }, response);
    assert.equal(renders, 1);
    options.pageTitle = 'Configured title';
    await route({ query: {} }, response);
    assert.equal(renders, 2);
    await route({ query: { pageTitle: 'Different' } }, response);
    assert.equal(renders, 3);
});
