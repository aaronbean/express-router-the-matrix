// Copyright (c) 2026 by Aaron Bean.

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function parseCommandLineArgs() {
    const args = process.argv.slice(2);
    const options = Object.create(null);
    for (let i = 0; i < args.length; i++) {
        const arg = args[ i ];
        if (!arg.startsWith('--') || arg === '--') throw new Error(`Unexpected argument: ${ arg }`);
        const equals = arg.indexOf('=');
        const key = arg.slice(2, equals === -1 ? undefined : equals);
        if (!key) throw new Error(`Invalid option: ${ arg }`);
        if (Object.prototype.hasOwnProperty.call(options, key)) throw new Error(`Repeated option: --${ key }`);
        let value;
        if (equals !== -1) {
            value = arg.slice(equals + 1);
        } else {
            value = args[ ++i ];
            if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for --${ key }`);
        }
        if (value.length === 0) throw new Error(`Missing value for --${ key }`);
        if (key === 'compile' || key === 'minify') throw new Error(`Unsupported command-line option: --${ key }`);
        options[ key ] = value;
    }
    return options;
}

async function acquireBuildLock(root) {
    const lockPath = path.join(root, '.matrix-build.lock');
    const deadline = Date.now() + 60000;
    for (;;) {
        let handle;
        try {
            handle = await fs.open(lockPath, 'wx');
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            if (Date.now() >= deadline) throw new Error(`Timed out waiting for build lock: ${ lockPath }`, { cause: error });
            await new Promise((resolve) => setTimeout(resolve, 100));
            continue;
        }
        try {
            await handle.writeFile(`${ process.pid }\n`);
        } catch (error) {
            try {
                await handle.close();
                await fs.unlink(lockPath);
            } catch (cleanupError) {
                throw new AggregateError([ error, cleanupError ], `Failed to clean build lock: ${ lockPath }`, { cause: cleanupError });
            }
            throw error;
        }
        return { handle, lockPath };
    }
}

async function exists(file) {
    try {
        await fs.lstat(file);
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

async function findBuildBackups(root) {
    const entries = await fs.readdir(root, { withFileTypes: true });
    const backups = [];
    for (const entry of entries) {
        if (!entry.isDirectory() || !entry.name.startsWith('.matrix-build-')) continue;
        const backup = path.join(root, entry.name, 'previous-dist');
        try {
            const stat = await fs.lstat(backup);
            if (!stat.isDirectory()) throw new Error(`Build backup is not a directory: ${ backup }`);
            backups.push(backup);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
    return backups;
}

(async () => {
    let staging;
    let lock;
    let preserveStaging = false;
    try {
        const args = process.argv.slice(2);
        const recover = args.length === 1 && args[ 0 ] === '--recover';
        if (!recover && args.some((arg) => arg === '--recover' || arg.startsWith('--recover='))) {
            throw new Error('--recover must be used without other arguments');
        }
        const options = recover ? null : parseCommandLineArgs();
        const root = path.resolve(__dirname, '..');
        const dist = path.join(root, 'dist');
        lock = await acquireBuildLock(root);
        const distExists = await exists(dist);
        const backups = await findBuildBackups(root);
        if (recover) {
            if (distExists) throw new Error('Cannot recover while dist already exists');
            if (backups.length === 0) throw new Error('No previous build backup found');
            if (backups.length > 1) throw new Error(`Multiple build backups found; recover manually: ${ backups.join(', ') }`);
            await fs.rename(backups[ 0 ], dist);
            console.log(`Previous build restored to: "${ dist }"`);
            return;
        }
        if (!distExists && backups.length > 0) {
            throw new Error('Previous build backup found; run the build with --recover before rebuilding');
        }
        staging = await fs.mkdtemp(path.join(root, '.matrix-build-'));
        const output = path.join(staging, 'output');
        const backup = path.join(staging, 'previous-dist');
        const compiler = spawnSync(process.execPath, [ require.resolve('typescript/bin/tsc'), '-p', path.join(root, 'tsconfig.json'), '--outDir', output ], { stdio: 'inherit' });
        if (compiler.error) throw compiler.error;
        if (compiler.status !== 0) throw new Error('TypeScript compilation failed');
        await fs.copyFile(path.join(root, 'src', 'lib', 'the_matrix.hbs'), path.join(output, 'lib', 'the_matrix.hbs'));
        await fs.copyFile(path.join(root, 'src', 'lib', 'silhouette_example.png'), path.join(output, 'silhouette_example.png'));

        const { buildHtml } = require(path.join(output, 'lib', 'matrix'));
        const c = require(path.join(output, 'lib', 'constants'));
        const html = await buildHtml(c.TEMPLATE_NAME, options, options.compile, true, options.minify);
        if (!html) throw new Error('Failed to generate matrix HTML');
        await fs.writeFile(path.join(output, 'the_matrix.html'), html, 'utf8');

        let hasBackup = false;
        try {
            await fs.rename(dist, backup);
            hasBackup = true;
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        try {
            await fs.rename(output, dist);
        } catch (error) {
            if (hasBackup) {
                try {
                    await fs.rename(backup, dist);
                } catch (restoreError) {
                    preserveStaging = true;
                    throw new AggregateError([ error, restoreError ], `Build installation failed; previous output is at ${ backup }`, { cause: restoreError });
                }
            }
            throw error;
        }
        console.log(`Matrix HTML file generated at: "${ path.join(dist, 'the_matrix.html') }"`);
    } catch (e) {
        console.error('Error building package', e);
        process.exitCode = 1;
    } finally {
        if (staging && !preserveStaging) {
            try {
                await fs.rm(staging, { recursive: true, force: true });
            } catch (error) {
                console.error(`Error cleaning build directory ${ staging }`, error);
                process.exitCode = 1;
            }
        }
        if (lock) {
            try {
                await lock.handle.close();
                await fs.unlink(lock.lockPath);
            } catch (error) {
                console.error(`Error releasing build lock ${ lock.lockPath }`, error);
                process.exitCode = 1;
            }
        }
    }
})();
