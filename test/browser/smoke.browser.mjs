import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { chromium } from 'playwright';
import { theMatrixRoute } from 'express-router-the-matrix';
import { buildHtml } from '../../dist/lib/matrix.js';
import png from '../fixtures/silhouette-png.js';

test('canvas renders and controls reflect and update configured ranges', async (t) => {
    const app = express();
    app.get('/matrix', theMatrixRoute({
        showControls: true,
        womanEnabled: true,
        womanAllowWalking: false,
        silhouetteIntervalMin: 0.5,
        silhouetteIntervalMax: 300.25,
        silhouetteDurationMin: 0,
        silhouetteDurationMax: 45.75,
    }));
    const server = await new Promise((resolve, reject) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
        listening.once('error', reject);
    });

    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const context = await browser.newContext();
    const page = await context.newPage();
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

    const address = server.address();
    const response = await page.goto(`http://127.0.0.1:${ address.port }/matrix`);
    assert.equal(response.status(), 200);
    await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas');
        return canvas.width > 0 && canvas.height > 0 && canvas.getContext('2d').getImageData(0, 0, 1, 1).data[ 3 ] > 0;
    });

    const motionToggle = page.locator('[data-motion-toggle]');
    assert.equal(await motionToggle.textContent(), 'Pause animation');
    assert.equal(await motionToggle.isVisible(), true);
    const mirroredColor = await page.evaluate(`(() => {
        silhouette.active = true;
        silhouette.x = 0;
        silhouette.y = 408;
        silhouette.scale = 1;
        silhouette.direction = -1;
        drops[3] = 16;
        const fillText = ctx.fillText;
        let color;
        ctx.fillText = function (text, x, y) {
            if (x === 56 && y === 256) color = this.fillStyle;
        };
        draw(true);
        ctx.fillText = fillText;
        silhouette.active = false;
        return color;
    })()`);
    assert.equal(mirroredColor, '#f8ceb0');
    assert.equal(await page.evaluate('isInsideSilhouette(-48, 256, 0, 408, 1, 1)'), true);
    assert.equal(await page.evaluate('isInsideSilhouette(48, 256, 0, 408, 1, -1)'), true);
    await page.evaluate(`(() => {
        const now = performance.now.bind(performance);
        const wallClock = Date.now.bind(Date);
        window.motionTimeOffset = 0;
        window.wallClockOffset = 0;
        Object.defineProperty(performance, 'now', { value: () => now() + window.motionTimeOffset });
        Date.now = () => wallClock() + window.wallClockOffset;
        silhouette.active = true;
        silhouette.spawnTime = performance.now();
        silhouette.despawnTime = performance.now() + 60000;
        silhouette.nextSpawnTime = performance.now() + 120000;
        drops[ 0 ] = -1000000000;
    })()`);
    const beforeClockChange = await page.evaluate('({ active: silhouette.active, spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })');
    for (const offset of [ 86400000, -86400000 ]) {
        await page.evaluate((value) => { window.wallClockOffset = value; }, offset);
        await page.waitForTimeout(80);
        assert.deepEqual(await page.evaluate('({ active: silhouette.active, spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })'), beforeClockChange);
    }
    await motionToggle.click();
    const beforePause = await page.evaluate('({ drop: drops[0], spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })');
    await page.evaluate(() => { window.motionTimeOffset += 5000; });
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate('drops[0]'), beforePause.drop);
    assert.equal(await motionToggle.textContent(), 'Resume animation');
    await motionToggle.click();
    const afterPause = await page.evaluate('({ spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })');
    for (const key of [ 'spawn', 'despawn', 'next' ]) {
        assert.ok(afterPause[ key ] - beforePause[ key ] >= 5000);
    }
    await page.waitForFunction(`drops[0] !== ${ beforePause.drop }`);

    await page.evaluate(() => window.setSimulatedVisibility(true));
    const beforeHidden = await page.evaluate('({ timer: animationTimer, drop: drops[0], spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })');
    assert.equal(beforeHidden.timer, null);
    await page.evaluate(() => { window.motionTimeOffset += 5000; });
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate('drops[0]'), beforeHidden.drop);
    await page.evaluate(() => window.setSimulatedVisibility(false));
    const afterHidden = await page.evaluate('({ timer: animationTimer, spawn: silhouette.spawnTime, despawn: silhouette.despawnTime, next: silhouette.nextSpawnTime })');
    assert.notEqual(afterHidden.timer, null);
    for (const key of [ 'spawn', 'despawn', 'next' ]) {
        assert.ok(afterHidden[ key ] - beforeHidden[ key ] >= 5000);
    }
    await page.waitForFunction(`drops[0] !== ${ beforeHidden.drop }`);

    await motionToggle.click();
    await page.evaluate(() => window.setSimulatedVisibility(true));
    await page.evaluate(() => window.setSimulatedVisibility(false));
    assert.equal(await page.evaluate('animationTimer'), null);
    assert.equal(await motionToggle.textContent(), 'Resume animation');
    await motionToggle.click();

    await page.evaluate(() => window.setSimulatedVisibility(true));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction('!animationRequested', null, { polling: 100 });
    await page.evaluate(() => window.setSimulatedVisibility(false));
    assert.equal(await page.evaluate('animationTimer'), null);
    assert.equal(await motionToggle.textContent(), 'Resume animation');
    await motionToggle.click();
    await page.evaluate(() => window.setSimulatedVisibility(true));
    await page.evaluate(() => window.setSimulatedVisibility(false));
    assert.notEqual(await page.evaluate('animationTimer'), null);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    assert.equal(await page.locator('#walkToggle').isChecked(), false);
    for (const [ name, value ] of [
        [ 'intervalMin', '0.5' ],
        [ 'intervalMax', '300.25' ],
        [ 'durationMin', '0' ],
        [ 'durationMax', '45.75' ],
    ]) {
        assert.equal(await page.locator(`#${ name }Slider`).inputValue(), value);
        assert.equal(await page.locator(`#${ name }Val`).textContent(), `${ value }s`);
    }
    assert.equal(await page.locator('#intervalMaxSlider').getAttribute('max'), '300.3');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('max'), '45.8');
    await page.locator('#intervalMaxSlider').focus();
    await page.locator('#intervalMaxSlider').press('ArrowRight');
    assert.equal(await page.locator('#intervalMaxSlider').inputValue(), '300.3');

    async function setSlider(name, value) {
        await page.locator(`#${ name }Slider`).evaluate((slider, next) => {
            slider.value = next;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
        }, value);
    }
    await setSlider('intervalMin', '12.5');
    assert.equal(await page.locator('#intervalMinVal').textContent(), '12.5s');
    assert.equal(await page.locator('#intervalMaxSlider').getAttribute('min'), '12.5');
    await setSlider('intervalMax', '1');
    assert.equal(await page.locator('#intervalMaxSlider').inputValue(), '12.5');
    assert.equal(await page.locator('#intervalMaxVal').textContent(), '12.5s');
    await setSlider('intervalMax', '250');
    assert.equal(await page.locator('#intervalMaxVal').textContent(), '250s');
    assert.equal(await page.locator('#intervalMinSlider').getAttribute('max'), '250');
    await setSlider('durationMax', '4');
    await setSlider('durationMin', '1.25');
    assert.equal(await page.locator('#durationMinVal').textContent(), '1.3s');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('min'), '1.3');
    assert.equal(await page.locator('#durationMinSlider').getAttribute('max'), '4');
    await page.locator('#walkToggle').check();
    assert.deepEqual(await page.evaluate('({ minInterval: silhouetteConfig.minInterval, maxInterval: silhouetteConfig.maxInterval, minDuration: silhouetteConfig.minDuration, maxDuration: silhouetteConfig.maxDuration, allowWalking: silhouetteConfig.allowWalking })'), {
        minInterval: 12.5,
        maxInterval: 250,
        minDuration: 1.3,
        maxDuration: 4,
        allowWalking: true,
    });

    await page.evaluate('drops[0] = -1000000000');
    async function resize(width, height) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(({ width, height }) => {
            const canvas = document.querySelector('canvas');
            return canvas.width === width && canvas.height === height;
        }, { width, height });
        assert.equal(await page.evaluate('drops.length'), Math.ceil(width / 16));
        assert.ok(await page.evaluate('drops[0] < -999000000'));
    }
    await resize(319, 240);
    const panel = page.locator('#controls');
    const panelGeometry = await panel.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return { top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right,scrollHeight: element.scrollHeight, clientHeight: element.clientHeight };
    });
    assert.ok(panelGeometry.top >= 0 && panelGeometry.bottom <= 240);
    assert.ok(panelGeometry.left >= 0 && panelGeometry.right <= 319);
    assert.ok(panelGeometry.scrollHeight > panelGeometry.clientHeight);
    await page.locator('#durationMaxSlider').scrollIntoViewIfNeeded();
    assert.ok(await panel.evaluate((element) => element.scrollTop) > 0);
    const sliderBounds = await page.locator('#durationMaxSlider').boundingBox();
    assert.ok(sliderBounds.y >= 0 && sliderBounds.y + sliderBounds.height <= 240);
    await setSlider('durationMax', '40');
    assert.equal(await page.locator('#durationMaxVal').textContent(), '40s');

    await resize(801, 240);
    const newDrops = await page.evaluate('drops.slice(20)');
    assert.ok(newDrops.length > 0 && newDrops.every((value) => Number.isInteger(value) && value >= 0));
    await resize(159, 240);

    await page.goto(`http://127.0.0.1:${ address.port }/matrix?silhouetteIntervalMax=20&silhouetteDurationMax=10`);
    assert.equal(await page.locator('#intervalMaxSlider').getAttribute('max'), '120');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('max'), '30');
    assert.equal(await page.locator('#intervalMaxVal').textContent(), '20s');
    assert.equal(await page.locator('#durationMaxVal').textContent(), '10s');
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?womanEnabled=false&showControls=false`);
    assert.equal(await page.locator('#controls').isVisible(), false);
    assert.equal(await motionToggle.isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?womanEnabled=false&showControls=false`);
    assert.equal(await motionToggle.isVisible(), true);
    assert.equal(await motionToggle.textContent(), 'Resume animation');
    const initialDrop = await page.evaluate('drops[0]');
    assert.ok(await page.evaluate('ctx.getImageData(0, 0, 1, 1).data[3] > 0'));
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate('drops[0]'), initialDrop);
    await page.setViewportSize({ width: 400, height: 300 });
    await page.waitForFunction(() => document.querySelector('canvas').width === 400 && document.querySelector('canvas').height === 300);
    assert.equal(await page.evaluate('drops[0]'), initialDrop);
    assert.ok(await page.evaluate('ctx.getImageData(0, 0, 1, 1).data[3] > 0'));
    await motionToggle.click();
    await page.waitForFunction(`drops[0] !== ${ initialDrop }`);
    assert.equal(await motionToggle.textContent(), 'Pause animation');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.querySelector('[data-motion-toggle]').hidden);
    assert.equal(await motionToggle.isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('[data-motion-toggle]').textContent === 'Resume animation');
    assert.equal(await motionToggle.isVisible(), true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.equal(await motionToggle.isVisible(), true);
    await motionToggle.click();
    assert.equal(await motionToggle.isVisible(), false);

    const graphemes = [ 'A', 'e\u0301', '👩🏽‍💻', '🇺🇸' ];
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?addKatakanaRain=false&rainText=${ encodeURIComponent(graphemes.join('')) }`);
    assert.deepEqual(await page.evaluate('providedChars'), graphemes);
    await page.evaluate(`(() => {
        streamPositions.fill(0);
        drops.fill(1);
        window.renderedCharacters = [];
        const fillText = ctx.fillText.bind(ctx);
        ctx.fillText = (text, x, y) => {
            if (x === fontSize / 2) window.renderedCharacters.push(text);
            fillText(text, x, y);
        };
    })()`);
    await page.waitForFunction(() => window.renderedCharacters.length >= 4);
    assert.deepEqual(await page.evaluate(() => window.renderedCharacters.slice(0, 4)), graphemes);

    const fallbackPage = await context.newPage();
    fallbackPage.on('pageerror', (error) => errors.push(error.message));
    await fallbackPage.addInitScript(() => { Intl.Segmenter = undefined; });
    await fallbackPage.goto(`http://127.0.0.1:${ address.port }/matrix?addKatakanaRain=false&rainText=${ encodeURIComponent('A😀') }`);
    assert.deepEqual(await fallbackPage.evaluate('providedChars'), [ 'A', '😀' ]);
    await fallbackPage.close();

    const hiddenPage = await context.newPage();
    hiddenPage.on('pageerror', (error) => errors.push(error.message));
    await hiddenPage.addInitScript(() => {
        window.simulatedHidden = true;
        Object.defineProperty(document, 'hidden', { get: () => window.simulatedHidden });
    });
    await hiddenPage.goto(`http://127.0.0.1:${ address.port }/matrix`);
    assert.equal(await hiddenPage.evaluate('animationTimer'), null);
    assert.equal(await hiddenPage.evaluate('ctx.getImageData(0, 0, 1, 1).data[3]'), 0);
    const hiddenDrop = await hiddenPage.evaluate('drops[0]');
    await hiddenPage.waitForTimeout(120);
    assert.equal(await hiddenPage.evaluate('drops[0]'), hiddenDrop);
    await hiddenPage.evaluate(() => {
        window.simulatedHidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.ok(await hiddenPage.evaluate('ctx.getImageData(0, 0, 1, 1).data[3] > 0'));
    assert.notEqual(await hiddenPage.evaluate('animationTimer'), null);
    await hiddenPage.waitForFunction(`drops[0] !== ${ hiddenDrop }`);
    await hiddenPage.close();

    const highDpiContext = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 319, height: 300 } });
    const highDpiPage = await highDpiContext.newPage();
    highDpiPage.on('pageerror', (error) => errors.push(error.message));
    await highDpiPage.emulateMedia({ reducedMotion: 'reduce' });
    await highDpiPage.goto(`http://127.0.0.1:${ address.port }/matrix`);
    assert.deepEqual(await highDpiPage.evaluate(`(() => {
        const rect = canvas.getBoundingClientRect();
        const transform = ctx.getTransform();
        return { width: canvas.width, height: canvas.height, cssWidth: rect.width, cssHeight: rect.height, scaleX: transform.a, scaleY: transform.d, columns: drops.length };
    })()`), { width: 638, height: 600, cssWidth: 319, cssHeight: 300, scaleX: 2, scaleY: 2, columns: 20 });
    assert.ok(await highDpiPage.evaluate('ctx.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] > 0'));
    assert.deepEqual(await highDpiPage.evaluate(`(() => {
        Math.random = () => 0.5;
        silhouette.active = false;
        silhouette.nextSpawnTime = 0;
        silhouetteConfig.allowWalking = false;
        updateSilhouetteState();
        return { x: silhouette.x, y: silhouette.y };
    })()`), { x: 159.5, y: 225 });
    assert.equal(await highDpiPage.evaluate(`(() => {
        silhouette.active = true;
        silhouette.x = 0;
        silhouette.y = 408;
        silhouette.scale = 1;
        silhouette.direction = -1;
        drops[3] = 16;
        const fillText = ctx.fillText;
        let blur;
        ctx.fillText = function (text, x, y) {
            if (x === 56 && y === 256) blur = this.shadowBlur;
        };
        draw(true);
        ctx.fillText = fillText;
        return blur;
    })()`), 16);
    assert.equal(await highDpiPage.evaluate(`(() => {
        silhouette.active = false;
        Math.random = () => 0.99;
        drops[0] = 20;
        streamPositions[0] = (streams[0].textStart + providedChars.length) % cycleLength;
        draw();
        return drops[0];
    })()`), 1);
    const highDpiDrop = await highDpiPage.evaluate('drops[0]');
    const cdp = await highDpiContext.newCDPSession(highDpiPage);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 319, height: 300, deviceScaleFactor: 1.5, mobile: false });
    await highDpiPage.evaluate('resolutionPreference.dispatchEvent(new Event("change"))');
    await highDpiPage.waitForFunction(() => window.devicePixelRatio === 1.5 && document.querySelector('canvas').width === 479);
    const fractionalCanvas = await highDpiPage.evaluate(`(() => {
        const rect = canvas.getBoundingClientRect();
        const transform = ctx.getTransform();
        return { width: canvas.width, height: canvas.height, cssWidth: rect.width, cssHeight: rect.height, scaleX: transform.a, scaleY: transform.d, columns: drops.length };
    })()`);
    const { scaleX, ...fractionalGeometry } = fractionalCanvas;
    assert.ok(Math.abs(scaleX - 479 / 319) < 0.000001);
    assert.deepEqual(fractionalGeometry, { width: 479, height: 450, cssWidth: 319, cssHeight: 300, scaleY: 1.5, columns: 20 });
    assert.equal(await highDpiPage.evaluate('drops[0]'), highDpiDrop);
    assert.ok(await highDpiPage.evaluate('ctx.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] > 0'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 401, height: 320, deviceScaleFactor: 1.5, mobile: false });
    await highDpiPage.waitForFunction(() => document.querySelector('canvas').width === 602);
    assert.deepEqual(await highDpiPage.evaluate('({ width: canvas.width, height: canvas.height, columns: drops.length, cssWidth: canvas.getBoundingClientRect().width, cssHeight: canvas.getBoundingClientRect().height, drop: drops[0] })'), {
        width: 602,
        height: 480,
        columns: 26,
        cssWidth: 401,
        cssHeight: 320,
        drop: highDpiDrop,
    });
    await highDpiPage.evaluate(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 10000 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
        window.dispatchEvent(new Event('resize'));
    });
    assert.deepEqual(await highDpiPage.evaluate('({ width: canvas.width, height: canvas.height, cssWidth: canvas.getBoundingClientRect().width, cssHeight: canvas.getBoundingClientRect().height, columns: drops.length, drop: drops[0] })'), {
        width: 8192,
        height: 819,
        cssWidth: 10000,
        cssHeight: 1000,
        columns: 625,
        drop: highDpiDrop,
    });
    await highDpiPage.evaluate(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 5000 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 5000 });
        window.dispatchEvent(new Event('resize'));
    });
    assert.deepEqual(await highDpiPage.evaluate('({ width: canvas.width, height: canvas.height, cssWidth: canvas.getBoundingClientRect().width, cssHeight: canvas.getBoundingClientRect().height, columns: drops.length, drop: drops[0] })'), {
        width: 4096,
        height: 4096,
        cssWidth: 5000,
        cssHeight: 5000,
        columns: 313,
        drop: highDpiDrop,
    });
    await highDpiContext.close();
    assert.deepEqual(errors, []);
});

