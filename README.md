# express-router-the-matrix

Matrix-style rain for Express or standalone HTML, with optional silhouettes and live controls.

## Installation

Requires Node.js 22.13 or later. Install the package alongside Express:

```sh
npm install express express-router-the-matrix
```

The native minifier supports Windows x64 and Linux/macOS x64 and ARM64. Keep npm optional dependencies enabled so its platform-specific prebuilt binary is installed.

For upgrades from 1.x, see [MIGRATING.md](MIGRATING.md).

## Quick start

```js
const express = require('express');
const { theMatrixRoute } = require('express-router-the-matrix');

const app = express();

app.get('/matrix', theMatrixRoute({
    rainText: 'NEO',
    womanEnabled: true,
    showControls: true,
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

Pass options to `theMatrixRoute(options)`.

### General

| Option | Default | Description |
| --- | --- | --- |
| `backgroundColor` | `'#000'` | Background color. |
| `pageTitle` | `'The Matrix'` | Page title. |
| `showControls` | `false` | Initially show MATRIX CONTROLS. |
| `enableControls` | `true` | Allow controls; `false` hides all controls and disables reveal gestures. |

### Rain

| Option | Default | Description |
| --- | --- | --- |
| `rainAlpha` | `0.05` | Rain and silhouette trail fade opacity per frame. |
| `rainText` | `A–Z` and `0–9` | Ordered text, randomly positioned within the repeating rain sequence when Katakana is enabled. |
| `addKatakanaRain` | `true` | Add randomly ordered Katakana, three times the text's visible-character count. |
| `rainColor` | `'#0F0'` | Color of all rain text, including generated Katakana. |
| `rainFontFamily` | `'monospace'` | Canvas font family. |
| `rainFontSize` | `16` | Rain font size in pixels. |
| `rainInterval` | `33` | Time between rain frames in milliseconds; allowed range is 16–60,000. |

Each column independently regenerates its Katakana and text placement when it returns to the top. `rainText` stays ordered within the circular string, including across its boundary: `NEO` may appear as `EO`, then Katakana, then `N`. Falls start at the string's beginning; text is not forced to the top of the viewport.

Katakana count is three times the text's grapheme count, so combined emoji and accented characters count once. Set `addKatakanaRain: false` to repeat only the text. All rain uses `rainColor`, with silhouette colors taking precedence; glyphs are centered within their columns.

### Silhouettes

Timing values in this table are in seconds.

| Option | Default | Description |
| --- | --- | --- |
| `silhouetteEnabled` | `true` | Enable silhouettes, whether predefined or supplied as a PNG. |
| `silhouetteImage` | none | PNG file path or Buffer; takes precedence over the predefined woman. Constructor/build only. |
| `silhouetteCooldown` | `10` | Minimum delay before the first appearance. |
| `silhouetteIntervalMin` | `10` | Minimum time between appearances. |
| `silhouetteIntervalMax` | `20` | Maximum time between appearances. |
| `silhouetteDurationMin` | `5` | Minimum appearance duration. |
| `silhouetteDurationMax` | `10` | Maximum appearance duration. |
| `silhouetteShadowBlur` | `8` | Shadow blur for the figure. |

Rain and silhouettes are drawn on the same canvas. Silhouette colors and glow fade with the rain trails after an appearance ends. `rainAlpha` controls trail fading; `rainAlpha: 0` preserves previous pixels indefinitely, including silhouette trails.

### Predefined woman in red

The predefined woman is **disabled by default**. Set `womanEnabled: true` to display her when no PNG is supplied. These options apply only to her:

| Option | Default | Description |
| --- | --- | --- |
| `womanEnabled` | `false` | Use the predefined woman when no PNG is supplied. Does not disable a supplied PNG. |
| `womanAllowWalking` | `true` | Allow walking appearances. PNG silhouettes never walk or move. |
| `womanDressColor` | `'#E60012'` | Dress color. |
| `womanDressGlowOpacity` | `0.6` | Dress glow opacity. |
| `womanHairColor` | `'#F2CA65'` | Hair color. |
| `womanHairGlowOpacity` | `0.4` | Hair glow opacity. |
| `womanSkinColor` | `'#F8CEB0'` | Skin color. |
| `womanSkinGlowOpacity` | `0.2` | Skin glow opacity. |

### Validation and aliases

Unsupported or invalid constructor options throw when the route is created.

- Colors must be 3- or 6-digit hexadecimal values beginning with `#`.
- Font size must be 1–512 pixels; frame interval, 16–60,000 milliseconds; silhouette timing values, 0–86,400 seconds; shadow blur, 0–512 pixels; and opacity, 0–1.
- Duration and appearance-interval minimums cannot exceed their maximums, including configured or default values.
- Numeric options accept numbers or numeric strings. Boolean options accept booleans or the strings `'true'`, `'false'`, `'1'`, and `'0'`.

