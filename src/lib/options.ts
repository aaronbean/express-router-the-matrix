import fs from 'node:fs';
import type { MatrixOptions } from '../types.js';
import c from './constants.js';

const optionTypes: Record<string, 'string' | 'number' | 'boolean'> = {
    backgroundColor: 'string',
    bg: 'string',
    background: 'string',
    rainAlpha: 'number',
    transparency: 'number',
    rainText: 'string',
    chars: 'string',
    addKatakanaRain: 'boolean',
    rainFontFamily: 'string',
    font: 'string',
    rainFontSize: 'number',
    size: 'number',
    rainInterval: 'number',
    pageTitle: 'string',
    title: 'string',
    rainColor: 'string',
    color: 'string',
    womanAllowWalking: 'boolean',
    silhouetteCooldown: 'number',
    cooldown: 'number',
    womanDressColor: 'string',
    womanDressGlowOpacity: 'number',
    silhouetteDurationMin: 'number',
    silhouetteDurationMax: 'number',
    womanEnabled: 'boolean',
    silhouetteEnabled: 'boolean',
    womanHairColor: 'string',
    womanHairGlowOpacity: 'number',
    silhouetteIntervalMin: 'number',
    silhouetteIntervalMax: 'number',
    silhouetteShadowBlur: 'number',
    showControls: 'boolean',
    enableControls: 'boolean',
    womanSkinColor: 'string',
    womanSkinGlowOpacity: 'number',
};

const numericRanges = {
    rainFontSize: [ 1, 512 ],
    size: [ 1, 512 ],
    rainInterval: [ 16, 60000 ],
    rainAlpha: [ 0, 1 ],
    transparency: [ 0, 1 ],
    womanDressGlowOpacity: [ 0, 1 ],
    womanHairGlowOpacity: [ 0, 1 ],
    womanSkinGlowOpacity: [ 0, 1 ],
    silhouetteCooldown: [ 0, 86400 ],
    cooldown: [ 0, 86400 ],
    silhouetteDurationMin: [ 0, 86400 ],
    silhouetteDurationMax: [ 0, 86400 ],
    silhouetteIntervalMin: [ 0, 86400 ],
    silhouetteIntervalMax: [ 0, 86400 ],
    silhouetteShadowBlur: [ 0, 512 ],
} satisfies Record<string, readonly [ number, number ]>;
const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const colorOptions = new Set([
    'backgroundColor',
    'bg',
    'background',
    'rainColor',
    'color',
    'womanDressColor',
    'womanHairColor',
    'womanSkinColor',
]);
const colorPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const optionAliases: Record<string, string[]> = {
    backgroundColor: [ 'bg', 'background' ],
    rainAlpha: [ 'transparency' ],
    rainText: [ 'chars' ],
    rainFontFamily: [ 'font' ],
    rainFontSize: [ 'size' ],
    pageTitle: [ 'title' ],
    rainColor: [ 'color' ],
    silhouetteCooldown: [ 'cooldown' ],
};

export class InvalidOptionError extends Error {}

function isNumericOption(key: string): key is keyof typeof numericRanges {
    return Object.prototype.hasOwnProperty.call(numericRanges, key);
}

function isKnownOption(key: string, query: boolean): boolean {
    return Object.prototype.hasOwnProperty.call(optionTypes, key) || (!query && (key === 'compile' || key === 'minify' || key === 'silhouetteImage'));
}

