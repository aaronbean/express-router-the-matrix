# Migrating from version 1 to version 2

This guide targets **2.1.0** when upgrading from **1.x**. Version 2.0 introduced the new package layout, TypeScript declarations, and strict validation. The silhouette option renames, PNG support, control reveal gestures, and native minification described below are changes in 2.1.

## 1. Update Node.js and your dependency

Use **Node.js 22.13 or later**, then update your application:

```sh
npm install express-router-the-matrix@^2.1.0
```

Version 2.1 uses a native HTML/CSS minifier. Supported platforms are Windows x64 and Linux/macOS x64 and ARM64. Keep npm optional dependencies enabled so the platform-specific binary is installed; do not install with `--omit=optional`.

Restart your application after updating its dependency.

## 2. Use the public package entry point

The existing CommonJS import still works:

```js
const { theMatrixRoute } = require('express-router-the-matrix');
```

ESM and TypeScript are now supported directly:

```js
import { theMatrixRoute, type MatrixOptions } from 'express-router-the-matrix';
```

In plain JavaScript, omit `type MatrixOptions`.

Replace deep imports such as `express-router-the-matrix/index.js` or `express-router-the-matrix/lib/matrix` with the public entry point. Package exports do not expose those internal paths. There is no public replacement for the internal `buildHtml` helper.

The package entry point now resolves to generated files in `dist/`; application code should not depend on its physical location or import source files.

## 3. Rename rendering and shared silhouette options

Update constructor options, bookmarked URLs, query strings, and source-checkout build arguments:

| Version 1 option | Version 2.1 option |
| --- | --- |
| `textColor` | `rainColor` |
| `characters` | `rainText` |
| `alpha` | `rainAlpha` |
| `fontFamily` | `rainFontFamily` |
| `fontSize` | `rainFontSize` |
| `interval` | `rainInterval` |
| `womanCooldown` | `silhouetteCooldown` |
| `womanDurationMin` | `silhouetteDurationMin` |
| `womanDurationMax` | `silhouetteDurationMax` |
| `womanIntervalMin` | `silhouetteIntervalMin` |
| `womanIntervalMax` | `silhouetteIntervalMax` |
| `womanShadowBlur` | `silhouetteShadowBlur` |
| `womanShowControls` | `showControls` |

**The old names are rejected, not accepted as aliases.** If upgrading only to 2.0.0, retain the old names; this rename applies to 2.1.

Before:

```js
app.get('/matrix', theMatrixRoute({
    textColor: '#0F0',
    characters: 'NEO',
    interval: 33,
    womanCooldown: 3,
    womanDurationMin: 5,
    womanDurationMax: 10,
    womanShowControls: true,
}));
```

After:

```js
app.get('/matrix', theMatrixRoute({
    rainColor: '#0F0',
    rainText: 'NEO',
    addKatakanaRain: false,
    rainInterval: 33,
    silhouetteCooldown: 3,
    silhouetteDurationMin: 5,
    silhouetteDurationMax: 10,
    showControls: true,
    womanEnabled: true,
}));
```

For example, change `/matrix?womanDurationMax=15` to `/matrix?silhouetteDurationMax=15`. `cooldown` remains an alias for `silhouetteCooldown`; `showControls` is now a general option rather than an alias.

Woman-specific options retain their names: `womanEnabled`, `womanAllowWalking`, `womanDressColor`, `womanHairColor`, `womanSkinColor`, and the corresponding glow-opacity options.

The shorthand aliases `color`, `chars`, `transparency`, `font`, and `size` now map to `rainColor`, `rainText`, `rainAlpha`, `rainFontFamily`, and `rainFontSize`. Intermediate names `characterColor`, `addKatakana`, and `silhouetteShowControls` are also rejected; replace them with `rainColor`, `addKatakanaRain`, and `showControls`. `katakanaColor` and `katakanaRainColor` are unsupported; all rain text uses `rainColor`.

`rainInterval` remains a frame interval in milliseconds (16–60,000), not the seconds between silhouette appearances. Live rain-text, interval, and font-size controls preserve paused state and silhouette timing. Apply edited rain text with **Apply** or **Enter**; empty text is rejected and changes affect only the current page.

`addKatakanaRain` defaults to `true`: each column adds independently randomized Katakana, three times the text's grapheme count, and regenerates its string whenever it returns to the top. Pausing or resizing preserves existing strings; applying edited rain text regenerates all columns. Set `addKatakanaRain: false` to retain the old custom-character set. The default text is now `A–Z` and `0–9`. `rainColor` colors both the generated Katakana and provided/default text.

Text is now emitted in circular order in each column, not shuffled one character at a time. With Katakana enabled, its position in the combined repeating sequence is random and may cross the sequence boundary without changing the provided order. New falls start at the string's beginning, which may contain Katakana or the tail of `rainText`; the text is not forced to the top of the viewport. Glyphs are centered horizontally in their columns. Rain and silhouettes share a canvas, with silhouette colors and glow fading alongside the rain trails according to `rainAlpha`.

The predefined woman is now **disabled by default**. Set `womanEnabled: true` to retain the version 1 behavior when no PNG is supplied. `womanEnabled: false` disables only that predefined silhouette; use **`silhouetteEnabled: false` to disable all silhouettes**, including PNGs.

### Optional PNG silhouettes

PNG input is new. Supply `silhouetteImage`, not `image`, as a local PNG path or Node.js Buffer:

```js
app.get('/matrix', theMatrixRoute({
    silhouetteImage: require.resolve('express-router-the-matrix/silhouette_example.png'),
    showControls: true,
}));
```