test('rainText occupies random circular positions and renders centered in column order', async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const text = 'A👩🏽‍💻e\u0301カ';
    const provided = [ 'A', '👩🏽‍💻', 'e\u0301', 'カ' ];
    for (const doMinify of [ false, true ]) for (const start of [ 0, 3, 14, 15 ]) {
        await page.goto('about:blank');
        await page.evaluate(({ start, total, katakanaLength }) => {
            let calls = 0;
            const choices = [ 0.8, 0.2, 0.6, 0.1 ];
            Math.random = () => {
                const call = calls++;
                return call < katakanaLength ? choices[call % choices.length] : (start + 0.5) / total;
            };
        }, { start, total: provided.length * 4, katakanaLength: provided.length * 3 });
        await page.setContent(await buildHtml('the_matrix', {
            rainText: text,
            rainColor: '#123456',
        }, null, doMinify));
        const state = await page.evaluate('({ katakana: streams[0].katakanaChars, provided: providedChars, start: streams[0].textStart })');
        assert.equal(state.katakana.length, provided.length * 3);
        assert.deepEqual(state.provided, provided);
        assert.equal(state.start, start);
        const ordered = [ ...provided, ...state.katakana ];
        const pool = await page.evaluate(`(() => {
            streamPositions[0] = 0;
            drops[0] = 1;
            const originalFillText = ctx.fillText;
            const rendered = [];
            ctx.fillText = function (text, x) { if (x === fontSize / 2) rendered.push(text); };
            for (let i = 0; i < cycleLength; i++) draw();
            ctx.fillText = originalFillText;
            return rendered;
        })()`);
        assert.deepEqual(pool, [ ...ordered.slice(ordered.length - start), ...ordered.slice(0, ordered.length - start) ]);
        assert.equal(await page.evaluate('streams[0].katakanaChars.every((character) => katakanaCharacters.includes(character))'), true);
        const colors = await page.evaluate(`(() => {
            const originalFillText = ctx.fillText;
            function sample(index) {
                streamPositions[0] = index;
                let color;
                ctx.fillText = function () { color = this.fillStyle; };
                draw(true);
                return color;
            }
            const start = streams[0].textStart;
            const result = [sample((start + providedChars.length) % cycleLength),
                sample(start), sample((start + providedChars.length - 1) % cycleLength)];
            ctx.fillText = originalFillText;
            return result;
        })()`);
        assert.deepEqual(colors, [ '#123456', '#123456', '#123456' ]);
        const sequence = await page.evaluate(`(() => {
            streamPositions[0] = streams[0].textStart;
            drops.fill(1);
            const originalFillText = ctx.fillText;
            const rendered = [];
            ctx.fillText = function (text, x, y) {
                if (x === fontSize / 2) rendered.push({ text, x, y, color: this.fillStyle, alignment: this.textAlign });
            };
            for (let i = 0; i < providedChars.length; i++) draw();
            ctx.fillText = originalFillText;
            return rendered;
        })()`);
        assert.deepEqual(sequence.map(({ text }) => text), provided);
        assert.deepEqual(sequence.map(({ y }) => y), [ 16, 32, 48, 64 ]);
        assert.ok(sequence.every(({ x, alignment }) => x === 8 && alignment === 'center'));
        assert.ok(sequence.every(({ color }) => color === '#123456'));
        const wrapped = await page.evaluate(`(() => {
            streamPositions[0] = streams[0].textStart;
            drops[0] = Math.floor(canvasHeight / fontSize);
            let position;
            const originalFillText = ctx.fillText;
            ctx.fillText = function (text, x, y) { if (x === fontSize / 2) position = { text, y }; };
            draw();
            ctx.fillText = originalFillText;
            return position;
        })()`);
        const bottom = await page.evaluate('Math.floor(canvasHeight / fontSize) * fontSize');
        assert.deepEqual(wrapped, { text: provided[ 0 ], y: bottom });
        if (start === 14) {
            const boundary = await page.evaluate(`(() => {
                Math.random = () => 0.99;
                const offscreen = Math.floor(canvasHeight / fontSize) + 2;
                drops[0] = offscreen;
                streamPositions[0] = cycleLength - 1;
                draw();
                const middle = { cursor: streamPositions[0], drop: drops[0] };
                drops[0] = offscreen;
                streamPositions[0] = (streams[0].textStart + providedChars.length - 1) % cycleLength;
                draw();
                return { middle, offscreen, end: { cursor: streamPositions[0], drop: drops[0] } };
            })()`);
            assert.deepEqual(boundary.middle, { cursor: 0, drop: boundary.offscreen + 1 });
            assert.deepEqual(boundary.end, { cursor: 0, drop: 1 });
        }
    }
    for (const addKatakanaRain of [ false, 'false', '0' ]) {
        await page.goto('about:blank');
        await page.setContent(await buildHtml('the_matrix', { rainText: text, addKatakanaRain }));
        assert.deepEqual(await page.evaluate('providedChars'), provided);
        assert.equal(await page.evaluate('streams.every((stream) => stream.katakanaChars.length === 0 && stream.textStart === 0)'), true);
    }
    await page.goto('about:blank');
    await page.setContent(await buildHtml('the_matrix', { rainColor: '#123456' }));
    assert.equal(await page.evaluate('providedChars.join("")'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    assert.equal(await page.evaluate('streams[0].katakanaChars.length'), 108);
    assert.deepEqual(await page.evaluate(`(() => {
        const originalFillText = ctx.fillText;
        const colors = [];
        ctx.fillText = function () { colors.push(this.fillStyle); };
        streamPositions.fill(0);
        draw(true);
        const katakanaColor = colors[0];
        colors.length = 0;
        streamPositions.fill(cycleLength - 1);
        draw(true);
        ctx.fillText = originalFillText;
        return [katakanaColor, colors[0]];
    })()`), [ '#123456', '#123456' ]);
    await page.goto('about:blank');
    await page.evaluate('Intl.Segmenter = undefined');
    await page.setContent(await buildHtml('the_matrix', { rainText: text }));
    assert.equal(await page.evaluate('streams[0].katakanaChars.length'), provided.length * 3);
    assert.deepEqual(await page.evaluate('providedChars'), Array.from(text));
    assert.deepEqual(errors, []);
});

test('rainText can be applied live without resuming paused animation or replacing its timer', async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const addKatakanaRain of [ false, true ]) for (const doMinify of [ false, true ]) {
        await page.goto('about:blank');
        await page.setContent(await buildHtml('the_matrix', {
            rainText: 'OLD',
            showControls: true,
            addKatakanaRain,
        }, null, doMinify));
        const input = page.getByRole('textbox', { name: 'Rain text' });
        assert.equal(await input.inputValue(), 'OLD');
        assert.equal(await input.evaluate((element) => getComputedStyle(element).color), 'rgb(255, 26, 26)');
        const heads = await page.evaluate('drops.slice()');
        const text = 'N👩🏽‍💻EO';
        await input.fill(text);
        assert.equal(await page.evaluate('rainText'), 'OLD');
        await input.press('Enter');
        assert.equal(await page.evaluate('rainText'), text);
        assert.deepEqual(await page.evaluate('providedChars'), [ 'N', '👩🏽‍💻', 'E', 'O' ]);
        assert.equal(await page.evaluate('streams.every((stream) => stream.katakanaChars.length === katakanaLength)'), true);
        assert.equal(await page.evaluate('katakanaLength'), addKatakanaRain ? 12 : 0);
        assert.equal(await page.evaluate('animationTimer'), null);
        assert.deepEqual(await page.evaluate('drops'), heads);
        const rendered = await page.evaluate(`(() => {
            streamPositions[0] = streams[0].textStart;
            drops[0] = 1;
            const originalFillText = ctx.fillText;
            const letters = [];
            ctx.fillText = function (text, x) { if (x === fontSize / 2) letters.push(text); };
            for (let i = 0; i < providedChars.length; i++) draw();
            ctx.fillText = originalFillText;
            return letters;
        })()`);
        assert.deepEqual(rendered, [ 'N', '👩🏽‍💻', 'E', 'O' ]);
        await input.fill('');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();
        assert.equal(await input.evaluate((element) => element.validity.valueMissing), true);
        assert.equal(await page.evaluate('rainText'), text);
        await input.fill('RUN');
        await page.getByRole('button', { name: 'Resume animation', exact: true }).click();
        const timer = await page.evaluate('animationTimer');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();
        assert.equal(await page.evaluate('rainText'), 'RUN');
        assert.equal(await page.evaluate('katakanaLength'), addKatakanaRain ? 9 : 0);
        assert.equal(await page.evaluate('animationTimer'), timer);
        assert.equal(await page.locator('[data-motion-toggle]').textContent(), 'Pause animation');
    }
    assert.deepEqual(errors, []);
});

