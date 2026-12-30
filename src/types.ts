import type Handlebars = require('handlebars');
import type { MinifierOptions } from 'html-minifier' with { 'resolution-mode': 'import' };

type NumericOption = number | string;
type BooleanOption = boolean | string;

export interface MatrixOptions {
    backgroundColor?: string;
    bg?: string;
    background?: string;
    alpha?: NumericOption;
    transparency?: NumericOption;
    characters?: string;
    chars?: string;
    fontFamily?: string;
    font?: string;
    fontSize?: NumericOption;
    size?: NumericOption;
    interval?: NumericOption;
    pageTitle?: string;
    title?: string;
    textColor?: string;
    color?: string;
    womanAllowWalking?: BooleanOption;
    womanCooldown?: NumericOption;
    cooldown?: NumericOption;
    womanDressColor?: string;
    womanDressGlowOpacity?: NumericOption;
    womanDurationMin?: NumericOption;
    womanDurationMax?: NumericOption;
    womanEnabled?: BooleanOption;
    womanHairColor?: string;
    womanHairGlowOpacity?: NumericOption;
    womanIntervalMin?: NumericOption;
    womanIntervalMax?: NumericOption;
    womanShadowBlur?: NumericOption;
    womanShowControls?: BooleanOption;
    showControls?: BooleanOption;
    womanSkinColor?: string;
    womanSkinGlowOpacity?: NumericOption;
    compile?: Parameters<typeof Handlebars.compile>[1] | null;
    minify?: MinifierOptions | null;
}

export interface MatrixRequest {
    query: object;
}

export interface MatrixResponse {
    status(code: number): unknown;
    send(body: string): unknown;
}
