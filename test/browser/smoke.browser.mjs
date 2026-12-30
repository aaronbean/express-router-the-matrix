import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { chromium } from 'playwright';
import { theMatrixRoute } from 'express-router-the-matrix';

test('canvas renders and controls reflect and update configured ranges', async (t) => {
    const app = express();
    app.get('/matrix', theMatrixRoute({
        womanShowControls: true,
        womanAllowWalking: false,
        womanIntervalMin: 0.5,
        womanIntervalMax: 300.25,
        womanDurationMin: 0,
        womanDurationMax: 45.75,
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
        woman.active = true;
        woman.x = 0;
        woman.y = 408;
        woman.scale = 1;
        woman.direction = -1;
        drops[3] = 16;
        const fillText = ctx.fillText;
        let color;
        ctx.fillText = function (text, x, y) {
            if (x === 48 && y === 256) color = this.fillStyle;
        };
        draw(true);
        ctx.fillText = fillText;
        woman.active = false;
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
        woman.active = true;
        woman.spawnTime = performance.now();
        woman.despawnTime = performance.now() + 60000;
        woman.nextSpawnTime = performance.now() + 120000;
        drops[ 0 ] = -1000000000;
    })()`);
    const beforeClockChange = await page.evaluate('({ active: woman.active, spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })');
    for (const offset of [ 86400000, -86400000 ]) {
        await page.evaluate((value) => { window.wallClockOffset = value; }, offset);
        await page.waitForTimeout(80);
        assert.deepEqual(await page.evaluate('({ active: woman.active, spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })'), beforeClockChange);
    }
    await motionToggle.click();
    const beforePause = await page.evaluate('({ drop: drops[0], spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })');
    await page.evaluate(() => { window.motionTimeOffset += 5000; });
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate('drops[0]'), beforePause.drop);
    assert.equal(await motionToggle.textContent(), 'Resume animation');
    await motionToggle.click();
    const afterPause = await page.evaluate('({ spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })');
    for (const key of [ 'spawn', 'despawn', 'next' ]) {
        assert.ok(afterPause[ key ] - beforePause[ key ] >= 5000);
    }
    await page.waitForFunction(`drops[0] !== ${ beforePause.drop }`);

    await page.evaluate(() => window.setSimulatedVisibility(true));
    const beforeHidden = await page.evaluate('({ timer: animationTimer, drop: drops[0], spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })');
    assert.equal(beforeHidden.timer, null);
    await page.evaluate(() => { window.motionTimeOffset += 5000; });
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate('drops[0]'), beforeHidden.drop);
    await page.evaluate(() => window.setSimulatedVisibility(false));
    const afterHidden = await page.evaluate('({ timer: animationTimer, spawn: woman.spawnTime, despawn: woman.despawnTime, next: woman.nextSpawnTime })');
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
    assert.equal(await page.locator('#intervalMaxSlider').getAttribute('max'), '300.25');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('max'), '45.75');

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
    assert.equal(await page.locator('#durationMinVal').textContent(), '1.25s');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('min'), '1.25');
    assert.equal(await page.locator('#durationMinSlider').getAttribute('max'), '4');
    await page.locator('#walkToggle').check();
    assert.deepEqual(await page.evaluate('({ minInterval: womanConfig.minInterval, maxInterval: womanConfig.maxInterval, minDuration: womanConfig.minDuration, maxDuration: womanConfig.maxDuration, allowWalking: womanConfig.allowWalking })'), {
        minInterval: 12.5,
        maxInterval: 250,
        minDuration: 1.25,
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

    await page.goto(`http://127.0.0.1:${ address.port }/matrix?womanIntervalMax=20&womanDurationMax=10`);
    assert.equal(await page.locator('#intervalMaxSlider').getAttribute('max'), '120');
    assert.equal(await page.locator('#durationMaxSlider').getAttribute('max'), '30');
    assert.equal(await page.locator('#intervalMaxVal').textContent(), '20s');
    assert.equal(await page.locator('#durationMaxVal').textContent(), '10s');
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?womanEnabled=false`);
    assert.equal(await page.locator('#controls').count(), 0);
    assert.equal(await motionToggle.isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?womanEnabled=false`);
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
    await page.goto(`http://127.0.0.1:${ address.port }/matrix?characters=${ encodeURIComponent(graphemes.join('')) }`);
    assert.deepEqual(await page.evaluate('chars'), graphemes);
    await page.evaluate(`(() => {
        Math.random = () => 0.9;
        window.renderedCharacters = [];
        const fillText = ctx.fillText.bind(ctx);
        ctx.fillText = (text, ...args) => {
            window.renderedCharacters.push(text);
            fillText(text, ...args);
        };
    })()`);
    await page.waitForFunction(() => window.renderedCharacters.length > 0);
    assert.ok((await page.evaluate(() => window.renderedCharacters)).every((character) => character === '🇺🇸'));

    const fallbackPage = await context.newPage();
    fallbackPage.on('pageerror', (error) => errors.push(error.message));
    await fallbackPage.addInitScript(() => { Intl.Segmenter = undefined; });
    await fallbackPage.goto(`http://127.0.0.1:${ address.port }/matrix?characters=${ encodeURIComponent('A😀') }`);
    assert.deepEqual(await fallbackPage.evaluate('chars'), [ 'A', '😀' ]);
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
        woman.active = false;
        woman.nextSpawnTime = 0;
        womanConfig.allowWalking = false;
        updateWomanState();
        return { x: woman.x, y: woman.y };
    })()`), { x: 159.5, y: 225 });
    assert.equal(await highDpiPage.evaluate(`(() => {
        woman.active = true;
        woman.x = 0;
        woman.y = 408;
        woman.scale = 1;
        woman.direction = -1;
        drops[3] = 16;
        const fillText = ctx.fillText;
        let blur;
        ctx.fillText = function (text, x, y) {
            if (x === 48 && y === 256) blur = this.shadowBlur;
        };
        draw(true);
        ctx.fillText = fillText;
        return blur;
    })()`), 16);
    assert.equal(await highDpiPage.evaluate(`(() => {
        woman.active = false;
        Math.random = () => 0.99;
        drops[0] = 20;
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
