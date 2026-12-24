import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { currentNativeDependencies, isNativeInput, runtimeFingerprint } from './ota-runtime.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();

function signingKey(directory, profile) {
  const dir = realpathSync(directory);
  const repo = realpathSync(git('rev-parse', '--show-toplevel'));
  if (dir === repo || dir.startsWith(repo + sep)) throw new Error('Keep OTA signing keys outside the repository.');
  return join(dir, 'ota-android-' + profile + '.pem');
}

// A signed APK pins its own channel and key. Keep the persistent key next to
// the existing signing material so rebuilding on the same Mac retains trust.
export function otaBuildSettings(directory, profile, nativeConfig) {
  const file = signingKey(directory, profile);
  if (!existsSync(file)) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
    writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  }
  const publicKey = createPublicKey(readFileSync(file)).export({ type: 'spki', format: 'pem' });
  const nativeFiles = git('ls-files', '--', 'android', 'capacitor.config.ts', 'scripts/prepare-native.mjs',
    'scripts/generate-app-icons.mjs', 'resources/app-icon').split('\n').filter(isNativeInput);
  const runtime = runtimeFingerprint({ profile, publicKey, nativeConfig: JSON.parse(nativeConfig),
    files: nativeFiles.map(path => [path, readFileSync(path)]), nativeDependencies: currentNativeDependencies() });
  return { VITE_OTA_RUNTIME: runtime, VITE_OTA_PUBLIC_KEY: publicKey, VITE_OTA_BASE_TIME: git('show', '-s', '--format=%ct', 'HEAD') };
}

function pack() {
  const [profile, output, flag, expected] = process.argv.slice(2);
  if (!['personal', 'qa'].includes(profile) || !output || !process.env.TANK_MALLE_SIGNING_DIR)
    throw new Error('Usage: node scripts/android-ota.mjs <personal|qa> <output-directory> [--expect-runtime <installed-runtime>] with TANK_MALLE_SIGNING_DIR set.');
  if ((profile === 'personal' || flag !== undefined) && (flag !== '--expect-runtime' || !/^[a-f0-9]{64}$/.test(expected ?? '')))
    throw new Error('Personal OTA requires --expect-runtime <runtime from the installed APK build-info.json>. Do not publish to an unverified shell.');
  if (git('status', '--porcelain')) throw new Error('Package an OTA from a clean checkout.');
  execFileSync(process.execPath, ['scripts/prepare-native.mjs', profile, 'android'], { stdio: 'inherit' });
  const build = JSON.parse(readFileSync('dist-native/build-info.json'));
  if (build.dirty || build.mode !== 'native-' + profile || build.commit !== git('rev-parse', 'HEAD') || !/^[a-f0-9]{64}$/.test(build.otaRuntime))
    throw new Error('Native build identity is missing or changed during preparation.');
  if (expected && build.otaRuntime !== expected)
    throw new Error('OTA runtime mismatch: installed ' + expected + ', candidate ' + build.otaRuntime + '. Build an AAB for the new native shell; no OTA was packaged.');
  const target = resolve(output, profile, build.otaRuntime);
  if (target.startsWith(resolve('dist-native') + sep)) throw new Error('Write the channel outside dist-native.');
  mkdirSync(target, { recursive: true });
  const archive = join(target, build.commit + '.zip');
  if (existsSync(archive)) throw new Error('This immutable bundle already exists.');
  execFileSync('zip', ['-q', '-r', archive, '.'], { cwd: 'dist-native' });
  const key = readFileSync(signingKey(process.env.TANK_MALLE_SIGNING_DIR, profile));
  const bytes = readFileSync(archive);
  const payload = JSON.stringify({ runtime: build.otaRuntime, commit: build.commit, time: Number(git('show', '-s', '--format=%ct', 'HEAD')),
    checksum: sha256(bytes), signature: sign('sha256', bytes, key).toString('base64') });
  writeFileSync(join(target, 'latest.json'), JSON.stringify({ payload, signature: sign('sha256', Buffer.from(payload), key).toString('base64') }));
  console.log('Signed channel ready in ' + target);
}

async function checkChannel(profile, runtime) {
  if (!['personal', 'qa'].includes(profile) || !/^[a-f0-9]{64}$/.test(runtime ?? ''))
    throw new Error('Usage: node scripts/android-ota.mjs --check <personal|qa> <runtime>');
  const url = 'https://raw.githubusercontent.com/MeniViner/tank-malle/mobile-updates/' + profile + '/' + runtime + '/latest.json';
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (response.status === 404) throw new Error('Missing OTA channel for installed runtime ' + runtime + '. Publish a signed compatible bundle or install a verified new native shell.');
  if (!response.ok) throw new Error('OTA channel HTTP ' + response.status);
  const envelope = await response.json();
  if (typeof envelope.payload !== 'string' || !envelope.signature) throw new Error('Invalid OTA envelope');
  const payload = JSON.parse(envelope.payload);
  if (payload.runtime !== runtime || !/^[a-f0-9]{40}$/.test(payload.commit)) throw new Error('Invalid OTA runtime/commit');
  if (process.env.TANK_MALLE_SIGNING_DIR) {
    const key = createPublicKey(readFileSync(signingKey(process.env.TANK_MALLE_SIGNING_DIR, profile)));
    if (!verify('sha256', Buffer.from(envelope.payload), key, Buffer.from(envelope.signature, 'base64')))
      throw new Error('OTA channel signature does not match this profile signing key.');
  }
  console.log('OTA channel exists: ' + profile + ' / ' + runtime + ' / ' + payload.commit +
    (process.env.TANK_MALLE_SIGNING_DIR ? ' (signature verified against local profile key)' : ' (availability only; device verifies signature)'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--check') await checkChannel(process.argv[3], process.argv[4]);
  else pack();
}