test('PNG silhouettes take precedence and remain stationary while preserving colors and transparency', async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const options = {
        silhouetteImage: png,
        showControls: true,
        womanEnabled: false,
        womanAllowWalking: true,
        silhouetteCooldown: 0,
    };

    for (const doMinify of [ false, true ]) {
        const html = await buildHtml('the_matrix', options, null, doMinify);
        await page.goto('about:blank');
        await page.setContent(html);
        await page.waitForFunction('imagePixels !== null');
        assert.deepEqual(await page.evaluate('({ width: imageWidth, height: imageHeight })'), { width: 240, height: 240 });
        assert.equal(await page.locator('img').count(), 0);
        assert.equal(await page.locator('.control-title').textContent(), 'MATRIX CONTROLS');
        assert.equal(await page.locator('[data-silhouette-controls]').isVisible(), true);
        assert.equal(await page.locator('[data-woman-controls]').count(), 0);
        assert.equal(await page.locator('#walkToggle').count(), 0);
        assert.deepEqual(await page.evaluate(`[
            getImageStyle(144, 224, 200, 400, 1, 1)?.fill,
            getImageStyle(256, 224, 200, 400, 1, 1),
            getImageStyle(144, 336, 200, 400, 1, 1)?.fill,
            getImageStyle(256, 336, 200, 400, 1, 1)?.fill,
            getImageStyle(144, 224, 200, 400, 1, -1)?.fill,
            getImageStyle(256, 224, 200, 400, 1, -1),
            getImageStyle(0, 0, 200, 400, 1, 1)
        ]`), [
            'rgba(255,0,0,1)',
            null,
            `rgba(0,255,0,${ 128 / 255 })`,
            'rgba(0,0,255,1)',
            'rgba(255,0,0,1)',
            null,
            null,
        ]);
        assert.deepEqual(await page.evaluate(`(() => {
            silhouette.active = true;
            silhouette.x = 200;
            silhouette.y = 400;
            silhouette.scale = 1;
            silhouette.direction = 1;
            drops[9] = drops[16] = 14;
            const fillText = ctx.fillText;
            const colors = {};
            ctx.fillText = function (text, x, y) {
                if (y === 224 && (x === 152 || x === 264)) colors[x] = this.fillStyle;
            };
            draw(true);
            ctx.fillText = fillText;
            return colors;
        })()`), { 152: '#ff0000', 264: '#00ff00' });
        assert.deepEqual(await page.evaluate(`(() => {
            silhouette.active = false;
            silhouette.nextSpawnTime = 0;
            updateSilhouetteState();
            const appeared = silhouette.active && !silhouette.isWalking;
            silhouette.despawnTime = 0;
            updateSilhouetteState();
            return { appeared, disappeared: !silhouette.active, scheduled: silhouette.nextSpawnTime > performance.now() };
        })()`), { appeared: true, disappeared: true, scheduled: true });
        assert.deepEqual(await page.evaluate(`(() => {
            Math.random = () => 0;
            silhouetteConfig.allowWalking = true;
            silhouette.nextSpawnTime = 0;
            updateSilhouetteState();
            const position = { x: silhouette.x, y: silhouette.y };
            silhouette.spawnTime = performance.now() - 1000;
            updateSilhouetteState();
            return {
                walking: silhouette.isWalking,
                direction: silhouette.direction,
                stationary: silhouette.x === position.x && silhouette.y === position.y,
            };
        })()`), { walking: false, direction: 1, stationary: true });
    }
    assert.deepEqual(errors, []);

    const corrupted = png.subarray(0, 33);
    await page.goto('about:blank');
    await page.setContent(await buildHtml('the_matrix', { silhouetteImage: corrupted }));
    await page.waitForFunction(() => !document.querySelector('[data-image-status]').hidden);
    assert.equal(await page.evaluate('silhouette.enabled'), false);
    assert.equal(await page.locator('[data-silhouette-controls]').isVisible(), false);
    assert.equal(await page.locator('canvas').count(), 1);
});

