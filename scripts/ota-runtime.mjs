// Android OTA ABI fingerprint v2. Only installed native bridge/build inputs
// affect the channel; pure Web assets, tests and unrelated JS dependencies do not.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

export function isNativeInput(file) {
  return (file.startsWith('android/') && !/\/src\/(?:test|androidTest)[^/]*\//.test(file)
      && !file.endsWith('.md') && !file.endsWith('/.gitignore')) ||
    file === 'capacitor.config.ts' || file === 'scripts/prepare-native.mjs' ||
    file === 'scripts/generate-app-icons.mjs' ||
    (file.startsWith('resources/app-icon/') && !file.endsWith('.md'));
}

// The CLI/core/platform packages are native build inputs even though not all
// have a capacitor plugin declaration. Arbitrary third-party native plugins
// are identified by their installed manifest, not a vendor-name allowlist.
export function nativeRootNames(manifest, readManifest) {
  const roots = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies }).sort();
  return roots.filter(name => {
    if (/^@capacitor\//.test(name) || /^@capacitor-firebase\//.test(name)) return true;
    const pkg = readManifest(name);
    return Boolean(pkg.capacitor || pkg.cordova || pkg['cordova-plugin']);
  });
}

function dependencyPath(packages, parent, name) {
  let prefix = parent;
  for (;;) {
    const candidate = prefix ? prefix + '/node_modules/' + name : 'node_modules/' + name;
    if (Object.hasOwn(packages, candidate)) return candidate;
    if (!prefix) return null;
    const last = prefix.lastIndexOf('/node_modules/');
    prefix = last >= 0 ? prefix.slice(0, last) : '';
  }
}

/** Lockfile entries for native roots and transitive dependencies, including
 * peer/optional entries, normalized without unrelated package ordering. */
export function nativeDependencyTree(lock, roots) {
  const packages = lock.packages;
  if (!packages || !Object.hasOwn(packages, '')) throw new Error('OTA requires an npm lockfile with package entries.');
  const visited = new Set(), result = {};
  const visit = (path) => {
    if (visited.has(path)) return;
    visited.add(path);
    const entry = packages[path];
    if (!entry) throw new Error('Missing native lock entry: ' + path);
    result[path] = canonical(entry);
    const names = new Set(Object.keys({ ...entry.dependencies, ...entry.optionalDependencies, ...entry.peerDependencies }));
    for (const name of [...names].sort()) {
      const resolved = dependencyPath(packages, path, name);
      if (resolved) visit(resolved);
      else if (!entry.optionalDependencies?.[name] && !entry.peerDependenciesMeta?.[name]?.optional)
        throw new Error('Missing native dependency: ' + path + ' -> ' + name);
    }
  };
  for (const name of [...roots].sort()) {
    const path = dependencyPath(packages, '', name);
    if (!path) throw new Error('Missing native root: ' + name);
    visit(path);
  }
  return canonical(result);
}

export function runtimeFingerprint({ profile, publicKey, nativeConfig, files, nativeDependencies }) {
  const hash = createHash('sha256');
  // Explicit version: never issue a v2 OTA to an installed v1 runtime.
  hash.update(JSON.stringify(canonical({ schema: 2, profile, publicKey, nativeConfig, nativeDependencies })));
  for (const [name, bytes] of [...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    hash.update(JSON.stringify([name, createHash('sha256').update(bytes).digest('hex')]));
  }
  return hash.digest('hex');
}

export function currentNativeDependencies() {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const roots = nativeRootNames(manifest, name => JSON.parse(readFileSync('node_modules/' + name + '/package.json', 'utf8')));
  return nativeDependencyTree(lock, roots);
}
