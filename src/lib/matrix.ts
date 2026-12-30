// Copyright (c) 2025-2026 by Aaron Bean.

import fs from 'node:fs';
import Handlebars from 'handlebars';
import path from 'node:path';
import type { MinifierOptions } from 'html-minifier' with { 'resolution-mode': 'import' };
import type { MatrixOptions } from '../types.js';

import c from './constants.js';
import { normalizeNumericOptions, validateMatrixOptions } from './options.js';

const handlebars = Handlebars.create();
handlebars.registerHelper('jsonForScript', (value: unknown) =>
    JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) =>
        `\\u${ character.charCodeAt(0).toString(16).padStart(4, '0') }`));

let defaultTemplate: Handlebars.TemplateDelegate | null = null;

export async function buildHtml(templateName: string, dataOptions: MatrixOptions | null = null,
    compileOptions: Parameters<typeof Handlebars.compile>[1] | null = null, doMinify = true,
    minifyOptions: MinifierOptions | null = null): Promise<string | null> {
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
    const defaultCharacters = c.KATAKANA + c.LATIN + c.NUMBERS;
    dataOptions = dataOptions || { };
    const backgroundColor = dataOptions.backgroundColor || dataOptions.bg || dataOptions.background || c.DEFAULT_BACKGROUND_COLOR;
    const womanDressColor = dataOptions.womanDressColor || c.DEFAULT_WOMAN_DRESS_COLOR;
    const womanEnabled = ((dataOptions.womanEnabled === false) || (dataOptions.womanEnabled === 'false') || (dataOptions.womanEnabled === '0')) ? false : c.DEFAULT_WOMAN_ENABLED;
    const womanHairColor = dataOptions.womanHairColor || c.DEFAULT_WOMAN_HAIR_COLOR;
    const womanSkinColor = dataOptions.womanSkinColor || c.DEFAULT_WOMAN_SKIN_COLOR;
    const showControls = dataOptions.womanShowControls ?? dataOptions.showControls ?? c.DEFAULT_WOMAN_SHOW_CONTROLS;
    const controlsEnabled = womanEnabled && (showControls === true || showControls === 'true' || showControls === '1');
    return {
        ...dataOptions,
        backgroundColor,
        backgroundRgb: { ...hexToRgb(backgroundColor), a: dataOptions.alpha ?? dataOptions.transparency ?? c.DEFAULT_ALPHA_TRANSPARENCY },
        characters: dataOptions.characters || dataOptions.chars || defaultCharacters,
        womanAllowWalking: ((dataOptions.womanAllowWalking === false) || (dataOptions.womanAllowWalking === 'false') || (dataOptions.womanAllowWalking === '0')) ? false : c.DEFAULT_WOMAN_ALLOW_WALKING,
        womanCooldown: dataOptions.womanCooldown ?? dataOptions.cooldown ?? c.DEFAULT_WOMAN_COOLDOWN,
        womanDress: { color: womanDressColor, glowRgb: { ...hexToRgb(womanDressColor), a: dataOptions.womanDressGlowOpacity ?? c.DEFAULT_WOMAN_DRESS_GLOW_OPACITY } },
        womanDuration: { min: dataOptions.womanDurationMin ?? c.DEFAULT_WOMAN_DURATION_MIN, max: dataOptions.womanDurationMax ?? c.DEFAULT_WOMAN_DURATION_MAX },
        womanHair: { color: womanHairColor, glowRgb: { ...hexToRgb(womanHairColor), a: dataOptions.womanHairGlowOpacity ?? c.DEFAULT_WOMAN_HAIR_GLOW_OPACITY } },
        womanInterval: { min: dataOptions.womanIntervalMin ?? c.DEFAULT_WOMAN_INTERVAL_MIN, max: dataOptions.womanIntervalMax ?? c.DEFAULT_WOMAN_INTERVAL_MAX },
        womanShadowBlur: dataOptions.womanShadowBlur ?? c.DEFAULT_WOMAN_SHADOW_BLUR,
        womanEnabled,
        womanShowControls: controlsEnabled,
        showControls: controlsEnabled,
        womanSkin: { color: womanSkinColor, glowRgb: { ...hexToRgb(womanSkinColor), a: dataOptions.womanSkinGlowOpacity ?? c.DEFAULT_WOMAN_SKIN_GLOW_OPACITY } },
        fontFamily: dataOptions.fontFamily || dataOptions.font || c.DEFAULT_FONT_FAMILY,
        fontSize: dataOptions.fontSize || dataOptions.size || c.DEFAULT_FONT_SIZE,
        interval: dataOptions.interval || c.DEFAULT_INTERVAL,
        pageTitle: dataOptions.pageTitle || dataOptions.title || c.DEFAULT_PAGE_TITLE,
        textColor: dataOptions.textColor || dataOptions.color || c.DEFAULT_TEXT_COLOR,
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

async function minifyHtml(html: string, minifyOptions: MinifierOptions | null): Promise<string | null> {
    const DEFAULT_MINIFY_OPTIONS = { collapseWhitespace: true, minifyCSS: true, minifyJS: true, removeComments: true,removeOptionalTags: false, removeRedundantAttributes: true, removeDefaultTypeAttributes: true,removeTagWhitespace: true, useShortDoctype: true };
    if (!html) return null;
    minifyOptions = minifyOptions || DEFAULT_MINIFY_OPTIONS;
    try {
        const { minify } = await import('html-minifier');
        return await minify(html, minifyOptions);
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