A supplied PNG takes precedence even when `womanEnabled` is false. PNG silhouettes remain stationary; only the predefined woman supports walking. The walking checkbox is omitted for PNGs.

The route snapshots PNG data when created and embeds it in the HTML. Later file or Buffer changes do not affect that route. Image paths cannot be supplied through query parameters. See [README.md](README.md#custom-png-silhouette) for limits and ESM examples.

## 4. Fix inputs that strict validation now rejects

Version 1 accepted or ignored inputs that version 2 rejects. Remove unsupported properties from the options object, including application metadata.

| Input | Accepted values |
| --- | --- |
| Colors | `#` followed by exactly 3 or 6 hexadecimal digits; not named colors, `rgb()`, or alpha hex colors. |
| Font size | 1-512 pixels. |
| Frame interval | 16-60,000 milliseconds. |
| Silhouette timing | 0-86,400 seconds. |
| Shadow blur | 0-512 pixels. |
| Opacity | 0-1. |
| Boolean options | Booleans or strings `'true'`, `'false'`, `'1'`, `'0'`; not numeric `1` or `0`. |
| Numeric options | Finite numbers or numeric strings. |

Duration and appearance-interval minimums must not exceed their maximums, including default values. For example, setting `silhouetteDurationMin: 15` also requires `silhouetteDurationMax` to be at least 15.

Zero-valued opacity, timing, and shadow-blur options are now honored rather than replaced with defaults. If you previously used zero as a placeholder for "use the default," omit that property instead.

Invalid constructor options throw when the route is created. Unsupported or invalid query parameters, repeated values, and query values longer than 4,096 Unicode code points receive **400** responses. Generation failures receive a complete **500** response instead of the old failure path that set 404.

Query overrides apply only to their request and do not mutate configured options or become defaults for later requests. Do not rely on the request-to-request option persistence present in version 1.

`compile`, `minify`, and `silhouetteImage` are constructor-only options and cannot be supplied through query parameters.

## 5. Replace custom minifier options

Version 1 used `html-minifier-terser`; version 2.0 used `html-minifier`. Version 2.1 uses **`@minify-html/node` for HTML/CSS and Terser for JavaScript**. Old minifier option names and custom CSS/JavaScript callbacks are not supported.

For full default minification, omit `minify` entirely. If you customize it:

| Old setting | Version 2.1 behavior or replacement |
| --- | --- |
| `minifyJS: true` | `minify_js: true` |
| `minifyJS: false` | `minify_js: false` |
| `minifyCSS` | CSS minification is mandatory; `minify_css: false` does not disable it. |
| `removeComments: false` | `keep_comments: true` retains HTML comments only. |
| `collapseWhitespace` | HTML whitespace minification is built in. |
| `removeOptionalTags: false` | Use `keep_closing_tags: true` and `keep_html_and_head_opening_tags: true` to retain those tags. |

For example:

```js
theMatrixRoute({
    minify: {
        minify_js: true,
        keep_closing_tags: true,
        keep_html_and_head_opening_tags: true,
    },
});
```

A custom object replaces the defaults except for mandatory CSS minification. Omitted JavaScript settings default to false: **`minify: {}` leaves JavaScript unminified**. When enabled, Terser removes JavaScript comments and compacts the script. Settings such as `decodeEntities`, `maxInputLength`, and minifier-specific option objects have no equivalent.

Template HTML escaping is always enabled. `compile.noEscape: true` no longer permits HTML injection into titles or other escaped template values; pass plain text rather than HTML markup.

## 6. Update standalone build and deployment paths

For a source checkout, `npm run build` now compiles TypeScript and writes:

| Old location | New location |
| --- | --- |
| `output/the_matrix.html` | `dist/the_matrix.html` |
| Root `index.js` and `lib/` implementation | Generated implementation in `dist/`; editable source in `src/`. |

Update scripts that copy or deploy the standalone HTML. It is now minified, unlike the version 1 standalone build.

Build options require nonempty values and accept `--name value` or `--name=value`:

```sh
npm run build -- --pageTitle "The Matrix" --showControls true
```

Duplicate options, unknown options, unexpected arguments, and the object-valued `compile` and `minify` options are rejected. There is no CLI switch to disable minification.

The installed npm package contains built output, not the old distributed build scripts. Run the build from a source checkout rather than invoking `node_modules` internal scripts. For build locking and recovery, see [README.md](README.md#development).

## 7. Review browser behavior and CSP

Double-clicking or double-tapping outside the controls toggles the panel open or closed without changing animation state. Gestures on the controls or other interactive elements do not toggle it. `showControls: false` is an initial visibility setting. To permanently suppress the panel and standalone pause/resume button, use **`enableControls: false`**. Reduced-motion preferences still apply. Controls remain in the DOM while hidden, so update integrations that assumed they were absent.

The panel is named **MATRIX CONTROLS** and can be dismissed with its upper-right close button, then reopened with the same gestures. Closing it does not change the animation's paused/running state. Object-specific sections are present only when their silhouettes are enabled for display: shared timing controls under **SILHOUETTE**, and the walking toggle under **THE WOMAN IN THE RED DRESS** only for the predefined woman.

Animation now respects reduced-motion preferences and pauses while the tab is hidden. Test pause/resume behavior if your application expects animation to start immediately or continue in the background.

Review your Content Security Policy: the page uses an inline script and style block, and the predefined woman's controls include a style attribute even when hidden. PNG silhouettes additionally require `img-src` to permit `data:` images. Recompute any CSP hashes because the generated content and minification have changed. See [README.md](README.md#content-security-policy) rather than weakening the policy globally.
