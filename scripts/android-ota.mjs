import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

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
  const nativeFiles = git('ls-files', '--', 'android', 'capacitor.config.ts', 'package-lock.json', 'scripts/prepare-native.mjs');
  const hash = createHash('sha256').update(profile).update(publicKey).update(nativeConfig);
  for (const path of nativeFiles.split('\n')) hash.update(path).update(sha256(readFileSync(path)));
  return { VITE_OTA_RUNTIME: hash.digest('hex'), VITE_OTA_PUBLIC_KEY: publicKey, VITE_OTA_BASE_TIME: git('show', '-s', '--format=%ct', 'HEAD') };
}

function pack() {
  const [profile, output] = process.argv.slice(2);
  if (!['personal', 'qa'].includes(profile) || !output || !process.env.TANK_MALLE_SIGNING_DIR)
    throw new Error('Usage: node scripts/android-ota.mjs <personal|qa> <output-directory> with TANK_MALLE_SIGNING_DIR set.');
  if (git('status', '--porcelain')) throw new Error('Package an OTA from a clean checkout.');
  execFileSync(process.execPath, ['scripts/prepare-native.mjs', profile, 'android'], { stdio: 'inherit' });
  const build = JSON.parse(readFileSync('dist-native/build-info.json'));
  if (build.dirty || build.mode !== 'native-' + profile || build.commit !== git('rev-parse', 'HEAD') || !/^[a-f0-9]{64}$/.test(build.otaRuntime))
    throw new Error('Native build identity is missing or changed during preparation.');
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) pack();
