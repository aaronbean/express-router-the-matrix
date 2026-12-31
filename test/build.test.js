const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const test = require('node:test');

function createFixture(t) {
    const root = path.resolve(__dirname, '..');
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-build-'));
    t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
    for (const name of [ 'src', 'scripts' ]) {
        fs.cpSync(path.join(root, name), path.join(fixture, name), { recursive: true });
    }
    for (const name of [ 'package.json', 'tsconfig.json' ]) {
        fs.copyFileSync(path.join(root, name), path.join(fixture, name));
    }
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(fixture, 'node_modules'), 'junction');
    return fixture;
}

test('build validates arguments and preserves output on failure', async (t) => {
    const fixture = createFixture(t);
    fs.mkdirSync(path.join(fixture, 'dist', 'old'), { recursive: true });
    fs.writeFileSync(path.join(fixture, 'dist', 'old', 'stale.js'), 'stale');

    const buildScript = path.join(fixture, 'scripts', 'build.js');
    function runBuild(args, preload) {
        return spawnSync(process.execPath, [ ...(preload ? [ '-r', preload ] : []), buildScript, ...args ], {
            cwd: fixture,
            encoding: 'utf8',
        });
    }
    const build = runBuild([ '--pageTitle', 'Fresh Build' ]);
    assert.equal(build.status, 0, build.stderr || build.stdout);
    assert.equal(fs.existsSync(path.join(fixture, 'dist', 'old', 'stale.js')), false);
    assert.ok(fs.existsSync(path.join(fixture, 'dist', 'index.js')));
    assert.ok(fs.existsSync(path.join(fixture, 'dist', 'index.mjs')));
    assert.ok(fs.existsSync(path.join(fixture, 'dist', 'lib', 'the_matrix.hbs')));
    assert.deepEqual(
        fs.readFileSync(path.join(fixture, 'dist', 'silhouette_example.png')),
        fs.readFileSync(path.join(fixture, 'src', 'lib', 'silhouette_example.png')),
    );
    const standalone = fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8');
    assert.match(standalone, /<title>Fresh Build<\/title>/);
    assert.doesNotMatch(standalone, /[\r\n]/);
    const { buildHtml } = require(path.join(fixture, 'dist', 'lib', 'matrix'));
    assert.equal(standalone, await buildHtml('the_matrix', { pageTitle: 'Fresh Build' }));
    assert.ok(standalone.length < (await buildHtml('the_matrix', { pageTitle: 'Fresh Build' }, null, false)).length);
    const { theMatrixRoute } = require(path.join(fixture, 'dist', 'index'));
    let served;
    await theMatrixRoute({ pageTitle: 'Fresh Build' })({ query: {} }, {
        status(code) { assert.fail(`Unexpected status: ${ code }`); },
        send(html) { served = html; },
    });
    assert.equal(standalone, served);

    const equalsBuild = runBuild([ '--pageTitle=--Example' ]);
    assert.equal(equalsBuild.status, 0, equalsBuild.stderr || equalsBuild.stdout);
    const html = fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8');
    assert.match(html, /<title>--Example<\/title>/);

    for (const [ args, message ] of [
        [ [ '--pageTitle' ], /Missing value for --pageTitle/ ],
        [ [ '--pageTitle', '--rainFontSize', '8' ], /Missing value for --pageTitle/ ],
        [ [ '--pageTitle=' ], /Missing value for --pageTitle/ ],
        [ [ 'unexpected' ], /Unexpected argument/ ],
        [ [ '--pageTitle', 'one', '--pageTitle=two' ], /Repeated option/ ],
        [ [ '--compile', 'value' ], /Unsupported command-line option/ ],
    ]) {
        const failed = runBuild(args);
        assert.notEqual(failed.status, 0);
        assert.match(failed.stderr, message);
        assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), html);
    }

    const unknown = runBuild([ '--unknown', 'value' ]);
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /Unsupported option: unknown/);
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), html);

    const failRename = path.join(fixture, 'fail-rename.cjs');
    fs.writeFileSync(failRename, `
        const fs = require('node:fs/promises');
        const path = require('node:path');
        const rename = fs.rename;
        fs.rename = async (from, to) => {
            if (path.basename(from) === 'output' && path.basename(to) === 'dist') throw new Error('injected installation failure');
            return rename(from, to);
        };
    `);
    const failedInstall = runBuild([], failRename);
    assert.notEqual(failedInstall.status, 0);
    assert.match(failedInstall.stderr, /injected installation failure/);
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), html);

    fs.writeFileSync(failRename, `
        const fs = require('node:fs/promises');
        const path = require('node:path');
        const rename = fs.rename;
        fs.rename = async (from, to) => {
            if ([ 'output', 'previous-dist' ].includes(path.basename(from)) && path.basename(to) === 'dist') {
                throw new Error('injected rename failure');
            }
            return rename(from, to);
        };
    `);
    const failedRestore = runBuild([], failRename);
    assert.notEqual(failedRestore.status, 0);
    assert.match(failedRestore.stderr, /previous output is at/);
    const backups = fs.readdirSync(fixture).filter((name) => name.startsWith('.matrix-build-'));
    assert.equal(backups.length, 1);
    const backup = path.join(fixture, backups[ 0 ], 'previous-dist');
    assert.equal(fs.readFileSync(path.join(backup, 'the_matrix.html'), 'utf8'), html);
    fs.renameSync(backup, path.join(fixture, 'dist'));
    fs.rmSync(path.join(fixture, backups[ 0 ]), { recursive: true, force: true });

    const lockPath = path.join(fixture, '.matrix-build.lock');
    fs.writeFileSync(lockPath, 'existing owner');
    fs.writeFileSync(failRename, 'let calls = 0; Date.now = () => calls++ === 0 ? 0 : 61000;');
    const locked = runBuild([], failRename);
    assert.notEqual(locked.status, 0);
    assert.match(locked.stderr, /Timed out waiting for build lock/);
    assert.equal(fs.readFileSync(lockPath, 'utf8'), 'existing owner');
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), html);
    fs.unlinkSync(lockPath);

    fs.appendFileSync(path.join(fixture, 'src', 'index.ts'), '\nconst invalidBuildType: string = 1;\n');
    const failedCompile = runBuild([]);
    assert.notEqual(failedCompile.status, 0);
    assert.match(failedCompile.stderr, /TypeScript compilation failed/);
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), html);
    assert.deepEqual(fs.readdirSync(fixture).filter((name) => name.startsWith('.matrix-build-')), []);
    assert.equal(fs.existsSync(path.join(fixture, '.matrix-build.lock')), false);
});

