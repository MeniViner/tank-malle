import { describe, expect, it } from 'vitest';
import { blank, demoPhoto, drawDigits, lineFixture } from '../fixtures';
import { ACCEPT, acceptOdometer, recognizeDisplay } from './index';
import { oneApart, scanPhoto } from './read';

describe('scan engine on synthetic displays', () => {
  it('reads the demo pump (amount, litres and the price row that proves them)', () => {
    const r = recognizeDisplay(demoPhoto('pump'), 'pump');
    expect(r).toMatchObject({ status: 'read', values: { total: '287.60', liters: '40.000' } });
    expect(scanPhoto(demoPhoto('pump'), 'pump').pump[0].price).toBe('7.19');
  });
  const pumpPhoto = (total: string, liters: string) => { const image = blank(820, 640); drawDigits(image, total, 150, 70); drawDigits(image, liters, 150, 255); return image; };
  it('recognizes a pump in the mileage step without offering mileage or a cloud crop', () => {
    const r = recognizeDisplay(pumpPhoto('157.46', '20.939'), 'odometer',
      {lastOdometer:173695}, {sample:true,cloudCrop:true});
    expect(r).toMatchObject({status:'unreadable',pumpDetected:true});
    expect(r.cloudCrop).toBeUndefined();
    expect(r.odometerChoices).toBeUndefined();
  });
  it('finishes an amount whose last digit was not seen from the litres and the one price that fits', () => {
    expect(recognizeDisplay(pumpPhoto('226.1', '28.806'), 'pump')).toMatchObject({ status:'read', values:{ total:'226.13', liters:'28.806' } });
    expect(scanPhoto(pumpPhoto('226.1', '28.806'), 'pump').pump[0].price).toBeNull();
  });
  it('preserves a complete amount', () => {
    expect(recognizeDisplay(pumpPhoto('226.13', '28.806'), 'pump')).toMatchObject({ status:'read', values:{total:'226.13', liters:'28.806'} });
  });
  it('does not invent a missing digit if no price fits', () => {
    expect(recognizeDisplay(pumpPhoto('226.1', '30.000'), 'pump').status).toBe('unreadable');
  });
  it('reads a sale whose decimal points are too small to see when the sum is exact', () => {
    // Real case (a pump photographed small): "16380" over "23201" with no visible points and no price row; 23.201 L at 7.06 = 163.80.
    const photo = (total: string, liters: string) => { const image = blank(820, 640); drawDigits(image, total, 150, 70); drawDigits(image, liters, 150, 255); return image; };
    expect(recognizeDisplay(photo('16380', '23201'), 'pump')).toMatchObject({ status: 'read', values: { total: '163.80', liters: '23.201' } });
    // The price the app already knows agrees: more confidence, same reading.
    const plain = scanPhoto(photo('16380', '23201'), 'pump').pump[0], known = scanPhoto(photo('16380', '23201'), 'pump', { pricePerLiter: 7.1 }).pump[0];
    expect(known).toMatchObject({ total: '163.80', liters: '23.201' });
    expect(known.confidence).toBeGreaterThan(plain.confidence);
    // No whole-agora price turns 23.250 L into 163.80: two unrelated rows stay unread.
    expect(recognizeDisplay(photo('16380', '23250'), 'pump').status).toBe('unreadable');
  });
  it('reads the demo odometer and prefers the journal-consistent reading', () => {
    expect(recognizeDisplay(demoPhoto('odometer'), 'odometer')).toMatchObject({ status: 'read', values: { odometer: '128450' } });
    expect(recognizeDisplay(demoPhoto('odometer'), 'odometer', { lastOdometer: 128000 })).toMatchObject({ status: 'read', values: { odometer: '128450' } });
  });
  it('a reading behind the journal is doubted but a far-ahead one (stale journal) still passes', () => {
    const ahead = recognizeDisplay(demoPhoto('odometer'), 'odometer', { lastOdometer: 90000 });
    expect(ahead.status).toBe('read');
    const behind = scanPhoto(demoPhoto('odometer'), 'odometer', { lastOdometer: 130000 }).odometer[0];
    expect(behind.confidence).toBeLessThan(scanPhoto(demoPhoto('odometer'), 'odometer').odometer[0].confidence * .5);
  });
  it('reads light-on-dark and dark-on-light rows at other sizes', () => {
    for (const options of [{ blue: true, scale: .6 }, { light: true, scale: 1.4 }, { scale: .45 }]) {
      const r = scanPhoto(lineFixture('170549', options), 'odometer');
      expect(r.odometer[0]?.text, JSON.stringify(options)).toBe('170549');
    }
  });
  it('refuses a blank picture, a wrong-sized buffer and a pump with no coherent sale', () => {
    const blank = { width: 300, height: 200, data: new Uint8ClampedArray(300 * 200 * 4).fill(120) };
    expect(recognizeDisplay(blank, 'odometer')).toEqual({ status: 'unreadable', candidates: 0 });
    expect(recognizeDisplay({ width: 300, height: 200, data: new Uint8ClampedArray(10) }, 'pump')).toEqual({ status: 'unreadable', failure: 'invalid' });
    const r = recognizeDisplay(lineFixture('170549'), 'pump');
    expect(r.status).toBe('unreadable');
    expect(ACCEPT.pump).toBeGreaterThan(0);
  });
  it('treats readings one segment or one edge digit apart as rivals', () => {
    expect(oneApart('120273', '120279')).toBe(true);
    expect(oneApart('119462', '1119462')).toBe(true);
    expect(oneApart('186351', '18635')).toBe(true);
    expect(oneApart('186351', '86351')).toBe(true);
    expect(oneApart('186351', '186351')).toBe(false);
    expect(oneApart('120273', '120299')).toBe(false);
    expect(oneApart('186351', '8635')).toBe(false);
  });
  it('asks more of an odometer reading when the journal has nothing to check it against', () => {
    const c = (ACCEPT.odometer + ACCEPT.odometerFirst) / 2;
    expect(acceptOdometer(c, { lastOdometer: 120000 })).toBe(true);
    expect(acceptOdometer(c)).toBe(false);
    expect(acceptOdometer(c, { lastOdometer: null })).toBe(false);
    expect(acceptOdometer(ACCEPT.odometerFirst)).toBe(true);
  });
});

it('preserves real leading sevens in both polarities across scales',()=>{
  let automatic=0,review=0;
  for(const odometer of ['72451','743216','782459','70000','703158','712345']){
    for(const scale of [.6,1,1.5])for(const light of [false,true]){
      const result=recognizeDisplay(lineFixture(odometer,{scale,light}),'odometer');
      if(result.status!=='read')continue;
      expect(result.values).toEqual({odometer});
      if(result.review)review++;
      else automatic++;
    }
  }
  expect(automatic).toBeGreaterThanOrEqual(26);
  expect(automatic+review).toBeGreaterThanOrEqual(34);
},10000);

it('does not revive a cloud crop rejected by the earlier area bound',async()=>{
  const {displayCloudCrop}=await import('./cloudCrop');
  const image=blank(720,960);
  const result=scanPhoto(image,'odometer');
  const word=scanPhoto(demoPhoto('odometer'),'odometer').odometer[0].word;
  const anchor={...word,line:{...word.line,cx:62,cy:642,height:207,length:362,ux:.242,uy:-.970}};
  expect(displayCloudCrop(image,result,anchor)).toBeUndefined();
  expect(displayCloudCrop(image,result,{...anchor,line:{...anchor.line,cx:360,height:48}})).toBeDefined();
});
