import type { MatrixOptions } from '../types.js';
import c from './constants.js';

const optionTypes: Record<string, 'string' | 'number' | 'boolean'> = {
    backgroundColor: 'string',
    bg: 'string',
    background: 'string',
    alpha: 'number',
    transparency: 'number',
    characters: 'string',
    chars: 'string',
    fontFamily: 'string',
    font: 'string',
    fontSize: 'number',
    size: 'number',
    interval: 'number',
    pageTitle: 'string',
    title: 'string',
    textColor: 'string',
    color: 'string',
    womanAllowWalking: 'boolean',
    womanCooldown: 'number',
    cooldown: 'number',
    womanDressColor: 'string',
    womanDressGlowOpacity: 'number',
    womanDurationMin: 'number',
    womanDurationMax: 'number',
    womanEnabled: 'boolean',
    womanHairColor: 'string',
    womanHairGlowOpacity: 'number',
    womanIntervalMin: 'number',
    womanIntervalMax: 'number',
    womanShadowBlur: 'number',
    womanShowControls: 'boolean',
    showControls: 'boolean',
    womanSkinColor: 'string',
    womanSkinGlowOpacity: 'number',
};

const numericRanges = {
    fontSize: [ 1, 512 ],
    size: [ 1, 512 ],
    interval: [ 16, 60000 ],
    alpha: [ 0, 1 ],
    transparency: [ 0, 1 ],
    womanDressGlowOpacity: [ 0, 1 ],
    womanHairGlowOpacity: [ 0, 1 ],
    womanSkinGlowOpacity: [ 0, 1 ],
    womanCooldown: [ 0, 86400 ],
    cooldown: [ 0, 86400 ],
    womanDurationMin: [ 0, 86400 ],
    womanDurationMax: [ 0, 86400 ],
    womanIntervalMin: [ 0, 86400 ],
    womanIntervalMax: [ 0, 86400 ],
    womanShadowBlur: [ 0, 512 ],
} satisfies Record<string, readonly [ number, number ]>;
const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const colorOptions = new Set([
    'backgroundColor',
    'bg',
    'background',
    'textColor',
    'color',
    'womanDressColor',
    'womanHairColor',
    'womanSkinColor',
]);
const colorPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const optionAliases: Record<string, string[]> = {
    backgroundColor: [ 'bg', 'background' ],
    alpha: [ 'transparency' ],
    characters: [ 'chars' ],
    fontFamily: [ 'font' ],
    fontSize: [ 'size' ],
    pageTitle: [ 'title' ],
    textColor: [ 'color' ],
    womanCooldown: [ 'cooldown' ],
    womanShowControls: [ 'showControls' ],
};

export class InvalidOptionError extends Error {}

function isNumericOption(key: string): key is keyof typeof numericRanges {
    return Object.prototype.hasOwnProperty.call(numericRanges, key);
}

function isKnownOption(key: string, query: boolean): boolean {
    return Object.prototype.hasOwnProperty.call(optionTypes, key) || (!query && (key === 'compile' || key === 'minify'));
}

export function validateMatrixOptions(options: object, query = false): void {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
        throw new InvalidOptionError('Options must be an object');
    }

    for (const [ key, value ] of Object.entries(options)) {
        if (!isKnownOption(key, query)) throw new InvalidOptionError(`Unsupported option: ${ key }`);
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
            const durationMin = Number(values.get('womanDurationMin') ?? c.DEFAULT_WOMAN_DURATION_MIN);
            const durationMax = Number(values.get('womanDurationMax') ?? c.DEFAULT_WOMAN_DURATION_MAX);
            const intervalMin = Number(values.get('womanIntervalMin') ?? c.DEFAULT_WOMAN_INTERVAL_MIN);
            const intervalMax = Number(values.get('womanIntervalMax') ?? c.DEFAULT_WOMAN_INTERVAL_MAX);
            if (durationMin > durationMax || intervalMin > intervalMax) {
                throw new InvalidOptionError('Timing minimum cannot exceed maximum');
            }
        }
    }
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