| Option | Aliases |
| --- | --- |
| `backgroundColor` | `bg`, `background` |
| `rainAlpha` | `transparency` |
| `rainText` | `chars` |
| `rainFontFamily` | `font` |
| `rainFontSize` | `size` |
| `pageTitle` | `title` |
| `rainColor` | `color` |
| `silhouetteCooldown` | `cooldown` |

### Query parameters

Supported options can be overridden for a single request:

```text
/matrix?rainText=NEO&rainColor=%23f00&rainInterval=33&showControls=true
```

Unsupported or invalid parameters, repeated values, and values longer than 4,096 Unicode code points receive a **400** response. Generation failures receive a **500** response. Query parameters cannot set `silhouetteImage`, `compile`, or `minify`.

## Controls

**Double-click or double-tap outside the panel** to toggle MATRIX CONTROLS, or dismiss it with the upper-right close button. These actions do not change animation state. Gestures on controls, buttons, inputs, and links are ignored.

| Control | Behavior |
| --- | --- |
| Pause/resume | Matching pause/play icons; a standalone button remains available when paused. |
| Rain text | **Apply** or **Enter** updates the current page; empty text is rejected. |
| Rain interval | Whole-millisecond edits, normally 16–1,000 ms; expands for larger configured values. |
| Rain font size | Whole-pixel edits, 1–512 px; preserves column progress. |
| SILHOUETTE | Separate interval/duration minimums and maximums, edited in 0.1-second increments; shown only for an enabled silhouette. |
| THE WOMAN IN THE RED DRESS | Walking toggle; shown only for the selected predefined woman. |

Text edits regenerate every column's string; existing trails continue fading. Pausing or resizing preserves existing strings. Rain controls preserve paused/running state and silhouette timing; text and font edits do not replace the animation timer.

Silhouette interval/duration sliders cover 120/30 seconds and expand for larger configured maximums. Untouched settings retain their precision, and minimums and maximums constrain each other.

Set **`enableControls: false`** to suppress all controls, including the standalone button and reveal gestures. `showControls` sets only the panel's initial visibility.

## Custom PNG silhouette

Supply a PNG path or Buffer to render an image-shaped silhouette using the falling characters. PNGs take precedence over the predefined woman and remain stationary.

```js
app.get('/matrix', theMatrixRoute({
    silhouetteImage: require.resolve('express-router-the-matrix/silhouette_example.png'),
    showControls: true,
}));

// A custom image:
app.get('/logo', theMatrixRoute({
    silhouetteImage: require('node:fs').readFileSync('assets/logo.png'),
}));
```

For ESM, resolve the packaged example with:

```js
import { fileURLToPath } from 'node:url';

const examplePng = fileURLToPath(import.meta.resolve(
    'express-router-the-matrix/silhouette_example.png',
));
app.get('/matrix', theMatrixRoute({ silhouetteImage: examplePng }));
```

Paths are relative to the application's working directory. The route snapshots the image when created; later file or Buffer changes do not affect it. PNG data is embedded, increasing HTML size but requiring no separate image request. `silhouetteEnabled: false` disables the silhouette and omits the image.

<details>
<summary>PNG rendering and limits</summary>