export function validateMatrixOptions(options: object, query = false): void {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
        throw new InvalidOptionError('Options must be an object');
    }

    for (const [ key, value ] of Object.entries(options)) {
        if (!isKnownOption(key, query)) throw new InvalidOptionError(`Unsupported option: ${ key }`);
        if (key === 'silhouetteImage') {
            if (value != null && !Buffer.isBuffer(value) && (typeof value !== 'string' || value.length === 0)) {
                throw new InvalidOptionError('Invalid option: silhouetteImage');
            }
            continue;
        }
        if (!Object.prototype.hasOwnProperty.call(optionTypes, key)) {
            if (value != null && (typeof value !== 'object' || Array.isArray(value))) {
                throw new InvalidOptionError(`Invalid option: ${ key }`);
            }
            continue;
        }
        if (!query && value == null) continue;
        if (typeof value === 'string' && query && value.length > 4096) {
            let length = 0;
            for (let index = 0; index < value.length; index++) {
                const codePoint = value.codePointAt(index);
                if (codePoint !== undefined && codePoint > 0xffff) index++;
                if (++length > 4096) throw new InvalidOptionError(`Option too long: ${ key }`);
            }
        }

        const type = optionTypes[ key ];
        if (type === 'string') {
            if (typeof value !== 'string' || (colorOptions.has(key) && !colorPattern.test(value))) {
                throw new InvalidOptionError(`Invalid option: ${ key }`);
            }
        } else if (type === 'boolean') {
            if (typeof value !== 'boolean' && value !== 'true' && value !== 'false' && value !== '1' && value !== '0') {
                throw new InvalidOptionError(`Invalid option: ${ key }`);
            }
        } else {
            if ((typeof value !== 'number' && (typeof value !== 'string' || !numericPattern.test(value))) ||
                !Number.isFinite(Number(value))) {
                throw new InvalidOptionError(`Invalid option: ${ key }`);
            }
            const number = Number(value);
            if (!isNumericOption(key)) throw new Error(`Missing numeric range for option: ${ key }`);
            const [ min, max ] = numericRanges[ key ];
            if (number < min || number > max) {
                throw new InvalidOptionError(`Invalid option: ${ key }`);
            }
        }
        if (!query) {
            const values = new Map(Object.entries(options));
            const durationMin = Number(values.get('silhouetteDurationMin') ?? c.DEFAULT_SILHOUETTE_DURATION_MIN);
            const durationMax = Number(values.get('silhouetteDurationMax') ?? c.DEFAULT_SILHOUETTE_DURATION_MAX);
            const intervalMin = Number(values.get('silhouetteIntervalMin') ?? c.DEFAULT_SILHOUETTE_INTERVAL_MIN);
            const intervalMax = Number(values.get('silhouetteIntervalMax') ?? c.DEFAULT_SILHOUETTE_INTERVAL_MAX);
            if (durationMin > durationMax || intervalMin > intervalMax) {
                throw new InvalidOptionError('Timing minimum cannot exceed maximum');
            }
        }
    }
}

export function loadSilhouetteImage(image: MatrixOptions['silhouetteImage']): Buffer | null {
    if (image == null) return null;
    let data: Buffer;
    if (Buffer.isBuffer(image)) {
        data = Buffer.from(image);
    } else {
        try {
            data = fs.readFileSync(image);
        } catch (error) {
            throw new InvalidOptionError('Unable to read PNG image', { cause: error });
        }
    }
    const signature = Buffer.from([ 137, 80, 78, 71, 13, 10, 26, 10 ]);
    if (data.length < 33 || !data.subarray(0, 8).equals(signature) ||
        data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') {
        throw new InvalidOptionError('Image must contain PNG data');
    }
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    if (!width || !height || width > 8192 || height > 8192 || width * height > 16777216) {
        throw new InvalidOptionError('PNG image dimensions exceed supported limits');
    }
    return data;
}

export function mergeMatrixOptions(options: MatrixOptions | null, query: object): MatrixOptions {
    const result: MatrixOptions = { ...options, ...query };
    const values = new Map(Object.entries(query));
    for (const [ key, aliases ] of Object.entries(optionAliases)) {
        if (values.has(key)) continue;
        const alias = aliases.find((name) => values.has(name));
        if (alias) Object.assign(result, { [ key ]: values.get(alias) });
    }
    return result;
}

export function normalizeNumericOptions(options: MatrixOptions | null): MatrixOptions {
    const result = { ...options };
    for (const key of Object.keys(numericRanges)) {
        if (isNumericOption(key)) {
            const value = result[ key ];
            if (typeof value === 'string') result[ key ] = Number(value);
        }
    }
    return result;
}
