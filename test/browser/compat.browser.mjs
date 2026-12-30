import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { chromium, firefox, webkit } from 'playwright';
import { theMatrixRoute } from 'express-router-the-matrix';

let server;
let address;

before(async () => {
    const app = express();
    app.get('/matrix', theMatrixRoute({ womanShowControls: true }));
    server = await new Promise((resolve, reject) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
        listening.once('error', reject);
    });
    address = `http://127.0.0.1:${ server.address().port }/matrix`;
});

after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

for (const [ name, engine ] of [ [ 'Chromium', chromium ], [ 'Firefox', firefox ], [ 'WebKit', webkit ] ]) {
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
        const response = await page.goto(`${ address }?characters=${ encodeURIComponent(input) }`);
        assert.equal(response.status(), 200);
        const hasSegmenter = await page.evaluate('typeof Intl.Segmenter === "function"');
        assert.deepEqual(await page.evaluate('chars'), hasSegmenter ? [ 'A', '👩🏽‍💻', 'e\u0301' ] : Array.from(input));
        assert.deepEqual(await page.evaluate('({ width: canvas.width, height: canvas.height, columns: drops.length })'), {
            width: 640,
            height: 480,
            columns: 20,
        });

        const toggle = page.locator('[data-motion-toggle]');
        assert.equal(await toggle.textContent(), 'Resume animation');
        const initialDrop = await page.evaluate('drops[0]');
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate('drops[0]'), initialDrop);
        await page.evaluate('window.motionChangeCount = 0; motionPreference.addEventListener("change", () => window.motionChangeCount++)');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.waitForFunction('window.motionChangeCount >= 1 && !motionPreference.matches');
        assert.equal(await page.evaluate('animationTimer'), null);
        await toggle.click();
        await page.waitForFunction(`drops[0] !== ${ initialDrop }`);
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
        await toggle.click();

        const status = page.locator('[data-canvas-status]');
        assert.equal(await status.isVisible(), false);
        assert.equal(await page.evaluate('canvas.dispatchEvent(new Event("contextlost", { cancelable: true }))'), true);
        assert.equal(await status.isVisible(), true);
        assert.equal(await toggle.isDisabled(), true);
        assert.equal(await page.locator('#walkToggle').isDisabled(), true);
        assert.equal(await page.evaluate('animationTimer'), null);
        const lostDrop = await page.evaluate('drops[0]');
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate('drops[0]'), lostDrop);
        await page.evaluate('ctx.setTransform(1, 0, 0, 1, 0, 0); canvas.dispatchEvent(new Event("contextrestored"))');
        assert.equal(await status.isVisible(), false);
        assert.equal(await toggle.isEnabled(), true);
        assert.equal(await page.locator('#walkToggle').isEnabled(), true);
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
        assert.equal(await unavailable.evaluate('animationTimer'), null);
        await unavailable.close();
        assert.deepEqual(errors, []);
    });
}
