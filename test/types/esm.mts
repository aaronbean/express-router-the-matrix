import express from 'express';
import matrix, { theMatrixRoute, type MatrixOptions } from 'express-router-the-matrix';

const options: MatrixOptions = { pageTitle: 'ESM', womanEnabled: true, compile: { noEscape: false } };
express().get('/matrix', theMatrixRoute(options));
express().get('/default', matrix.theMatrixRoute(options));

// @ts-expect-error pageTitle must be a string
const invalid: MatrixOptions = { pageTitle: 123 };
void invalid;

// @ts-expect-error unknown option names are rejected
theMatrixRoute({ womanDuratonMin: 5 });
