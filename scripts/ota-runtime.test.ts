import { describe,expect,it } from 'vitest';
// JavaScript build helper is tested from Vitest, like the scheduled scripts.
// @ts-expect-error .mjs helper has no declaration file
import { isNativeInput,nativeRootNames,nativeDependencyTree,runtimeFingerprint } from './ota-runtime.mjs';

const native = { version:'1.0.0', integrity:'sha512-native', dependencies:{ shared:'1.0.0' } };
const lock = { packages: { '': {}, 'node_modules/bridge': native, 'node_modules/shared': {version:'1.0.0',integrity:'sha512-shared'},
  'node_modules/web': {version:'1.0.0',integrity:'sha512-web'}, 'node_modules/@capacitor/core':{version:'8.0.0'} } };
const roots = ['bridge','@capacitor/core'];
const hash = (input = lock, files: [string,Buffer][] = [['android/app/src/main/AndroidManifest.xml',Buffer.from('app')]], profile='personal', publicKey='key') =>
  runtimeFingerprint({profile,publicKey,nativeConfig:{project:'tank-malle'},files,nativeDependencies:nativeDependencyTree(input, roots)});

describe('Android OTA runtime ABI',()=>{
  it('detects non-vendor native plugins by manifest and includes capacitor build tools',()=>{
    expect(nativeRootNames({dependencies:{bridge:'1',web:'2','@capacitor/core':'8'}}, (name:string)=>name==='bridge'?{capacitor:{android:{}}}:{})).toEqual(['@capacitor/core','bridge']);
  });
  it('keeps a stable channel for unrelated web dependency or test edits',()=>{
    const updated = structuredClone(lock);
    updated.packages['node_modules/web'].version='2.0.0';
    expect(hash(updated)).toBe(hash());
    expect(isNativeInput('android/app/src/test/T.java')).toBe(false);
    expect(isNativeInput('android/app/src/androidTestDebug/T.java')).toBe(false);
    expect(isNativeInput('src/screens/Home.tsx')).toBe(false);
    expect(isNativeInput('android/app/src/qa/java/T.java')).toBe(true);
  });
  it('changes for a native dependency or its transitive dependency',()=>{
    const updated = structuredClone(lock);
    updated.packages['node_modules/bridge'].integrity='different';
    expect(hash(updated)).not.toBe(hash());
    const changed = structuredClone(lock);
    changed.packages['node_modules/shared'].version='2.0.0';
    expect(hash(changed)).not.toBe(hash());
  });
  it('changes for native source, channel profile and public key',()=>{
    expect(hash(lock,[['android/app/src/main/AndroidManifest.xml',Buffer.from('different')]])).not.toBe(hash());
    expect(hash(lock,undefined,'qa')).not.toBe(hash());
    expect(hash(lock,undefined,'personal','another-key')).not.toBe(hash());
  });
  it('fails closed on unknown mandatory native dependency',()=>{
    const bad=structuredClone(lock);
    delete (bad.packages as Record<string,unknown>)['node_modules/shared'];
    expect(()=>hash(bad)).toThrow('Missing native dependency');
  });
});
