import {it,expect} from 'vitest';
import {decide, diagnostic, type Evidence} from './confirmation';
import {black,playbackFrame} from './capture';
import {recognizeDisplay,type DisplayResult} from './engine';
import {blank,drawDigits,lineFixture} from './fixtures';

const read=(odometer:string):Extract<DisplayResult,{status:'read'}>=>({status:'read',values:{odometer},confidence:.85});
const a=read('174200'), empty:DisplayResult={status:'unreadable',candidates:0};
const pump:DisplayResult={status:'read',values:{total:'287.60',liters:'40.000'},confidence:.89};
function run(inputs:DisplayResult[],work:number[],last=174000,wait=180){
  let prior:Evidence|undefined,clock=0;
  return inputs.map((result,i)=>{
    const decision=decide(prior,result,i+1,clock,clock+work[i],last,clock);
    prior=decision.next;
    clock+=work[i]+wait;
    return decision.action;
  }).at(-1);
}

it('extends review only for continuous worker effort, never the automatic ceiling',()=>{
  for(const t of [50,180,500,1000,2000,3000,4350,6000,7900]){
    const work=[t,t,t];
    expect(run([a,a],work)).toBe(2*t+180<8000?'deliver':'suggest');
    expect(run([pump,pump],work)).toBe(2*t+180<8000?'deliver':'expired');
    expect(run([a,empty,a],work)).toBe(3*t+360<20000?'suggest':'expired');
    for(const other of [read('174201'),{...empty,candidates:1},{...empty,failure:'timeout' as const}])
      expect(['deliver','suggest']).not.toContain(run([a,other,a],work));
    expect(run([a,a],work,174000,16000)).toBe('expired');
  }
  for(const work of [[50,7900,50],[4350,50,4350],[500,3000,6000],[6000,6000,7900]])
    expect(run([a,empty,a],work)).toBe(work.reduce((x,y)=>x+y)+360<20000?'suggest':'expired');
  expect(decide(undefined,a,1,100,3100,174000,3000).action).toBe('expired');
  expect(decide(undefined,a,1,0,8000,174000,0).action).toBe('expired');
  expect(run([a,a],[4350,4350],174000,1500)).toBe('expired');
});

it('requires deliberate review of journal anomalies, short first readings and rival rows',()=>{
  for(const value of ['574000','74000','1174000','17400','173999','180000','1234']){
    const b=read(value);
    expect(run([b,b],[180,180])).toBe('suggest');
    expect(run([b,empty,b],[180,180,180])).toBe('hold');
  }
  expect(run([read('1234'),read('1234')],[50,50],0)).toBe('suggest');
  expect(run([a,a],[50,50],0)).toBe('deliver');
  expect(run([{...a,review:'rival'},a],[50,50])).toBe('suggest');
  const jump=recognizeDisplay(lineFixture('574000',{blue:true,scale:.65}),'odometer',{lastOdometer:174000});
  expect(jump).toMatchObject({status:'read',values:{odometer:'574000'}});
  expect(run([jump,jump],[50,50])).toBe('suggest');
  const dashboard=blank(680,410);
  drawDigits(dashboard,'174200',40,30);
  drawDigits(dashboard,'174500',40,210);
  const mixed=recognizeDisplay(dashboard,'odometer',{lastOdometer:174000});
  expect(run([mixed,mixed],[50,50])).not.toBe('deliver');
  // A plausible systematic error remains indistinguishable from a real reading.
  const wrong=read('174201');
  expect(run([wrong,wrong],[50,50])).toBe('deliver');
});

it('rejects only fully black RGB and preserves tiny illuminated displays',()=>{
  expect(black(blank(20,20,[0,0,0]).data)).toBe(true);
  const image=blank(530,160,[0,0,0]);
  image.data[image.data.length-2]=1;
  expect(black(image.data)).toBe(false);
  drawDigits(image,'174200',10,20,[30,110,170]);
  expect(recognizeDisplay(image,'odometer')).toMatchObject({status:'read',values:{odometer:'174200'}});
  expect(playbackFrame(15,4)).toBe(11);
  for(const count of [NaN,0,-1,1.1])expect(playbackFrame(count,0)).toBeNaN();
  expect(diagnostic(empty,'gap')).toBe('empty');
  expect(diagnostic({...empty,candidates:1},'hold')).toBe('weak');
  expect(diagnostic({...empty,failure:'timeout'},'reset')).toBe('timeout');
});

it('requires review when reflected segments change the digits',()=>{
  const src=blank(530,160,[0,0,0]);
  drawDigits(src,'174200',10,20,[30,110,170]);
  const raw=src.data.slice();
  for(let y=0;y<155;y++)for(let x=10;x<530;x++)for(let c=0;c<3;c++){
    const i=(y*530+x)*4+c;
    src.data[i]=raw[i]*.6+raw[((154-y)*530+x-10)*4+c]*.4;
  }
  const reflected=recognizeDisplay(src,'odometer');
  expect(run([reflected,reflected],[200,200],0)).not.toBe('deliver');
});
