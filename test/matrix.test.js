const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');

const { theMatrixRoute } = require('express-router-the-matrix');
const { buildHtml } = require('../dist/lib/matrix');

test('route renders minified HTML with valid JavaScript', async () => {
    const options = { pageTitle: 'Test Matrix' };
    const unminified = await buildHtml('the_matrix', { ...options }, null, false);
    let rendered;
    await theMatrixRoute(options)({ query: {} }, {
        status(code) { throw new Error(`Unexpected status: ${ code }`); },
        send(html) { rendered = html; },
    });

    assert.match(rendered, /<title>Test Matrix<\/title>/);
    assert.match(rendered, /<style/);
    assert.ok(rendered.length < unminified.length);
    const script = rendered.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(script);
    new vm.Script(script[ 1 ]);
});

test('custom minifier options remain supported', async () => {
    const html = await buildHtml('the_matrix', { pageTitle: 'Custom' }, null, true, { collapseWhitespace: true });
    assert.match(html, /<title>Custom<\/title>/);
});
