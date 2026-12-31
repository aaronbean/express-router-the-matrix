# Security Policy

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues or pull requests. Report them privately using [GitHub's vulnerability reporting](https://github.com/aaronbean/express-router-the-matrix/security/advisories/new), if available, or email the maintainer at aaron.bean@gmail.com.

Include the affected version, a description of the issue, steps to reproduce it, and any relevant impact or mitigation. Please allow time for investigation and a fix before disclosing details publicly.

## Known dependency advisories

As of 2026-12-31, `npm audit --omit=dev` reports no known advisories after replacing `html-minifier` with `@minify-html/node` and Terser. npm audit does not assess the native binary's embedded dependencies. Dependabot tracks dependency updates. Check `npm audit` for current details.
