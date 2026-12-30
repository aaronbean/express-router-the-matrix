# express-router-the-matrix

An Express route that serves a configurable page of animated falling characters, with an optional woman in red and on-page controls.

## Installation

Requires Node.js 22.13 or later. Install the package alongside Express:

```sh
npm install express express-router-the-matrix
```

## Quick start

```js
const express = require('express');
const { theMatrixRoute } = require('express-router-the-matrix');

const app = express();

app.get('/matrix', theMatrixRoute({
    pageTitle: 'The Matrix',
    textColor: '#0F0',
    womanShowControls: true,
}));

app.listen(3000, () => console.log('Open http://localhost:3000/matrix'));
```

For ESM, replace the first two lines with:

```js
import express from 'express';
import { theMatrixRoute } from 'express-router-the-matrix';
```

TypeScript users can also import the `MatrixOptions` type.

## Configuration

Pass options to `theMatrixRoute(options)`. Unsupported or invalid constructor options throw when the route is created.

### General

| Option | Default | Description |
| --- | --- | --- |
| `backgroundColor` | `'#000'` | Background color. |
| `alpha` | `0.05` | Background fade opacity per frame. |
| `characters` | Katakana, `A–Z`, and `0–9` | Characters used in the rain. |
| `fontFamily` | `'monospace'` | Canvas font family. |
| `fontSize` | `16` | Font size in pixels. |
| `interval` | `33` | Time between frames in milliseconds. |
| `pageTitle` | `'The Matrix'` | Page title. |
| `textColor` | `'#0F0'` | Rain color. |

### Woman in red

Timing values in this table are in seconds.

| Option | Default | Description |
| --- | --- | --- |
| `womanEnabled` | `true` | Show the woman in red. |
| `womanAllowWalking` | `true` | Allow walking appearances. |
| `womanCooldown` | `10` | Minimum delay before the first appearance. |
| `womanIntervalMin` | `10` | Minimum time between appearances. |
| `womanIntervalMax` | `20` | Maximum time between appearances. |
| `womanDurationMin` | `5` | Minimum appearance duration. |
| `womanDurationMax` | `10` | Maximum appearance duration. |
| `womanDressColor` | `'#E60012'` | Dress color. |
| `womanDressGlowOpacity` | `0.6` | Dress glow opacity. |
| `womanHairColor` | `'#F2CA65'` | Hair color. |
| `womanHairGlowOpacity` | `0.4` | Hair glow opacity. |
| `womanSkinColor` | `'#F8CEB0'` | Skin color. |
| `womanSkinGlowOpacity` | `0.2` | Skin glow opacity. |
| `womanShadowBlur` | `8` | Shadow blur for the figure. |
| `womanShowControls` | `false` | Show the on-page controls. |

The optional woman controls require `womanEnabled` to be true. They include a walking toggle and sliders for the minimum and maximum appearance intervals and durations. Interval sliders cover up to 120 seconds and duration sliders up to 30 seconds; each expands to fit a larger configured maximum.

### Validation and aliases

- Colors must be 3- or 6-digit hexadecimal values beginning with `#`.
- Font size must be 1–512 pixels; frame interval, 16–60,000 milliseconds; woman timing values, 0–86,400 seconds; shadow blur, 0–512 pixels; and opacity, 0–1.
- Duration and appearance-interval minimums cannot exceed their maximums, including configured or default values.
- Numeric options accept numbers or numeric strings. Boolean options accept booleans or the strings `'true'`, `'false'`, `'1'`, and `'0'`.

| Option | Aliases |
| --- | --- |
| `backgroundColor` | `bg`, `background` |
| `alpha` | `transparency` |
| `characters` | `chars` |
| `fontFamily` | `font` |
| `fontSize` | `size` |
| `pageTitle` | `title` |
| `textColor` | `color` |
| `womanCooldown` | `cooldown` |
| `womanShowControls` | `showControls` |

### Query parameters

Supported options can be overridden for a single request:

```text
/matrix?textColor=%23f00&womanShowControls=true
```

Unsupported or invalid parameters, repeated values, and values longer than 4,096 Unicode code points receive a **400** response. Generation failures receive a **500** response. The `compile` and `minify` options cannot be set through query parameters.

### Template and minifier options

The constructor also accepts `compile` and `minify` option objects for [Handlebars](https://handlebarsjs.com/api-reference/compilation.html) and [`html-minifier`](https://github.com/kangax/html-minifier#options-quick-reference), respectively. A supplied `minify` object replaces the default minifier options. Template HTML escaping is always enabled, even if `compile.noEscape` is set.

## Rendering and accessibility

- The animation starts paused when reduced motion is requested and pauses if that preference is enabled while running. A pause/resume button is available when reduced motion is requested or the optional controls are enabled; it remains available if the preference changes while paused.
- Animation pauses while the tab is hidden and resumes when visible unless it was already paused.
- Characters are split into grapheme clusters when the browser supports `Intl.Segmenter`, preserving combined emoji and accented characters. Older browsers fall back to Unicode code points.
- The canvas backing store is limited to 8,192 pixels per dimension and 16,777,216 pixels total. Resolution is reduced on very large or high-DPI displays to stay within those limits.
- If a 2D canvas is unavailable, the page displays a status message and disables animation controls. Where the browser reports context loss and restoration, the animation pauses and resumes according to the visitor's previous choice.

## Content Security Policy

The generated page contains an inline script and style block; enabling controls adds a style attribute. A CSP must permit these under the applicable `script-src`/`script-src-elem` and `style-src`/`style-src-elem`/`style-src-attr` directives or the page may not work correctly. The route does not provide nonces or external assets.

CSP hashes must match the generated content, which can change with options, query parameters, and minification; style attributes require separate consideration from style blocks. Configure the policy appropriate for your application rather than weakening it globally.

## Development

Source files are in `src/`. Run `npm run build` to generate the distributable package and `dist/the_matrix.html`. The build stages clean output before replacing `dist/` and attempts to restore the previous output if replacement fails.

Build options use `--name value` or `--name=value`, for example:

```sh
npm run build -- --pageTitle "The Matrix"
```

Each option requires a nonempty value. Duplicate options, unexpected arguments, and the object-valued `compile` and `minify` options are rejected.

<details>
<summary>Build locking and recovery</summary>

Concurrent builds wait up to 60 seconds for `.matrix-build.lock`. If a build is forcibly interrupted, verify that no build is running before removing a leftover lock file. A staged `previous-dist` directory may contain recoverable output if interruption occurred during replacement.

If `dist/` is missing and exactly one staged backup exists, run `npm run build -- --recover` after removing any verified-stale lock. Recovery never overwrites an existing `dist/`; if multiple backups exist, inspect them and recover manually. A normal build refuses to replace a missing `dist/` while backups are present.

</details>

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development and test workflow.

## Project information

- [Changelog](CHANGELOG.md)
- [Security policy and known advisories](SECURITY.md)
- [License](LICENSE.md)
