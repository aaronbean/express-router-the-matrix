import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import esm, { theMatrixRoute } from 'express-router-the-matrix';

const require = createRequire(import.meta.url);
const cjs = require('express-router-the-matrix');
assert.equal(path.basename(require.resolve('express-router-the-matrix')), 'index.js');
assert.equal(path.basename(fileURLToPath(import.meta.resolve('express-router-the-matrix'))), 'index.mjs');
assert.equal(esm, cjs);
assert.equal(theMatrixRoute, cjs.theMatrixRoute);

for (const [ label, route ] of [ [ 'CJS', cjs.theMatrixRoute ], [ 'ESM', theMatrixRoute ] ]) {
    let result;
    await route({ pageTitle: label })({ query: {} }, {
        status(code) { throw new Error(`Unexpected status: ${ code }`); },
        send(html) { result = html; },
    });
    assert.match(result, new RegExp(`<title>${ label }</title>`));
}
console.log('Installed package works with CJS and ESM');