test('concurrent builds wait for the active build to finish', async (t) => {
    const fixture = createFixture(t);
    const buildScript = path.join(fixture, 'scripts', 'build.js');
    const marker = path.join(fixture, 'installing');
    const release = path.join(fixture, 'release');
    const preload = path.join(fixture, 'hold-install.cjs');
    fs.mkdirSync(path.join(fixture, 'dist'));
    fs.writeFileSync(path.join(fixture, 'dist', 'old.txt'), 'old');
    fs.writeFileSync(preload, `
        const fs = require('node:fs/promises');
        const path = require('node:path');
        const rename = fs.rename;
        fs.rename = async (from, to) => {
            if (path.basename(from) === 'output' && path.basename(to) === 'dist') {
                await fs.writeFile(${ JSON.stringify(marker) }, 'waiting');
                for (;;) {
                    try { await fs.access(${ JSON.stringify(release) }); break; }
                    catch (error) {
                        if (error.code !== 'ENOENT') throw error;
                        await new Promise((resolve) => setTimeout(resolve, 50));
                    }
                }
            }
            return rename(from, to);
        };
    `);
    function launch(args, script) {
        const child = spawn(process.execPath, [ ...(script ? [ '-r', script ] : []), buildScript, ...args ], { cwd: fixture });
        let output = '';
        child.stdout.on('data', (data) => { output += data; });
        child.stderr.on('data', (data) => { output += data; });
        const done = new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('close', (code) => resolve({ code, output }));
        });

        return { child, done };
    }

    const first = launch([ '--pageTitle', 'First' ], preload);
    let second;
    try {
        const deadline = Date.now() + 30000;
        while (!fs.existsSync(marker)) {
            if (first.child.exitCode !== null) assert.fail(`First build exited early: ${ (await first.done).output }`);
            if (Date.now() >= deadline) assert.fail('First build did not reach installation');
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
        second = launch([ '--pageTitle', 'Second' ]);
        await new Promise((resolve) => setTimeout(resolve, 500));
        assert.equal(second.child.exitCode, null);
        assert.equal(fs.readdirSync(fixture).filter((name) => name.startsWith('.matrix-build-')).length, 1);
        fs.writeFileSync(release, 'continue');
        const [ firstResult, secondResult ] = await Promise.all([ first.done, second.done ]);
        assert.equal(firstResult.code, 0, firstResult.output);
        assert.equal(secondResult.code, 0, secondResult.output);
        assert.match(fs.readFileSync(path.join(fixture, 'dist', 'the_matrix.html'), 'utf8'), /<title>Second<\/title>/);
        assert.equal(fs.existsSync(path.join(fixture, '.matrix-build.lock')), false);
        assert.deepEqual(fs.readdirSync(fixture).filter((name) => name.startsWith('.matrix-build-')), []);
    } finally {
        for (const run of [ first, second ]) {
            if (run && run.child.exitCode === null) run.child.kill();
        }
        await Promise.all([ first.done, ...(second ? [ second.done ] : []) ]);
    }
});

