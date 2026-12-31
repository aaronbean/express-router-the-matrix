import type Handlebars = require('handlebars');
import type { minify } from '@minify-html/node';

type NumericOption = number | string;
type BooleanOption = boolean | string;

export interface MatrixOptions {
    backgroundColor?: string;
    bg?: string;
    background?: string;
    rainAlpha?: NumericOption;
    transparency?: NumericOption;
    rainText?: string;
    chars?: string;
    addKatakanaRain?: BooleanOption;
    rainFontFamily?: string;
    font?: string;
    rainFontSize?: NumericOption;
    size?: NumericOption;
    rainInterval?: NumericOption;
    pageTitle?: string;
    title?: string;
    rainColor?: string;
    color?: string;
    showControls?: BooleanOption;
    enableControls?: BooleanOption;
    silhouetteImage?: string | Buffer | null;
    silhouetteEnabled?: BooleanOption;
    womanAllowWalking?: BooleanOption;
    silhouetteCooldown?: NumericOption;
    cooldown?: NumericOption;
    womanDressColor?: string;
    womanDressGlowOpacity?: NumericOption;
    silhouetteDurationMin?: NumericOption;
    silhouetteDurationMax?: NumericOption;
    womanEnabled?: BooleanOption;
    womanHairColor?: string;
    womanHairGlowOpacity?: NumericOption;
    silhouetteIntervalMin?: NumericOption;
    silhouetteIntervalMax?: NumericOption;
    silhouetteShadowBlur?: NumericOption;
    womanSkinColor?: string;
    womanSkinGlowOpacity?: NumericOption;
    compile?: Parameters<typeof Handlebars.compile>[1] | null;
    minify?: Parameters<typeof minify>[1] | null;
}

export interface MatrixRequest {
    query: object;
}

export interface MatrixResponse {
    status(code: number): unknown;
    send(body: string): unknown;
}
