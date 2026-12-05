/**
 * Builds an installable Android APK locally and copies it into builds/.
 *
 *   npm run build:apk            release APK (standalone, JS bundled in)
 *   npm run build:apk -- --debug debug APK (dev client, needs `npm start`)
 *
 * Steps:
 *   1. `expo prebuild --platform android --clean` regenerates android/ so
 *      changes to app.json, icons and config plugins are always applied.
 *   2. Gradle `assembleRelease` / `assembleDebug`.
 *   3. Copies the APK to builds/holewatch-<version>-<commit>[-dirty]-<variant>.apk
 *
 * Note: Expo's generated project signs release builds with the debug key.
 * That's fine for installing on your own devices, not for the Play Store.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const variant = process.argv.includes('--debug') ? 'debug' : 'release';

function run(command, args, cwd = root) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  // Windows needs a shell to run npx.cmd / gradlew.bat; pass one command string
  // (all arguments here are fixed, so there is nothing to escape).
  const result = isWindows
    ? spawnSync([command, ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
    : spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\n✖ "${command} ${args.join(' ')}" failed (exit code ${result.status ?? result.signal}).`);
    process.exit(result.status ?? 1);
  }
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : '';
}

const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
const commit = git(['rev-parse', '--short', 'HEAD']) || 'nogit';
const dirty = git(['status', '--porcelain']) ? '-dirty' : '';
const outName = `holewatch-${expo.version}-${commit}${dirty}-${variant}.apk`;

run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean']);

const task = variant === 'release' ? 'assembleRelease' : 'assembleDebug';
// Full path: Windows may not search the working directory for executables.
const androidDir = join(root, 'android');
const gradlew = isWindows ? `"${join(androidDir, 'gradlew.bat')}"` : join(androidDir, 'gradlew');
run(gradlew, [task], androidDir);

const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', variant, `app-${variant}.apk`);
if (!existsSync(apk)) {
  console.error(`\n✖ Build finished but ${relative(root, apk)} was not found.`);
  process.exit(1);
}

const buildsDir = join(root, 'builds');
mkdirSync(buildsDir, { recursive: true });
const target = join(buildsDir, outName);
copyFileSync(apk, target);

const sizeMb = (statSync(target).size / 1024 / 1024).toFixed(1);
console.log(`\n✔ ${relative(root, target)} (${sizeMb} MB)`);
if (dirty) console.log('  Built with uncommitted changes (marked "-dirty" in the file name).');
