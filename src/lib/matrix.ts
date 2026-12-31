// Copyright (c) 2025-2026 by Aaron Bean. 

import fs from 'node:fs';
import Handlebars from 'handlebars';
import path from 'node:path';
import type { MatrixOptions } from '../types.js';

import c from './constants.js';
import { loadSilhouetteImage, normalizeNumericOptions, validateMatrixOptions } from './options.js';

const handlebars = Handlebars.create();
handlebars.registerHelper('jsonForScript', (value: unknown) =>
    JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) =>
        `\\u${ character.charCodeAt(0).toString(16).padStart(4, '0') }`));

let defaultTemplate: Handlebars.TemplateDelegate | null = null;

export async function buildHtml(templateName: string, dataOptions: MatrixOptions | null = null,
    compileOptions: Parameters<typeof Handlebars.compile>[1] | null = null, doMinify = true,
    minifyOptions: MatrixOptions['minify'] = null): Promise<string | null> {
    if (dataOptions) validateMatrixOptions(dataOptions);
    let template = compileOptions ? null : defaultTemplate;
    if (!template) {
        const source = await readHandlebarsTemplate(c.TEMPLATE_NAME);
        if (!source) return null;
        template = compileTemplate(source, compileOptions);
        if (!template) return null;
        if (!compileOptions) defaultTemplate = template;
    }
    let html: string | null = template(buildTemplateData(normalizeNumericOptions(dataOptions)));
    if (doMinify) html = await minifyHtml(html, minifyOptions);
    return !!html ? html : null;
}

function buildTemplateData(dataOptions: MatrixOptions | null) {
    dataOptions = dataOptions || { };
    const rainText = dataOptions.rainText || dataOptions.chars || c.LATIN + c.NUMBERS;
    const configuredAddKatakana = dataOptions.addKatakanaRain ?? c.DEFAULT_ADD_KATAKANA_RAIN;
    const addKatakana = configuredAddKatakana === true || configuredAddKatakana === 'true' || configuredAddKatakana === '1';
    const katakanaLength = addKatakana
        ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(rainText)).length * 3
        : 0;
    const backgroundColor = dataOptions.backgroundColor || dataOptions.bg || dataOptions.background || c.DEFAULT_BACKGROUND_COLOR;
    const womanDressColor = dataOptions.womanDressColor || c.DEFAULT_WOMAN_DRESS_COLOR;
    const configuredWomanEnabled = dataOptions.womanEnabled ?? c.DEFAULT_WOMAN_ENABLED;
    const womanEnabled = configuredWomanEnabled === true || configuredWomanEnabled === 'true' || configuredWomanEnabled === '1';
    const silhouetteEnabled = dataOptions.silhouetteEnabled !== false && dataOptions.silhouetteEnabled !== 'false' &&
        dataOptions.silhouetteEnabled !== '0' && c.DEFAULT_SILHOUETTE_ENABLED;
    const womanHairColor = dataOptions.womanHairColor || c.DEFAULT_WOMAN_HAIR_COLOR;
    const womanSkinColor = dataOptions.womanSkinColor || c.DEFAULT_WOMAN_SKIN_COLOR;
    const configuredEnableControls = dataOptions.enableControls ?? c.DEFAULT_ENABLE_CONTROLS;
    const enableControls = configuredEnableControls === true || configuredEnableControls === 'true' || configuredEnableControls === '1';
    const showControls = dataOptions.showControls ?? c.DEFAULT_SHOW_CONTROLS;
    const controlsEnabled = enableControls && (showControls === true || showControls === 'true' || showControls === '1');
    const image = loadSilhouetteImage(dataOptions.silhouetteImage);
    const useWoman = silhouetteEnabled && womanEnabled && !image;
    return {
        ...dataOptions,
        imageDataUrl: silhouetteEnabled && image ? `data:image/png;base64,${ image.toString('base64') }` : null,
        imageEnabled: silhouetteEnabled && !!image,
        backgroundColor,
        backgroundRgb: { ...hexToRgb(backgroundColor), a: dataOptions.rainAlpha ?? dataOptions.transparency ?? c.DEFAULT_RAIN_ALPHA },
        rainText,
        katakanaCharacters: addKatakana ? c.KATAKANA : '',
        katakanaLength,
        womanAllowWalking: useWoman && dataOptions.womanAllowWalking !== false && dataOptions.womanAllowWalking !== 'false' &&
            dataOptions.womanAllowWalking !== '0' && c.DEFAULT_WOMAN_ALLOW_WALKING,
        silhouetteCooldown: dataOptions.silhouetteCooldown ?? dataOptions.cooldown ?? c.DEFAULT_SILHOUETTE_COOLDOWN,
        womanDress: { color: womanDressColor, glowRgb: { ...hexToRgb(womanDressColor), a: dataOptions.womanDressGlowOpacity ?? c.DEFAULT_WOMAN_DRESS_GLOW_OPACITY } },
        silhouetteDuration: { min: dataOptions.silhouetteDurationMin ?? c.DEFAULT_SILHOUETTE_DURATION_MIN, max: dataOptions.silhouetteDurationMax ?? c.DEFAULT_SILHOUETTE_DURATION_MAX },
        womanHair: { color: womanHairColor, glowRgb: { ...hexToRgb(womanHairColor), a: dataOptions.womanHairGlowOpacity ?? c.DEFAULT_WOMAN_HAIR_GLOW_OPACITY } },
        silhouetteInterval: { min: dataOptions.silhouetteIntervalMin ?? c.DEFAULT_SILHOUETTE_INTERVAL_MIN, max: dataOptions.silhouetteIntervalMax ?? c.DEFAULT_SILHOUETTE_INTERVAL_MAX },
        silhouetteShadowBlur: dataOptions.silhouetteShadowBlur ?? c.DEFAULT_SILHOUETTE_SHADOW_BLUR,
        womanEnabled: useWoman,
        silhouetteEnabled: silhouetteEnabled && (!!image || womanEnabled),
        showControls: controlsEnabled,
        enableControls,
        womanSkin: { color: womanSkinColor, glowRgb: { ...hexToRgb(womanSkinColor), a: dataOptions.womanSkinGlowOpacity ?? c.DEFAULT_WOMAN_SKIN_GLOW_OPACITY } },
        rainFontFamily: dataOptions.rainFontFamily || dataOptions.font || c.DEFAULT_RAIN_FONT_FAMILY,
        rainFontSize: dataOptions.rainFontSize || dataOptions.size || c.DEFAULT_RAIN_FONT_SIZE,
        rainInterval: dataOptions.rainInterval || c.DEFAULT_RAIN_INTERVAL,
        pageTitle: dataOptions.pageTitle || dataOptions.title || c.DEFAULT_PAGE_TITLE,
        rainColor: dataOptions.rainColor || dataOptions.color || c.DEFAULT_RAIN_COLOR,
        ...c.DEFAULT_DATA_OPTIONS,
    };
}

