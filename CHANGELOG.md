# Changelog

Dates below are the dates of the corresponding version commits. Versions without Git tags are included where they appear in `package.json` history.

## 2.0.0 - 2026-12-30

- Moved source files to `src/` and build output to `dist/`; the package entry point now uses the built files.
- Replaced `html-minifier-terser` with `html-minifier` and raised the minimum Node.js version to 22.13.
- Added integration tests, contribution guidance, and a security reporting policy.
- Added CI for Node.js 22.13 and 24.
- Converted the source to TypeScript and added ESM and CommonJS entry points with type declarations.
- Validated and safely encoded request options, isolated options between requests, and returned complete error responses.
- Preserved zero-valued options and fixed the control visibility setting.
- Added Dependabot update tracking for npm dependencies and GitHub Actions.
- Bounded numeric options and cached the default template and most recent eligible route response.
- Cleaned `dist/` before building and limited color options to 3- or 6-digit hex values.
- Reject timing ranges whose minimum exceeds their maximum.
- Verify the installed npm tarball's CommonJS and ESM entry points in CI.
- Initialize the on-page controls from configured timing values and provide separate minimum and maximum sliders.
- Adjust rain columns on viewport resize and keep controls scrollable on short screens.
- Added ESLint checks to the development workflow and CI.
- Pause the animation for reduced-motion preferences and provide a pause/resume control.
- Lint JavaScript embedded in Handlebars templates.
- Preserve supplementary Unicode characters in the rain and pause animation while the tab is hidden.
- Fix the mirrored walking silhouette and preserve grapheme clusters when supported by the browser.
- Reject unsupported constructor options and remove the open-ended TypeScript options index signature.
- Scale the canvas for high-DPI displays and use monotonic animation timing.
- Document Content Security Policy requirements for the generated page.
- Validate build arguments and stage output before replacing the previous build.
- Limit canvas backing-store dimensions and total pixels.
- Validate constructor option values when creating a route.
- Serialize concurrent builds with a lock and bounded wait.
- Exercise browser behavior in Firefox and WebKit as well as Chromium.
- Add explicit recovery for interrupted builds without overwriting existing output or guessing between backups.
- Display a canvas-unavailable status and handle reported context loss and restoration.

## 1.1.4 - 2026-12-03

- Updated dependencies to address a Terser vulnerability.

## 1.1.3 - 2026-11-07

- Added the option for the woman to walk.

## 1.1.2 - 2026-11-07

- Added configuration for the woman's appearance interval and duration, and optional on-page controls.

## 1.1.1 - 2026-11-06

- Added finer control over the woman's appearance.
- Added the option to build HTML without minification.

## 1.1.0 - 2026-11-06

- Added the woman in the red dress.
- Added local HTML build options and an npm publishing workflow.
- Updated dependencies.

## 1.0.7 - 2026-06-16

- Bumped the package version; no other changes were recorded in the commit.

## 1.0.6 - 2026-04-03

- Updated Handlebars.

## 1.0.5 - 2025-09-15

- Corrected module name references.

## 1.0.4 - 2025-04-09

- Fixed passing background color and transparency values to the template.

## 1.0.3 - 2025-04-09

- Passed all options to the template builder.

## 1.0.2 - 2025-04-09

- Fixed passing the `pageTitle` option.

## 1.0.1 - 2025-04-09

- Corrected the usage documentation.

## 1.0.0 - 2025-04-09

- Initial implementation of the configurable Matrix-style Express route.