PNG colors and alpha values color the characters; transparent pixels leave the rain unchanged. Images retain their aspect ratio and are sampled within 240 by 400 pixels before scaling. Shared silhouette timing and shadow settings apply.

File-read errors, invalid headers, zero dimensions, dimensions above 8,192 pixels, or more than 16,777,216 decoded pixels throw. Browser decoding failures display a status message and disable the silhouette while leaving the rain running.

</details>

## Standalone HTML

From a source checkout, build a self-contained, minified `dist/the_matrix.html`:

```sh
npm run build -- --pageTitle "The Matrix"

# With the packaged PNG:
npm run build -- --silhouetteImage "src/lib/silhouette_example.png"
```

Options accept `--name value` or `--name=value` and require nonempty values. Duplicate options, unexpected arguments, and object-valued `compile`/`minify` options are rejected. The build also copies the example PNG to `dist/silhouette_example.png`.

## Minification

Express responses and standalone builds share the same minification pipeline: [Terser](https://terser.org/) compacts inline JavaScript, then [`@minify-html/node`](https://github.com/wilsonzlin/minify-html#nodejs) minifies HTML and CSS, including style attributes.

A constructor `minify` object replaces the defaults. **CSS minification is mandatory**, even with `minify_css: false`; omitted native settings otherwise default to `false`. For example, `minify: { minify_js: false }` leaves JavaScript unchanged while minifying HTML and CSS.

<details>
<summary>Template and minifier settings</summary>

Default settings are `minify_css: true`, `minify_js: true`, `keep_closing_tags: true`, and `keep_html_and_head_opening_tags: true`. Terser removes JavaScript comments while preserving top-level binding names. `keep_comments: true` retains HTML comments, not JavaScript comments when JS minification is enabled.

The `compile` object accepts [Handlebars compilation options](https://handlebarsjs.com/api-reference/compilation.html). HTML escaping is always enabled, even with `compile.noEscape: true`.

</details>

## Rendering and accessibility

- The animation starts paused when reduced motion is requested and pauses if that preference is enabled while running.
- Animation pauses while the tab is hidden and resumes when visible unless it was already paused.
- Characters are split into grapheme clusters when the browser supports `Intl.Segmenter`, preserving combined emoji and accented characters. Older browsers fall back to Unicode code points.
- The canvas backing store is limited to 8,192 pixels per dimension and 16,777,216 pixels total. Resolution is reduced on very large or high-DPI displays to stay within those limits.
- If a 2D canvas is unavailable, the page displays a status message and disables animation controls. Where the browser reports context loss and restoration, the animation pauses and resumes according to the visitor's previous choice.

## Content Security Policy

The generated page contains an inline script and style block. The predefined woman's controls also contain a style attribute, even when initially hidden. A CSP must permit these under the applicable `script-src`/`script-src-elem` and `style-src`/`style-src-elem`/`style-src-attr` directives or the page may not work correctly. The route does not provide nonces or external assets.

Custom PNG silhouettes additionally require `img-src` to permit `data:` images.

CSP hashes must match the generated content, which can change with options, query parameters, and minification; style attributes require separate consideration from style blocks. Configure the policy appropriate for your application rather than weakening it globally.

## Development

Source files are in `src/`. `npm run build` generates the distributable package and standalone HTML. The build stages clean output before replacing `dist/` and attempts to restore the previous output if replacement fails. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development and test workflow.

<details>
<summary>Build locking and recovery</summary>

Concurrent builds wait up to 60 seconds for `.matrix-build.lock`. If a build is forcibly interrupted, verify that no build is running before removing a leftover lock file. A staged `previous-dist` directory may contain recoverable output if interruption occurred during replacement.

If `dist/` is missing and exactly one staged backup exists, run `npm run build -- --recover` after removing any verified-stale lock. Recovery never overwrites an existing `dist/`; if multiple backups exist, inspect them and recover manually. A normal build refuses to replace a missing `dist/` while backups are present.

</details>

## Project information

- [Changelog](CHANGELOG.md)
- [Security policy and known advisories](SECURITY.md)
- [License](LICENSE.md)
