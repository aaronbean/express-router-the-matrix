import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const example = require.resolve('express-router-the-matrix/silhouette_example.png');
assert.equal(fileURLToPath(import.meta.resolve('express-router-the-matrix/silhouette_example.png')), example);
assert.ok(fs.readFileSync(example).subarray(0, 8).equals(Buffer.from([ 137, 80, 78, 71, 13, 10, 26, 10 ])));

for (const [ label, route ] of [ [ 'CJS', cjs.theMatrixRoute ], [ 'ESM', theMatrixRoute ] ]) {
    let result;
    await route({ pageTitle: label, silhouetteImage: example })({ query: {} }, {
        status(code) { throw new Error(`Unexpected status: ${ code }`); },
        send(html) { result = html; },
    });
    assert.match(result, new RegExp(`<title>${ label }</title>`));
    assert.match(result, /data:image\/png;base64,/);
}
console.log('Installed package works with CJS and ESM');
