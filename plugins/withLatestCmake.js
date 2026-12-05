// Points Gradle at the newest CMake installed in the Android SDK.
//
// Why: React Native's New Architecture generates very deep C++ build paths.
// On Windows these exceed 260 characters, and the ninja bundled with the
// default CMake 3.22 (ninja 1.10) cannot create them, failing the build with
// "ninja: error: mkdir(...): No such file or directory". CMake 3.31+/4.x ships
// ninja 1.12, which supports long paths (Windows LongPathsEnabled must be 1).
//
// Writes `cmake.dir` into android/local.properties at prebuild time. It does
// nothing if no SDK or CMake install is found, or if cmake.dir is already set.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function findLatestCmake() {
  const sdk =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  if (!sdk) return null;
  const cmakeRoot = path.join(sdk, 'cmake');
  if (!fs.existsSync(cmakeRoot)) return null;
  const versions = fs
    .readdirSync(cmakeRoot)
    .filter((v) => /^\d+(\.\d+)*$/.test(v))
    .sort(compareVersions);
  const latest = versions[versions.length - 1];
  return latest ? path.join(cmakeRoot, latest) : null;
}

module.exports = function withLatestCmake(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const cmakeDir = findLatestCmake();
      if (!cmakeDir) return cfg;
      const file = path.join(cfg.modRequest.platformProjectRoot, 'local.properties');
      const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (/^cmake\.dir=/m.test(existing)) return cfg;
      // .properties format: escape ':' and use forward slashes.
      const value = cmakeDir.replace(/\\/g, '/').replace(/:/g, '\\:');
      const sep = existing && !existing.endsWith('\n') ? '\n' : '';
      fs.writeFileSync(file, `${existing}${sep}cmake.dir=${value}\n`);
      return cfg;
    },
  ]);
};