test('interrupted builds can be recovered without guessing or overwriting', (t) => {
    const fixture = createFixture(t);
    const script = path.join(fixture, 'scripts', 'build.js');
    const preload = path.join(fixture, 'interrupt.cjs');
    function runBuild(args, hook) {
        return spawnSync(process.execPath, [ ...(hook ? [ '-r', hook ] : []), script, ...args ], { cwd: fixture, encoding: 'utf8' });
    }

    const noBackup = runBuild([ '--recover' ]);
    assert.notEqual(noBackup.status, 0);
    assert.match(noBackup.stderr, /No previous build backup found/);
    const extraArgs = runBuild([ '--recover', '--pageTitle', 'ignored' ]);
    assert.notEqual(extraArgs.status, 0);
    assert.match(extraArgs.stderr, /--recover must be used without other arguments/);

    fs.mkdirSync(path.join(fixture, 'dist'));
    fs.writeFileSync(path.join(fixture, 'dist', 'old.txt'), 'previous build');
    fs.writeFileSync(preload, `
        const fs = require('node:fs/promises');
        const path = require('node:path');
        const rename = fs.rename;
        fs.rename = async (from, to) => {
            await rename(from, to);
            if (path.basename(from) === 'dist' && path.basename(to) === 'previous-dist') process.exit(79);
        };
    `);
    const interrupted = runBuild([], preload);
    assert.equal(interrupted.status, 79);
    const stages = fs.readdirSync(fixture).filter((name) => name.startsWith('.matrix-build-'));
    assert.equal(stages.length, 1);
    const backup = path.join(fixture, stages[ 0 ], 'previous-dist');
    assert.equal(fs.readFileSync(path.join(backup, 'old.txt'), 'utf8'), 'previous build');
    const lock = path.join(fixture, '.matrix-build.lock');
    assert.equal(fs.existsSync(lock), true);

    fs.writeFileSync(preload, 'let calls = 0; Date.now = () => calls++ === 0 ? 0 : 61000;');
    const locked = runBuild([ '--recover' ], preload);
    assert.notEqual(locked.status, 0);
    assert.match(locked.stderr, /Timed out waiting for build lock/);
    assert.equal(fs.existsSync(lock), true);
    fs.unlinkSync(lock);

    const blockedBuild = runBuild([]);
    assert.notEqual(blockedBuild.status, 0);
    assert.match(blockedBuild.stderr, /run the build with --recover/);
    const recovered = runBuild([ '--recover' ]);
    assert.equal(recovered.status, 0, recovered.stderr);
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'old.txt'), 'utf8'), 'previous build');
    assert.equal(fs.existsSync(lock), false);
    const existing = runBuild([ '--recover' ]);
    assert.notEqual(existing.status, 0);
    assert.match(existing.stderr, /dist already exists/);
    assert.equal(fs.readFileSync(path.join(fixture, 'dist', 'old.txt'), 'utf8'), 'previous build');

    fs.renameSync(path.join(fixture, 'dist'), backup);
    const secondBackup = path.join(fixture, '.matrix-build-another', 'previous-dist');
    fs.mkdirSync(secondBackup, { recursive: true });
    fs.writeFileSync(path.join(secondBackup, 'old.txt'), 'another build');
    const ambiguous = runBuild([ '--recover' ]);
    assert.notEqual(ambiguous.status, 0);
    assert.match(ambiguous.stderr, /Multiple build backups found/);
    assert.equal(fs.existsSync(path.join(fixture, 'dist')), false);
    assert.equal(fs.readFileSync(path.join(backup, 'old.txt'), 'utf8'), 'previous build');
    assert.equal(fs.readFileSync(path.join(secondBackup, 'old.txt'), 'utf8'), 'another build');
});
