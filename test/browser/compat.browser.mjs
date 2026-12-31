import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { chromium, firefox, webkit } from 'playwright';
import { theMatrixRoute } from 'express-router-the-matrix';
import { buildHtml } from '../../dist/lib/matrix.js';
import png from '../fixtures/silhouette-png.js';

let server;
let address;

before(async () => {
    const app = express();
    app.get('/matrix', theMatrixRoute({ showControls: true, womanEnabled: true }));
    server = await new Promise((resolve, reject) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
        listening.once('error', reject);
    });
    address = `http://127.0.0.1:${ server.address().port }/matrix`;
});

after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

for (const [ name, engine ] of [ [ 'Chromium', chromium ], [ 'Firefox', firefox ], [ 'WebKit', webkit ] ]) {
    test(`${ name } updates rain controls without resuming paused animation or changing silhouette timing`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({ reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`${ address }?womanEnabled=false&rainInterval=33.5&addKatakanaRain=false`);
        const slider = page.locator('#rainIntervalSlider');
        assert.equal(await slider.isEnabled(), true);
        assert.equal(await slider.inputValue(), '33.5');
        assert.equal(await page.locator('#rainIntervalVal').textContent(), '33.5ms');
        assert.equal(await slider.getAttribute('min'), '16');
        assert.equal(await slider.getAttribute('max'), '1000');
        await page.evaluate(`(() => {
            window.intervalDelays = [];
            const originalSetInterval = window.setInterval;
            window.setInterval = (callback, delay) => {
                window.intervalDelays.push(delay);
                return originalSetInterval(callback, delay);
            };
        })()`);
        await slider.focus();
        await slider.press('ArrowRight');
        assert.equal(await slider.inputValue(), '34');
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.equal(await page.evaluate('animationRequested'), false);
        assert.deepEqual(await page.evaluate('window.intervalDelays'), []);
        const fontSlider = page.locator('#rainFontSizeSlider');
        assert.equal(await fontSlider.isEnabled(), true);
        assert.equal(await fontSlider.inputValue(), '16');
        await page.evaluate('drops[0] = 10');
        const streamPosition = await page.evaluate('streamPositions[0]');
        await fontSlider.focus();
        await fontSlider.press('ArrowRight');
        assert.equal(await fontSlider.inputValue(), '17');
        assert.equal(await page.locator('#rainFontSizeVal').textContent(), '17px');
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.equal(await page.evaluate('streamPositions[0]'), streamPosition);
        assert.ok(Math.abs(await page.evaluate('drops[0] * fontSize') - 160) < 1e-8);
        assert.equal(await page.evaluate('drops.length'), Math.ceil(1280 / 17));
        const textInput = page.getByRole('textbox', { name: 'Rain text' });
        const heads = await page.evaluate('drops.slice()');
        await textInput.fill('NEO');
        await textInput.press('Enter');
        assert.deepEqual(await page.evaluate('providedChars'), [ 'N', 'E', 'O' ]);
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.deepEqual(await page.evaluate('drops'), heads);
        await page.locator('[data-motion-toggle]').click();
        assert.equal(await page.evaluate('window.intervalDelays.at(-1)'), 34);
        const timer = await page.evaluate('animationTimer');
        const timing = await page.evaluate(`(() => {
            silhouette.enabled = true;
            silhouette.active = true;
            silhouette.isWalking = false;
            silhouette.baseY = silhouette.y = 250;
            silhouette.spawnTime = performance.now() - 500;
            silhouette.despawnTime = performance.now() + 60000;
            silhouette.nextSpawnTime = performance.now() + 120000;
            return [silhouette.spawnTime, silhouette.despawnTime, silhouette.nextSpawnTime, pausedAt];
        })()`);
        await slider.focus();
        await slider.press('ArrowUp');
        assert.equal(await page.locator('#rainIntervalVal').textContent(), '35ms');
        assert.equal(await page.evaluate('window.intervalDelays.at(-1)'), 35);
        assert.notEqual(await page.evaluate('animationTimer'), timer);
        assert.deepEqual(await page.evaluate('[silhouette.spawnTime, silhouette.despawnTime, silhouette.nextSpawnTime, pausedAt]'), timing);
        const resizedTimer = await page.evaluate('animationTimer');
        await textInput.fill('MATRIX');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();
        assert.equal(await page.evaluate('rainText'), 'MATRIX');
        assert.equal(await page.evaluate('animationTimer'), resizedTimer);
        assert.deepEqual(await page.evaluate('[silhouette.spawnTime, silhouette.despawnTime, silhouette.nextSpawnTime, pausedAt]'), timing);
        await fontSlider.focus();
        await fontSlider.press('ArrowUp');
        assert.equal(await fontSlider.inputValue(), '18');
        assert.equal(await page.evaluate('animationTimer'), resizedTimer);
        assert.deepEqual(await page.evaluate('[silhouette.spawnTime, silhouette.despawnTime, silhouette.nextSpawnTime, pausedAt]'), timing);
        await page.evaluate(`(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            document.dispatchEvent(new Event('visibilitychange'));
        })()`);
        const intervalCount = await page.evaluate('window.intervalDelays.length');
        await slider.evaluate((input) => {
            input.value = '16.4';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        assert.equal(await page.evaluate('rainInterval'), 16);
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.equal(await page.evaluate('animationRequested'), true);
        assert.equal(await page.evaluate('window.intervalDelays.length'), intervalCount);
        await page.evaluate(`(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: false });
            document.dispatchEvent(new Event('visibilitychange'));
        })()`);
        assert.notEqual(await page.evaluate('animationTimer'), null);
        assert.equal(await page.evaluate('window.intervalDelays.at(-1)'), 16);
        const runningTimer = await page.evaluate('animationTimer');
        await slider.focus();
        await slider.press('ArrowLeft');
        assert.equal(await slider.inputValue(), '16');
        assert.equal(await page.evaluate('animationTimer'), runningTimer);
        assert.deepEqual(errors, []);
    });

    test(`${ name } regenerates each falling column independently without splitting its text`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({ viewport: { width: 64, height: 300 }, reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const doMinify of [ false, true ]) {
            await page.goto('about:blank');
            await page.evaluate(() => {
                let counter = 0;
                Math.random = () => counter++ % 97 / 97;
            });
            await page.setContent(await buildHtml('the_matrix', { rainText: 'A👩🏽‍💻B' }, null, doMinify));
            const initial = await page.evaluate('streams.map((stream) => ({ text: stream.katakanaChars.join(""), start: stream.textStart }))');
            assert.notDeepEqual(initial[0], initial[1]);
            const restart = await page.evaluate(`(() => {
                const first = streams[0];
                const others = streams.slice(1);
                Math.random = () => 0.99;
                drops[0] = Math.floor(canvasHeight / fontSize) + 2;
                streamPositions[0] = (first.textStart + providedChars.length) % cycleLength;
                draw();
                return {
                    changed: streams[0] !== first,
                    othersUnchanged: others.every((stream, i) => streams[i + 1] === stream),
                    start: streams[0].textStart,
                    cursor: streamPositions[0],
                    drop: drops[0],
                    katakana: streams[0].katakanaChars.length,
                };
            })()`);
            assert.deepEqual(restart, { changed: true, othersUnchanged: true, start: 11, cursor: 0, drop: 1, katakana: 9 });
            const word = await page.evaluate(`(() => {
                const originalFillText = ctx.fillText;
                const letters = [];
                ctx.fillText = function (text, x) { if (x === fontSize / 2) letters.push(text); };
                for (let i = 0; i < cycleLength + providedChars.length - 1; i++) draw();
                ctx.fillText = originalFillText;
                return letters;
            })()`);
            assert.deepEqual(word.slice(0, 2), [ '👩🏽‍💻', 'B' ]);
            assert.deepEqual(word.slice(11), [ 'A', '👩🏽‍💻', 'B' ]);
            const middle = await page.evaluate(`(() => {
                const stream = streams[0];
                const offscreen = Math.floor(canvasHeight / fontSize) + 2;
                drops[0] = offscreen;
                streamPositions[0] = 0;
                draw();
                return { unchanged: streams[0] === stream, cursor: streamPositions[0], drop: drops[0], offscreen };
            })()`);
            assert.deepEqual(middle, { unchanged: true, cursor: 1, drop: middle.offscreen + 1, offscreen: middle.offscreen });
            const top = await page.evaluate(`(() => {
                const stream = streams[0];
                Math.random = () => 0.25;
                drops[0] = Math.floor(canvasHeight / fontSize);
                streamPositions[0] = stream.textStart;
                draw();
                return { unchanged: streams[0] === stream, start: streams[0].textStart, cursor: streamPositions[0],
                    drop: drops[0], expectedDrop: Math.floor(canvasHeight / fontSize) + 1 };
            })()`);
            assert.deepEqual(top, { unchanged: true, start: 11, cursor: 0, drop: top.expectedDrop, expectedDrop: top.expectedDrop });
            const stable = await page.evaluate(`(() => {
                const existing = streams.slice();
                drops[0] = Math.floor(canvasHeight / fontSize) + 2;
                streamPositions[0] = streams[0].textStart;
                const cursor = streamPositions[0];
                const drop = drops[0];
                draw(true);
                resizeCanvas(true);
                return { unchanged: existing.every((stream, i) => streams[i] === stream),
                    cursorUnchanged: streamPositions[0] === cursor, dropUnchanged: drops[0] === drop };
            })()`);
            assert.deepEqual(stable, { unchanged: true, cursorUnchanged: true, dropUnchanged: true });
            const beginnings = await page.evaluate(`(() => {
                const originalFillText = ctx.fillText;
                const results = [];
                for (let start = 0; start < cycleLength; start++) {
                    let calls = 0;
                    Math.random = () => {
                        const call = calls++;
                        if (call === 0) return 0.99;
                        if (call <= katakanaLength) return 0.25;
                        if (call === katakanaLength + 1) return (start + 0.5) / cycleLength;
                        return 0.5;
                    };
                    streamPositions[0] = (streams[0].textStart + providedChars.length) % cycleLength;
                    drops[0] = Math.floor(canvasHeight / fontSize) + 2;
                    draw();
                    let first;
                    ctx.fillText = function (text, x) { if (x === fontSize / 2) first = text; };
                    draw(true);
                    ctx.fillText = originalFillText;
                    results.push({ first, start: streams[0].textStart });
                }
                return results;
            })()`);
            assert.deepEqual(beginnings.map(({ start }) => start), Array.from({ length: 12 }, (_, i) => i));
            assert.equal(beginnings[0].first, 'A');
            assert.equal(beginnings[10].first, 'B');
            assert.equal(beginnings[11].first, '👩🏽‍💻');
            assert.equal(beginnings.filter(({ first }) => ![ 'A', '👩🏽‍💻', 'B' ].includes(first)).length, 9);
        }
        assert.deepEqual(errors, []);
    });

    test(`${ name } lets expired silhouette glow fade without tinting the rain or background`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({
            viewport: { width: 64, height: 300 },
            deviceScaleFactor: 2,
            reducedMotion: 'reduce',
        });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`${ address }?rainText=A&addKatakanaRain=false&womanSkinGlowOpacity=1`);
        const result = await page.evaluate(`(() => {
            const transparentShadow = ctx.shadowColor;
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, canvasWidth, canvasHeight);
            drops.fill(-1000);
            drops[3] = 16;
            silhouette.active = true;
            silhouette.x = 0;
            silhouette.y = 408;
            silhouette.scale = 1;
            silhouette.direction = -1;
            draw(true);
            const glowing = ctx.shadowBlur > 0 && ctx.shadowColor !== transparentShadow;
            const glowX = Math.floor((3.5 * fontSize - ctx.measureText('A').actualBoundingBoxLeft) * 2) - 32;
            const glowBefore = ctx.getImageData(glowX, 480, 32, 40).data;
            const maximumRed = (pixels) => {
                let maximum = 0;
                for (let i = 0; i < pixels.length; i += 4) maximum = Math.max(maximum, pixels[i]);
                return maximum;
            };
            const visibleGlow = maximumRed(glowBefore);
            silhouette.despawnTime = 0;
            draw();
            const disappeared = !silhouette.active;
            const neutralRain = ctx.shadowBlur === 0 && ctx.shadowColor === transparentShadow;
            const backgroundAfter = Array.from(ctx.getImageData(32, 256, 1, 1).data);
            const remainingGlow = maximumRed(ctx.getImageData(glowX, 480, 32, 40).data);
            drops.fill(-1000);
            for (let frame = 0; frame < 200; frame++) draw(true);
            return {
                glowing,
                visibleGlow,
                disappeared,
                neutralRain,
                backgroundAfter,
                remainingGlow,
                fadedGlow: maximumRed(ctx.getImageData(glowX, 480, 32, 40).data),
            };
        })()`);
        assert.equal(result.glowing, true);
        assert.ok(result.visibleGlow > 0);
        assert.equal(result.disappeared, true);
        assert.equal(result.neutralRain, true);
        assert.deepEqual(result.backgroundAfter, [ 0, 0, 0, 255 ]);
        assert.ok(result.remainingGlow > 0 && result.remainingGlow <= result.visibleGlow);
        assert.ok(result.fadedGlow <= 10);
        assert.deepEqual(errors, []);
    });

    test(`${ name } preserves PNG transparency and lets its trails fade on the rain canvas`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({ viewport: { width: 256, height: 300 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const rainAlpha of [ 0, 0.05 ]) for (const doMinify of [ false, true ]) {
            await page.goto('about:blank');
            await page.setContent(await buildHtml('the_matrix', {
                rainText: 'NEO',
                rainColor: '#f00',
                addKatakanaRain: false,
                rainAlpha,
                silhouetteImage: png,
            }, null, doMinify));
            await page.waitForFunction('imagePixels !== null');
            const result = await page.evaluate(`(() => {
                ctx.clearRect(0, 0, canvasWidth, canvasHeight);
                drops.fill(12);
                streamPositions.fill(0);
                silhouette.active = true;
                silhouette.x = 128;
                silhouette.y = 256;
                silhouette.scale = 1;
                function maximumChannel(channel) {
                    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                    let maximum = 0;
                    for (let i = channel; i < pixels.length; i += 4) maximum = Math.max(maximum, pixels[i]);
                    return maximum;
                }
                draw(true);
                const before = maximumChannel(2);
                const greenPixels = ctx.getImageData(160, 352, 32, 32).data;
                let greenAlpha = 0;
                for (let i = 3; i < greenPixels.length; i += 4) greenAlpha = Math.max(greenAlpha, greenPixels[i]);
                drops.fill(-1000);
                silhouette.despawnTime = 0;
                draw();
                return { before, greenAlpha, blueAfter: maximumChannel(2), redAfter: maximumChannel(0), active: silhouette.active };
            })()`);
            assert.ok(result.before > 0);
            assert.equal(result.active, false);
            assert.ok(result.blueAfter > 0 && result.blueAfter <= result.before);
            if (rainAlpha === 0) {
                assert.equal(result.blueAfter, result.before);
                assert.ok(result.greenAlpha > 0 && result.greenAlpha < 255);
            }
            assert.ok(result.redAfter > 0);
        }
        assert.deepEqual(errors, []);
    });

    test(`${ name } renders separate timing sliders and a borderless red closer`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({ reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`${ address }?silhouetteIntervalMin=0.25&silhouetteIntervalMax=0.45&silhouetteDurationMin=1.25&silhouetteDurationMax=2.75`);
        assert.equal(await page.locator('[data-silhouette-controls] legend').textContent(), 'SILHOUETTE');
        assert.equal(await page.locator('.control-title').evaluate((element) => getComputedStyle(element).borderBottomStyle), 'none');
        const closeStyle = await page.getByRole('button', { name: 'Close matrix controls' }).evaluate((element) => {
            const style = getComputedStyle(element);
            return { border: style.borderTopStyle, color: style.color };
        });
        assert.deepEqual(closeStyle, { border: 'none', color: 'rgb(255, 26, 26)' });
        const titleBounds = await page.locator('.control-title').boundingBox();
        const closeBounds = await page.getByRole('button', { name: 'Close matrix controls' }).boundingBox();
        const pauseBounds = await page.locator('[data-motion-toggle]').boundingBox();
        assert.ok(Math.abs(titleBounds.y + titleBounds.height / 2 - closeBounds.y - closeBounds.height / 2) < 1);
        const closeTextRight = await page.getByRole('button', { name: 'Close matrix controls' }).evaluate((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return range.getBoundingClientRect().right;
        });
        assert.ok(Math.abs(closeTextRight - pauseBounds.x - pauseBounds.width) < 1);

        for (const [ prefix, configuredMin, configuredMax, adjustedMin, adjustedMax ] of [
            [ 'interval', '0.25', '0.45', '0.3', '0.5' ],
            [ 'duration', '1.25', '2.75', '1.3', '2.8' ],
        ]) {
            const minimum = await page.locator(`#${ prefix }MinSlider`).boundingBox();
            const maximum = await page.locator(`#${ prefix }MaxSlider`).boundingBox();
            assert.ok(minimum.y + minimum.height <= maximum.y);
            const minSlider = page.locator(`#${ prefix }MinSlider`);
            const maxSlider = page.locator(`#${ prefix }MaxSlider`);
            assert.equal(await minSlider.inputValue(), configuredMin);
            assert.equal(await maxSlider.inputValue(), configuredMax);
            const keys = prefix === 'interval' ? [ 'minInterval', 'maxInterval' ] : [ 'minDuration', 'maxDuration' ];
            assert.deepEqual(await page.evaluate(`[silhouetteConfig.${ keys[ 0 ] }, silhouetteConfig.${ keys[ 1 ] }]`), [ Number(configuredMin), Number(configuredMax) ]);
            await maxSlider.focus();
            await maxSlider.press('ArrowRight');
            assert.equal(await maxSlider.inputValue(), adjustedMax);
            await minSlider.focus();
            await minSlider.press('ArrowUp');
            assert.equal(await minSlider.inputValue(), adjustedMin);
            await minSlider.press('ArrowRight');
            assert.ok(Math.abs(Number(await minSlider.inputValue()) - Number(adjustedMin) - 0.1) < 1e-10);
            await minSlider.press('ArrowLeft');
            assert.equal(await minSlider.inputValue(), adjustedMin);
            assert.equal(await page.locator(`#${ prefix }MinVal`).textContent(), `${ adjustedMin }s`);
        }
        await page.goto(`${ address }?silhouetteIntervalMin=0.25&silhouetteIntervalMax=0.25`);
        for (const name of [ 'intervalMin', 'intervalMax' ]) {
            await page.locator(`#${ name }Slider`).evaluate((slider) => {
                slider.value = '0.25';
                slider.dispatchEvent(new Event('input', { bubbles: true }));
            });
        }
        assert.deepEqual(await page.evaluate('[silhouetteConfig.minInterval, silhouetteConfig.maxInterval]'), [ 0.2, 0.3 ]);
        assert.deepEqual(errors, []);
    });

    test(`${ name } renders and respects motion controls`, async (t) => {
        const browser = await engine.launch();
        t.after(() => browser.close());
        const page = await browser.newPage({
            viewport: { width: 320, height: 240 },
            deviceScaleFactor: 2,
            reducedMotion: 'reduce',
        });
        await page.addInitScript(() => {
            window.simulatedHidden = false;
            Object.defineProperty(document, 'hidden', { get: () => window.simulatedHidden });
            window.setSimulatedVisibility = (hidden) => {
                window.simulatedHidden = hidden;
                document.dispatchEvent(new Event('visibilitychange'));
            };
        });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        const input = 'A👩🏽‍💻e\u0301';
        const response = await page.goto(`${ address }?addKatakanaRain=false&rainText=${ encodeURIComponent(input) }`);
        assert.equal(response.status(), 200);
        const hasSegmenter = await page.evaluate('typeof Intl.Segmenter === "function"');
        assert.deepEqual(await page.evaluate('providedChars'), hasSegmenter ? [ 'A', '👩🏽‍💻', 'e\u0301' ] : Array.from(input));
        assert.deepEqual(await page.evaluate('({ width: canvas.width, height: canvas.height, columns: drops.length })'), {
            width: 640,
            height: 480,
            columns: 20,
        });

        const toggle = page.locator('[data-motion-toggle]');
        assert.equal(await toggle.textContent(), 'Resume animation');
        const icon = toggle.locator('[data-motion-icon]');
        assert.equal(await icon.getAttribute('d'), 'M7 4v16l13-8z');
        assert.equal(await toggle.locator('svg').getAttribute('aria-hidden'), 'true');
        const iconBounds = await toggle.locator('svg').boundingBox();
        const labelBounds = await toggle.locator('[data-motion-label]').boundingBox();
        assert.ok(iconBounds.x + iconBounds.width < labelBounds.x);
        const initialDrop = await page.evaluate('drops[0]');
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate('drops[0]'), initialDrop);
        await page.evaluate('window.motionChangeCount = 0; motionPreference.addEventListener("change", () => window.motionChangeCount++)');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.waitForFunction('window.motionChangeCount >= 1 && !motionPreference.matches');
        assert.equal(await page.evaluate('animationTimer'), null);
        await toggle.click();
        await page.waitForFunction(`drops[0] !== ${ initialDrop }`);
        assert.equal(await icon.getAttribute('d'), 'M6 4h4v16H6zM14 4h4v16h-4z');
        await page.evaluate(() => window.setSimulatedVisibility(true));
        const hiddenDrop = await page.evaluate('drops[0]');
        assert.equal(await page.evaluate('animationTimer'), null);
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate('drops[0]'), hiddenDrop);
        await page.evaluate(() => window.setSimulatedVisibility(false));
        await page.waitForFunction(`drops[0] !== ${ hiddenDrop }`);

        await page.evaluate(() => window.setSimulatedVisibility(true));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForFunction('window.motionChangeCount >= 2 && motionPreference.matches && !animationRequested');
        await page.evaluate(() => window.setSimulatedVisibility(false));
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.equal(await toggle.textContent(), 'Resume animation');
        assert.equal(await icon.getAttribute('d'), 'M7 4v16l13-8z');
        await toggle.click();

        const status = page.locator('[data-canvas-status]');
        assert.equal(await status.isVisible(), false);
        assert.equal(await page.evaluate('canvas.dispatchEvent(new Event("contextlost", { cancelable: true }))'), true);
        assert.equal(await status.isVisible(), true);
        assert.equal(await toggle.isDisabled(), true);
        assert.equal(await page.locator('#walkToggle').isDisabled(), true);
        assert.equal(await page.locator('#rainIntervalSlider').isDisabled(), true);
        assert.equal(await page.locator('#rainFontSizeSlider').isDisabled(), true);
        assert.equal(await page.locator('#rainTextInput').isDisabled(), true);
        assert.equal(await page.locator('#rainTextApply').isDisabled(), true);
        assert.equal(await page.evaluate('animationTimer'), null);
        const lostDrop = await page.evaluate('drops[0]');
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate('drops[0]'), lostDrop);
        await page.evaluate('ctx.setTransform(1, 0, 0, 1, 0, 0); canvas.dispatchEvent(new Event("contextrestored"))');
        assert.equal(await status.isVisible(), false);
        assert.equal(await toggle.isEnabled(), true);
        assert.equal(await page.locator('#walkToggle').isEnabled(), true);
        assert.equal(await page.locator('#rainIntervalSlider').isEnabled(), true);
        assert.equal(await page.locator('#rainFontSizeSlider').isEnabled(), true);
        assert.equal(await page.locator('#rainTextInput').isEnabled(), true);
        assert.equal(await page.locator('#rainTextApply').isEnabled(), true);
        assert.equal(await page.evaluate('ctx.getTransform().a'), 2);
        await page.waitForFunction(`drops[0] !== ${ lostDrop }`);

        await toggle.click();
        await page.evaluate('canvas.dispatchEvent(new Event("contextlost"))');
        await page.evaluate('canvas.dispatchEvent(new Event("contextrestored"))');
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.equal(await toggle.textContent(), 'Resume animation');
        const pausedDrop = await page.evaluate('drops[0]');
        await page.setViewportSize({ width: 401, height: 300 });
        await page.waitForFunction('canvas.width === 802 && canvas.height === 600');
        assert.equal(await page.evaluate('drops.length'), 26);
        assert.equal(await page.evaluate('drops[0]'), pausedDrop);

        const unavailable = await browser.newPage();
        unavailable.on('pageerror', (error) => errors.push(error.message));
        await unavailable.emulateMedia({ reducedMotion: 'reduce' });
        await unavailable.addInitScript(() => {
            const getContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                return type === '2d' ? null : getContext.call(this, type, ...args);
            };
        });
        await unavailable.goto(address);
        assert.equal(await unavailable.locator('[data-canvas-status]').isVisible(), true);
        assert.equal(await unavailable.locator('[data-motion-toggle]').isDisabled(), true);
        assert.equal(await unavailable.locator('#walkToggle').isDisabled(), true);
        assert.equal(await unavailable.locator('#rainIntervalSlider').isDisabled(), true);
        assert.equal(await unavailable.locator('#rainFontSizeSlider').isDisabled(), true);
        assert.equal(await unavailable.evaluate('animationTimer'), null);
        assert.equal(await unavailable.getByRole('button', { name: 'Close matrix controls' }).isEnabled(), true);
        await unavailable.getByRole('button', { name: 'Close matrix controls' }).click();
        assert.equal(await unavailable.locator('#controls').isVisible(), false);
        assert.equal(await unavailable.evaluate('document.activeElement === canvas'), true);
        assert.equal(await unavailable.locator('[data-motion-toggle]').count(), 1);
        await unavailable.mouse.dblclick(10, 120);
        assert.equal(await unavailable.locator('#controls').isVisible(), true);
        await unavailable.close();
        assert.deepEqual(errors, []);
    });
}
