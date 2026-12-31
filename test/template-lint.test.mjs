import assert from 'node:assert/strict';
import test from 'node:test';
import { ESLint } from 'eslint';

test('template scripts are linted with original locations and browser globals', async () => {
    const eslint = new ESLint();
    const source = [
        '<script>',
        '    const value = {{rainFontSize}};',
        '    {{#if showControls}}',
        '    window.alert(value);',
        '    missingIdentifier(value);',
        '    {{/if}}',
        '</script>',
    ].join('\n');
    const [ result ] = await eslint.lintText(source, { filePath: 'src/lib/the_matrix.hbs' });
    assert.deepEqual(result.messages.map(({ ruleId, line, column }) => ({ ruleId, line, column })), [
        { ruleId: 'no-undef', line: 5, column: 5 },
    ]);

    const [ invalid ] = await eslint.lintText('<script>window.alert(1)', { filePath: 'src/lib/the_matrix.hbs' });
    assert.equal(invalid.fatalErrorCount, 1);
    assert.match(invalid.messages[ 0 ].message, /Unclosed script/);
});
