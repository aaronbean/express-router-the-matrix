import express from 'express';
import { theMatrixRoute, type MatrixOptions } from 'express-router-the-matrix';

const options: MatrixOptions = { pageTitle: 'CommonJS', fontSize: 16, minify: { collapseWhitespace: true } };
express().get('/matrix', theMatrixRoute(options));

// @ts-expect-error fontSize must be a number or string
const invalid: MatrixOptions = { fontSize: false };
void invalid;

// @ts-expect-error unknown option names are rejected
const typo: MatrixOptions = { womanDuratonMin: 5 };
void typo;
