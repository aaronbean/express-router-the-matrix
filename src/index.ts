// Copyright (c) 2025-2026 by Aaron Bean. 

import { buildHtml } from './lib/matrix.js';
import { InvalidOptionError, loadSilhouetteImage, mergeMatrixOptions, validateMatrixOptions } from './lib/options.js';
import type { MatrixOptions, MatrixRequest, MatrixResponse } from './types.js';

export type { MatrixOptions, MatrixRequest, MatrixResponse } from './types.js';

const THE_MATRIX_TEMPLATE = 'the_matrix';

async function buildMatrixHtml(options: MatrixOptions | null) {
    options = options || { };
    return buildHtml(THE_MATRIX_TEMPLATE, options, options.compile, true, options.minify);
}

export function theMatrixRoute(options: MatrixOptions | null = null) {
    if (options !== null) validateMatrixOptions(options);
    const image = loadSilhouetteImage(options?.silhouetteImage);
    let cached: { key: string; html: string } | null = null;
    return async function (req: MatrixRequest, res: MatrixResponse): Promise<unknown> {
        try {
            try {
                validateMatrixOptions(req.query, true);
            } catch (error) {
                if (!(error instanceof InvalidOptionError)) throw error;
                res.status(400);
                return res.send('Invalid query parameters');
            }
            const requestOptions = mergeMatrixOptions(options, req.query);
            requestOptions.silhouetteImage = image;
            try {
                validateMatrixOptions(requestOptions);
            } catch (error) {
                if (!(error instanceof InvalidOptionError)) throw error;
                validateMatrixOptions(options || {});
                res.status(400);
                return res.send('Invalid query parameters');
            }
            const cacheOptions = { ...requestOptions };
            delete cacheOptions.silhouetteImage;
            const cacheable = Object.values(cacheOptions).every((value) =>
                value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean');
            const key = cacheable ? JSON.stringify(cacheOptions) : null;
            if (key !== null && cached?.key === key) return res.send(cached.html);
            const html = await buildMatrixHtml(requestOptions);
            if (!html) throw new Error('Failed to generate matrix HTML');
            if (key !== null) cached = { key, html };
            return res.send(html);
        } catch (error) {
            console.error('Error generating matrix HTML', error);
            res.status(500);
            return res.send('Failed to generate matrix HTML');
        }
    }
}
