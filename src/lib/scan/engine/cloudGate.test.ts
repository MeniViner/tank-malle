import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fixtures from './__fixtures__/cloud-pump-pairs.json';
import { recognizeDisplay } from './index';
import { scanPhoto } from './read';
import { ACCEPT } from './accept';

describe('printed pump cloud eligibility on frozen pixels', () => {
  it.each([
    { name: 'eligible', png: fixtures.eligible, hash: fixtures.eligibleSha256, allowed: true },
    { name: 'blocked prior peak', png: fixtures.blocked, hash: fixtures.blockedSha256, allowed: false },
  ])('$name keeps the local decision and cloud crop independent', async ({png,hash,allowed}) => {
    const sharp=(await import('sharp')).default;
    const bytes=Buffer.from(png,'base64');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash);
    const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const image={width:info.width,height:info.height,data:new Uint8ClampedArray(data)};
    const context={pricePerLiter:7.31,tankCapacity:45};
    const raw=scanPhoto(image,'pump',context).pump[0];
    if(!raw) throw new Error('Fixture must produce a disputed local candidate');
    expect(raw.confidence).toBeLessThan(ACCEPT.pump);
    const peak=raw.priorPeak??0;
    if(allowed) expect(peak).toBeLessThan(ACCEPT.pump);
    else expect(peak).toBeGreaterThanOrEqual(ACCEPT.pump);
    const result=recognizeDisplay(image,'pump',context,{sample:true,cloudCrop:true});
    expect(result.status).toBe('unreadable');
    if(allowed) {
      expect(result.cloudCrop).toBeDefined();
      expect(result.cloudCrop!.width*result.cloudCrop!.height).toBeLessThan(info.width*info.height*.4);
    } else expect(result.cloudCrop).toBeUndefined();
  },15000);
});
