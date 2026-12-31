import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import express from 'express';
import matrix, { theMatrixRoute } from 'express-router-the-matrix';

const require = createRequire(import.meta.url);

test('ESM and CommonJS entry points work with Express', async () => {
    assert.equal(matrix, require('express-router-the-matrix'));
    assert.equal(theMatrixRoute, matrix.theMatrixRoute);

    const app = express();
    app.get('/matrix', theMatrixRoute({ pageTitle: 'ESM Matrix' }));
    const server = app.listen(0, '127.0.0.1');
    try {
        await new Promise((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });
        const address = server.address();
        const response = await fetch(`http://127.0.0.1:${ address.port }/matrix`);
        assert.equal(response.status, 200);
        assert.match(await response.text(), /<title>ESM Matrix<\/title>/);
        const invalid = await fetch(`http://127.0.0.1:${ address.port }/matrix?rainFontSize=0`);
        assert.equal(invalid.status, 400);
        assert.equal(await invalid.text(), 'Invalid query parameters');
    } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
});