test('enableControls can permanently suppress all controls and gestures', async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const enableControls of [ false, 'false', '0' ]) {
        await page.goto('about:blank');
        await page.setContent(await buildHtml('the_matrix', { enableControls, showControls: true }));
        assert.equal(await page.locator('#controls').isVisible(), false);
        assert.equal(await page.locator('[data-motion-toggle]').isVisible(), false);
        await page.mouse.dblclick(10, 180);
        await page.touchscreen.tap(10, 180);
        await page.touchscreen.tap(10, 180);
        assert.equal(await page.locator('#controls').isVisible(), false);
        assert.equal(await page.locator('[data-motion-toggle]').isVisible(), false);
        assert.equal(await page.evaluate('animationTimer'), null);
    }
    assert.deepEqual(errors, []);
});

test('matrix controls can be dismissed and reopened by double-click or double-tap', async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const options of [ {}, { womanEnabled: true }, { silhouetteImage: png, womanEnabled: true } ]) {
        const html = await buildHtml('the_matrix', { ...options, showControls: false });
        await page.goto('about:blank');
        await page.setContent(html);
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.locator('[data-motion-toggle]').dispatchEvent('dblclick');
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.mouse.click(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.mouse.dblclick(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), true);
        assert.equal(await page.locator('#controls [data-motion-toggle]').count(), 1);
        await page.getByRole('textbox', { name: 'Rain text' }).dispatchEvent('dblclick');
        assert.equal(await page.locator('#controls').isVisible(), true);
        const showsWoman = options.womanEnabled === true && !options.silhouetteImage;
        const showsSilhouette = !!options.silhouetteImage || showsWoman;
        assert.equal(await page.locator('.control-title').textContent(), 'MATRIX CONTROLS');
        assert.equal(await page.locator('[data-silhouette-controls]').count(), showsSilhouette ? 1 : 0);
        assert.equal(await page.locator('[data-woman-controls]').count(), showsWoman ? 1 : 0);
        assert.equal(await page.locator('#walkToggle').count(), showsWoman ? 1 : 0);
        if (showsSilhouette) {
            await page.locator('#intervalMinSlider').evaluate((input) => {
                input.value = '3';
                input.dispatchEvent(new Event('input', { bubbles: true }));
            });
            assert.equal(await page.evaluate('silhouetteConfig.minInterval'), 3);
        }
        const panelBounds = await page.locator('#controls').boundingBox();
        const closeBounds = await page.getByRole('button', { name: 'Close matrix controls' }).boundingBox();
        assert.ok(closeBounds.x > panelBounds.x + panelBounds.width / 2);
        assert.ok(closeBounds.y < panelBounds.y + 40);
        await page.getByRole('button', { name: 'Close matrix controls' }).click();
        assert.equal(await page.locator('#controls').isVisible(), false);
        assert.equal(await page.locator('#controls [data-motion-toggle]').count(), 0);
        assert.equal(await page.locator('[data-motion-toggle]').isVisible(), true);
        assert.equal(await page.evaluate('animationRequested'), false);
        await page.mouse.dblclick(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), true);
        if (showsSilhouette) assert.equal(await page.locator('#intervalMinSlider').inputValue(), '3');
        await page.mouse.dblclick(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        assert.equal(await page.evaluate('animationRequested'), false);
        await page.mouse.dblclick(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), true);

        await page.goto('about:blank');
        await page.setContent(html);
        await page.touchscreen.tap(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.touchscreen.tap(300, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.touchscreen.tap(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        await page.touchscreen.tap(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), true);
        await page.locator('canvas').dispatchEvent('dblclick', { clientX: 10, clientY: 120 });
        assert.equal(await page.locator('#controls').isVisible(), true);
        await page.touchscreen.tap(10, 120);
        await page.touchscreen.tap(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), false);
        assert.equal(await page.evaluate('animationRequested'), false);
        await page.touchscreen.tap(10, 120);
        await page.touchscreen.tap(10, 120);
        assert.equal(await page.locator('#controls').isVisible(), true);
    }
    await page.locator('[data-motion-toggle]').click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction('!motionPreference.matches && animationTimer !== null');
    const timer = await page.evaluate('animationTimer');
    await page.getByRole('button', { name: 'Close matrix controls' }).click();
    assert.equal(await page.evaluate('animationTimer'), timer);
    assert.equal(await page.locator('[data-motion-toggle]').isVisible(), false);
    assert.equal(await page.evaluate('document.activeElement === canvas'), true);
    await page.mouse.dblclick(10, 120);
    assert.equal(await page.locator('#controls [data-motion-toggle]').isVisible(), true);
    await page.mouse.dblclick(10, 120);
    assert.equal(await page.locator('#controls').isVisible(), false);
    assert.equal(await page.evaluate('animationTimer'), timer);
    assert.deepEqual(errors, []);
});