function compileTemplate(source: string, compileOptions: Parameters<typeof Handlebars.compile>[1] | null) {
    compileOptions = { ...compileOptions, noEscape: false,knownHelpers: { ...compileOptions?.knownHelpers, jsonForScript: true } };
    if (!source) return null;
    try {
        return handlebars.compile(source, compileOptions);
    } catch (e) {
        console.error('Error compiling template', e);
        return null;
    }
}

function hexToRgb(hex: string) {
    if (!hex) return null;
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((x) => x + x).join('');
    const bigint = parseInt(hex, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return { r, g, b };
}

async function minifyHtml(html: string, minifyOptions: MatrixOptions['minify']): Promise<string | null> {
    if (!html) return null;
    try {
        const { default: minifier } = await import('@minify-html/node');
        const options = minifyOptions || {
            minify_css: true,
            minify_js: true,
            keep_closing_tags: true,
            keep_html_and_head_opening_tags: true,
        };
        const nativeOptions = { ...options, minify_css: true };
        if (options.minify_js === true) {
            const openingTag = '<script>';
            const openingIndex = html.indexOf(openingTag);
            const scriptStart = openingIndex + openingTag.length;
            const scriptEnd = html.indexOf('</script>', scriptStart);
            if (openingIndex === -1 || scriptEnd === -1) throw new Error('Matrix script block not found');
            const { minify } = await import('terser');
            const scriptOptions = { format: { comments: false, inline_script: true } };
            const script = await minify(html.slice(scriptStart, scriptEnd), scriptOptions);
            if (!script.code) throw new Error('Failed to minify matrix JavaScript');
            html = html.slice(0, scriptStart) + script.code + html.slice(scriptEnd);
            nativeOptions.minify_js = false;
        }
        return minifier.minify(Buffer.from(html), nativeOptions).toString('utf8');
    } catch (e) {
        console.error('Error minifying HTML', e);
        return null;
    }
}

async function readHandlebarsTemplate(templateName: string, templateExtension = 'hbs'): Promise<string | null> {
    if (!templateName) return null;
    const templateFileName = `${ templateName }.${ templateExtension }`;
    try {
        return fs.readFileSync(path.join(__dirname, templateFileName), 'utf8').toString();
    } catch (e) {
        console.error(`Error reading template: ${ templateFileName }`, e);
        return null;
    }
}
