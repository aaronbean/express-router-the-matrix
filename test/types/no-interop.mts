import matrix, { theMatrixRoute, type MatrixOptions } from 'express-router-the-matrix';

const options: MatrixOptions = { pageTitle: 'No interop' };
theMatrixRoute(options);
matrix.theMatrixRoute(options);
