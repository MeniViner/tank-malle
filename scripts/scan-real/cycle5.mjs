import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {load} from './lib.mjs';
const {recognizeDisplay}=await load('src/lib/scan/engine/index.ts');
const {decide}=await load('src/lib/scan/confirmation.ts');
const {gate,hybrid}=await load('src/lib/scan/hybrid.ts');
const {transcribe}=await load('src/lib/scan/cloudReading.ts');
const {shadowSession}=process.env.BASELINE?{shadowSession:()=>()=>'-'}:await load('src/lib/scan/shadow.ts');
const dir='scripts/scan-real/frozen/';
for(const row of JSON.parse(readFileSync(dir+'manifest.json'))){
  const {name,kind,key,reply,sha}=row;
  const {data,info:{width,height}}=await sharp(dir+name+'.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(createHash('sha256').update(data).digest('hex'),sha,name);
  const image={width,height,data};
  const c=kind==='pump'?{}:{lastOdometer:174000};
  const r=recognizeDisplay(image,kind,c,{cloudCrop:true});
  const action=decide(decide(undefined,r,1,0,60,174000).next,r,2,100,160,174000).action;
  const outcome=(v,review)=>{
    if(!v)return '-';
    const s=v.odometer??v.total+'|'+v.liters;
    return (s===key?'':'!')+(review?'R':'A')+s;
  };
  const local=outcome(r.values,action!=='deliver');
  // Offline replay only. A vetoed former read must not become a new
  // production upload. Re-localize only inside this synthetic harness.
  let roi=r.cloudCrop;
  if(!process.env.BASELINE&&!roi&&r.localCandidate&&kind==='pump'){
    const {scanPhoto}=await load('src/lib/scan/engine/read.ts');
    const {displayCloudCrop}=await load('src/lib/scan/engine/cloudCrop.ts');
    roi=displayCloudCrop(image,scanPhoto(image,kind,c));
  }
  const crop=!!roi&&!gate({enabled:true,account:true,online:true,crop:roi});
  const response=crop&&reply&&transcribe(kind,JSON.stringify(reply),c);
  const simulated=response?.status==='candidate'?outcome(response.candidate.values,hybrid(response.candidate,174000,r.localCandidate)):local;
  const shadow=await shadowSession(async()=>reply?JSON.stringify(reply):'')(image,kind,c,r,new AbortController().signal);
  console.log(name,local,simulated,+crop,shadow);
  if(!process.env.BASELINE){
    if(!['trip','lost-dot','neutral-ink','trip-label'].includes(name))assert.ok(!local.startsWith('!')&&!simulated.startsWith('!'),name);
    if(['pump','small-sale','large-sale','discount'].includes(name)||name.startsWith('clean'))assert.ok(local.startsWith('A'),name);
    if(row.allowed==='review or abstain'&&!['neutral-ink'].includes(name))assert.ok(!local.startsWith('A')&&!simulated.startsWith('A'),name);
  }
  if(name==='linux-disputed'&&!process.env.BASELINE){
    for(const pricePerLiter of [undefined,7.59,7.61]){
      const a=recognizeDisplay(image,'pump',pricePerLiter?{pricePerLiter,tankCapacity:45}:{});
      assert.ok(a.status==='unreadable'||a.review);
      assert.ok(!r.cloudCrop);
      assert.notEqual(decide(decide(undefined,a,1,0,60,0).next,a,2,100,160,0).action,'deliver');
    }
  }
}
