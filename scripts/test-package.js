const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function run(command, args, cwd) {
    const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Command failed: ${ path.basename(command) } (exit ${ result.status })`);
}

(async () => {
    const root = path.resolve(__dirname, '..');
    const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'matrix-package-'));
    try {
        const npm = process.env.npm_execpath;
        if (!npm) throw new Error('Run this check with npm run test:package');
        run(process.execPath, [ npm, 'pack', '--pack-destination', fixture ], root);
        const archives = (await fs.readdir(fixture)).filter((name) => name.endsWith('.tgz'));
        if (archives.length !== 1) throw new Error('Expected exactly one package archive');
        run(process.execPath, [
            npm,
            'install',
            '--prefix',
            fixture,
            '--no-save',
            '--no-package-lock',
            '--ignore-scripts',
            '--no-audit',
            '--no-fund',
            path.join(fixture, archives[ 0 ]),
        ], fixture);
        const consumer = path.join(fixture, 'consumer.mjs');
        await fs.copyFile(path.join(root, 'test', 'fixtures', 'package-consumer.mjs'), consumer);
        run(process.execPath, [ consumer ], fixture);
    } finally {
        await fs.rm(fixture, { recursive: true, force: true });
    }
})().catch((error) => {
    console.error('Package verification failed', error);
    process.exitCode = 1;
});
