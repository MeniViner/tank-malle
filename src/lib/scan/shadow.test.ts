import {it,expect} from 'vitest';
import {blank,drawDigits} from './fixtures';
import {recognizeDisplay} from './engine';
import {shadowSession} from './shadow';
const im=blank(960,620);
drawDigits(im,'174200',210,240);
const ctx={lastOdometer:174000};
const local=recognizeDisplay(im,'odometer',ctx);
const review=(odometer:string)=>({status:'read',values:{odometer},review:'uncertain',confidence:.7} as const);
it('keeps a suspicious reading under review for either direction of error and correlated errors',async()=>{
  for(const [a,b] of [['174200','174200'],['174280','174200'],['174200','174280'],['174280','174280'],['174280','174288'],['174200','']]){
    const run=shadowSession(async(_,crop)=>{expect(crop.height).toBeLessThanOrEqual(300);return b?JSON.stringify({odometer:b}):'';});
    const check=()=>run(im,'odometer',ctx,review(a),new AbortController().signal);
    expect(await check()).toBe(!b?'emptyResponse':a===b?'agreementReview':'disagreement');
    expect(await check()).toBe('spent');
  }
});
it('skips ordinary, disabled and unsafe inputs, handles cancellation and timeout',async()=>{
  const c=new AbortController(),pending=()=>new Promise<string>(()=>{});
  const run=shadowSession(pending,5);
  const r=review('174280');
  expect(await shadowSession()(im,'odometer',ctx,r,c.signal)).toBe('disabled');
  expect(await run(im,'odometer',ctx,local,c.signal)).toBe('local');
  expect(await run(blank(80,60),'odometer',ctx,r,c.signal)).toBe('noRegion');
  expect(await run(im,'odometer',ctx,r,c.signal)).toBe('timeout');
  const p=shadowSession(pending)(im,'odometer',ctx,r,c.signal);c.abort();
  expect(await p).toBe('abort');
});
it.each([[1140,800,'noRegion'],[1600,1040,'disagreement']] as const)('respects the pump envelope at %i × %i before offline verification',async(width,height,expected)=>{
  const image=blank(width,height);
  drawDigits(image,'150.00',310,150);drawDigits(image,'19.765',310,335);
  drawDigits(image,'7.59',466,530,[15,29,23],.8);
  const r=recognizeDisplay(image,'pump',{},{cloudCrop:true});
  expect(r).toMatchObject({status:'read',review:'arithmetic',values:{liters:'19.765'}});
  expect(r.cloudCrop).toBeUndefined();
  let requests=0;
  const check=shadowSession(async(kind,pixels)=>{
    requests++;
    expect(kind).toBe('pump');
    expect(Object.keys(pixels).sort()).toEqual(['data','height','width']);
    return '{"total":"150.00","liters":"19.710","price":"7.61"}';
  });
  expect(await check(image,'pump',{},r,new AbortController().signal)).toBe(expected);
  expect(requests).toBe(expected==='noRegion'?0:1);
});
