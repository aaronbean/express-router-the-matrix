# Security Policy

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues or pull requests. Report them privately using [GitHub's vulnerability reporting](https://github.com/aaronbean/express-router-the-matrix/security/advisories/new), if available, or email the maintainer at aaron.bean@gmail.com.

Include the affected version, a description of the issue, steps to reproduce it, and any relevant impact or mitigation. Please allow time for investigation and a fix before disclosing details publicly.

## Known dependency advisories

As of 2026-12-30, `npm audit --omit=dev` reports five affected packages through `html-minifier` and `svgo`, including two high-severity findings. The current `svgo` release requires affected major versions of `css-select` and `css-what`; no compatible upstream fix is available. Dependabot tracks dependency updates. Check `npm audit` for current details.
