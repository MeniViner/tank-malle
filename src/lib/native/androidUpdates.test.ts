import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { expect, it } from 'vitest';
import { verifyOtaManifest } from './androidUpdates';

it('accepts only newer, signed metadata for the installed Android runtime', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
  const archive = Buffer.from('fixture');
  const manifest = { runtime: 'runtime-a', commit: 'a'.repeat(40), time: 20,
    checksum: createHash('sha256').update(archive).digest('hex'), signature: sign('sha256', archive, privateKey).toString('base64') };
  const payload = JSON.stringify(manifest);
  const envelope = { payload, signature: sign('sha256', Buffer.from(payload), privateKey).toString('base64') };
  expect(await verifyOtaManifest(envelope, pem, 'runtime-a', 19)).toEqual(manifest);
  expect(await verifyOtaManifest(envelope, pem, 'runtime-b', 19)).toBeNull();
  expect(await verifyOtaManifest(envelope, pem, 'runtime-a', 20)).toBeNull();
  await expect(verifyOtaManifest({ ...envelope, payload: payload.replace('runtime-a','runtime-b') }, pem, 'runtime-b', 19)).rejects.toThrow('signature');
});
