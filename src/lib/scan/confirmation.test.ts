import { expect, it } from 'vitest';
import { decide, type Evidence } from './confirmation';
import { acceptOdometer, recognizeDisplay, type DisplayResult } from './engine';
import { blank, lineFixture } from './fixtures';

const a:DisplayResult={status:'read',values:{odometer:'128450'},confidence:.99};
const b:DisplayResult={...a,values:{odometer:'128460'}};
const empty:DisplayResult={status:'unreadable',candidates:0};
const pump:DisplayResult={...a,values:{total:'280',liters:'40'}};

it('offers a fresh isolated pump read late in a live session only for confirmation',()=>{
  const late={frames:4,elapsedMs:33500};
  const frame=(r:DisplayResult,live=late,ms=6421,prior?:Evidence)=>
    decide(prior,r,4,27000,27000+ms,0,27000,live).action;
  expect(frame(pump)).toBe('suggest');
  expect(frame(pump,{...late,frames:3})).toBe('hold');
  expect(frame(pump,{...late,elapsedMs:4999})).toBe('hold');
  expect(frame({...pump,review:'rival'})).toBe('hold');
  expect(frame(a)).toBe('hold');
  expect(frame(empty)).toBe('reset');
  expect(frame(pump,late,8000)).toBe('expired');
  const prior=decide(undefined,pump,3,26000,26900,0,26000).next;
  expect(frame(pump,late,500,prior)).toBe('deliver');
  expect(frame({...pump,values:{total:'282',liters:'40'}},late,500,prior)).toBe('conflict');
});

function replay(results:DisplayResult[],last=128100,step=2180,work=2000){
  let evidence:Evidence|undefined;
  return results.map((result,i)=>{
    const decision=decide(evidence,result,i+1,i*step,i*step+work,last);
    evidence=decision.next;
    return decision.action;
  });
}
it('two fresh readings, one bounded gap only with history',()=>{
  expect(replay([a,b,b])).toEqual(['hold','conflict','suggest']);
  expect(replay([a,a],0)).toEqual(['hold','deliver']);
  expect(replay([a,empty,a])).toEqual(['hold','gap','suggest']);
  for(const sequence of [[a],[a,b,a],[a,{...empty,candidates:1},a],[a,empty,empty,a],[a,{status:'unreadable'} as DisplayResult,a],[pump,empty,pump],[pump,{...pump,values:{total:'281',liters:'40'}},pump]]){
    expect(replay(sequence as DisplayResult[])).not.toContain('deliver');
    expect(replay(sequence as DisplayResult[])).not.toContain('suggest');
  }
  expect(replay([a,empty,a],0).at(-1)).toBe('hold');
  expect(replay([a,empty,a],130000).at(-1)).toBe('hold');
  expect(replay([pump,pump]).at(-1)).toBe('deliver');
  expect(replay([a,a],128100,60000).at(-1)).toBe('expired');
  expect(replay([a,empty,a],128100,3200,3000)).not.toContain('suggest');
  expect(replay([b,b]).at(-1)).toBe('deliver'); // systematic OCR errors remain possible
});
it('rejects late, repeated or reversed observations',()=>{
  const first=decide(undefined,a,4,0,100,128100).next;
  for(const id of [3,4])expect(decide(first,a,id,200,300,128100).action).toBe('duplicate');
  expect(decide(first,a,5,200,8300,128100).action).toBe('expired');
});
it('uses full precision and rejects speed and decimal trip rows',()=>{
  expect([.4499,.4501].map(v=>acceptOdometer(v,{lastOdometer:123456}))).toEqual([false,true]);
  expect(acceptOdometer(.4501)).toBe(false);
  for(const text of ['105','123.4'])expect(recognizeDisplay(lineFixture(text,{}),'odometer').status).toBe('unreadable');
});

it('never bridges invalid, timed out, cancelled or black frames or an incomplete sale',()=>{
  for(const failure of ['timeout','invalid','cancelled','worker'] as const)
    expect(replay([a,{status:'unreadable',failure},a])).toEqual(['hold','reset','hold']);
  for(const sample of [true,false]){
    const black=recognizeDisplay(blank(64,64,[0,0,0]),'odometer',{},{sample});
    expect(black).toMatchObject({status:'unreadable',failure:'invalid'});
    expect(replay([a,black,a]).at(-1)).toBe('hold');
  }
  const partial:DisplayResult={status:'read',values:{total:'280',liters:''},confidence:1};
  expect(replay([partial,partial])).toEqual(['reset','reset']);
});

it('keeps the review requirement across a single empty frame in the same streak',()=>{
  const uncertain:DisplayResult={...a,review:'uncertain'};
  expect(replay([uncertain,empty,a,a])).toEqual(['hold','gap','hold','suggest']);
  expect(replay([a,empty,uncertain,a])).toEqual(['hold','gap','hold','suggest']);
  expect(replay([b,a,empty,a,a])).toEqual(['hold','conflict','gap','hold','suggest']);
  expect(replay([uncertain,empty,empty,a,a])).toEqual(['hold','gap','reset','hold','deliver']);
});
