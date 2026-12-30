// Copyright (c) 2026 by Beardon Services, Inc.

import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import stylistic from '@stylistic/eslint-plugin';
import globals from 'globals';
import { parse } from 'parse5';

const inlineScripts = {
    preprocess(source) {
        const blocks = [];
        const parseErrors = [];
        function visit(node) {
            if (node.tagName === 'script') {
                if (!node.sourceCodeLocation?.endTag) throw new Error('Unclosed script in template');
                const start = node.sourceCodeLocation.startTag.endOffset;
                const end = node.sourceCodeLocation.endTag.startOffset;
                const error = parseErrors.find((entry) => entry.startOffset >= start && entry.startOffset <= end);
                if (error) throw new Error(`Invalid script markup at line ${ error.startLine }: ${ error.code }`);
                const lineStart = source.lastIndexOf('\n', start - 1) + 1;
                const padding = source.slice(0, start).replace(/[^\r\n]/g, ' ');
                const prefix = `${ padding.slice(0, lineStart) }{${ padding.slice(lineStart + 1) }`;
                const script = source.slice(start, end).replace(/\{\{\{[\s\S]*?\}\}\}|\{\{[\s\S]*?\}\}/g, (token) => {
                    const directive = /^\{\{\s*(?:[#/!^>]|else\b)/.test(token);
                    return token.replace(/[^\r\n]/g, (character, index) => !directive && index === 0 ? '0' : ' ');
                });
                blocks.push({ text: `${ prefix }${ script }\n}`, filename: `inline-${ blocks.length }.js` });
            }
            for (const child of node.childNodes || []) visit(child);
            if (node.content) visit(node.content);
        }
        visit(parse(source, { sourceCodeLocationInfo: true, onParseError: (error) => parseErrors.push(error) }));
        return blocks;
    },
    postprocess(messages) {
        return messages.flat();
    },
};

export default [
    { ignores: [ 'dist/**', 'node_modules/**', '.idea/**' ] },
    js.configs.recommended,
    {
        files: [ '**/*.{js,cjs,mjs,ts,cts,mts}' ],
        languageOptions: {
            globals: globals.node,
        },
        plugins: { '@stylistic': stylistic },
        rules: {
            '@stylistic/indent': [ 'error', 4, { SwitchCase: 1 } ],
            '@stylistic/keyword-spacing': 'error',
            '@stylistic/list-style': [ 'error', {
                overrides: {
                    '()': 'off',
                    '[]': 'off',
                    '{}': 'off',
                    '<>': 'off',
                    ArrayExpression: { singleLine: { spacing: 'always' } },
                    ArrayPattern: { singleLine: { spacing: 'always' } },
                    ExportNamedDeclaration: { singleLine: { spacing: 'always' } },
                    ImportAttributes: { singleLine: { spacing: 'always' } },
                    ImportDeclaration: { singleLine: { spacing: 'always' } },
                    ObjectExpression: { singleLine: { spacing: 'always' } },
                    ObjectPattern: { singleLine: { spacing: 'always' } },
                    TSEnumBody: { singleLine: { spacing: 'always' } },
                    TSInterfaceBody: { singleLine: { spacing: 'always' } },
                    TSTypeLiteral: { singleLine: { spacing: 'always' } },
                },
            } ],
            '@stylistic/quotes': [ 'error', 'single', { avoidEscape: true } ],
            '@stylistic/space-before-blocks': 'error',
            '@stylistic/space-infix-ops': 'error',
            'no-empty': [ 'error', { allowEmptyCatch: true } ],
            'no-extra-boolean-cast': 'off',
            'no-unused-vars': [ 'error', { args: 'none' } ],
        },
    },
    {
        files: [ 'test/browser/**/*.mjs' ],
        languageOptions: {
            globals: globals.browser,
        },
    },
    {
        files: [ 'src/**/*.hbs' ],
        plugins: { 'inline-scripts': { processors: { extract: inlineScripts } } },
        processor: 'inline-scripts/extract',
    },
    {
        files: [ '**/*.hbs/*.js' ],
        languageOptions: {
            globals: { ...Object.fromEntries(Object.keys(globals.node).map((name) => [ name, 'off' ])), ...globals.browser },
        },
    },
    {
        files: [ '**/*.{ts,cts,mts}' ],
        languageOptions: {
            parser: tsParser,
        },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-undef': 'off',
            'no-unused-vars': 'off',
            '@typescript-eslint/no-unused-vars': [ 'error', { args: 'none' } ],
        },
    },
];
