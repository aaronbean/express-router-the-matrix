import express from 'express';
import { theMatrixRoute, type MatrixOptions } from 'express-router-the-matrix';

const options: MatrixOptions = { pageTitle: 'CommonJS', rainFontSize: 16, minify: { minify_css: true, minify_js: true } };
express().get('/matrix', theMatrixRoute(options));
theMatrixRoute({ silhouetteImage: 'silhouette.png' });
theMatrixRoute({ silhouetteImage: Buffer.alloc(0) });
theMatrixRoute({ silhouetteEnabled: true, womanEnabled: false, showControls: true, silhouetteCooldown: 1 });
theMatrixRoute({
    rainText: 'NEO',
    rainColor: '#f00',
    addKatakanaRain: true,
    rainAlpha: 0.05,
    rainFontFamily: 'monospace',
    rainFontSize: 16,
    enableControls: false,
});
theMatrixRoute({ rainInterval: 33 });

// @ts-expect-error Katakana and provided text both use rainColor
theMatrixRoute({ katakanaRainColor: '#0f0' });

// @ts-expect-error interval has been renamed to rainInterval
theMatrixRoute({ interval: 33 });

// @ts-expect-error textColor has been renamed to rainColor
theMatrixRoute({ textColor: '#f00' });

// @ts-expect-error shared options no longer have a woman prefix
theMatrixRoute({ womanDurationMin: 1 });

// @ts-expect-error image has been renamed to silhouetteImage
theMatrixRoute({ image: 'silhouette.png' });

// @ts-expect-error image must be a PNG path or Buffer
theMatrixRoute({ silhouetteImage: new Uint8Array(8) });

// @ts-expect-error rainFontSize must be a number or string
const invalid: MatrixOptions = { rainFontSize: false };
void invalid;

// @ts-expect-error unknown option names are rejected
const typo: MatrixOptions = { womanDuratonMin: 5 };
void typo;

// @ts-expect-error legacy minifier option names are not supported
const legacyMinifier: MatrixOptions = { minify: { minifyJS: true } };
void legacyMinifier;
