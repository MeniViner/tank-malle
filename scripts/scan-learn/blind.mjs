// Offline only. Inputs must already be approved display-only crops.
import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import sharp from 'sharp';
import {readingKey} from '../../src/lib/scan/sampleStats.ts';

const json=async path=>JSON.parse(await readFile(path,'utf8'));
const save=(path,value)=>writeFile(path,JSON.stringify(value,null,2),{flag:'wx',mode:0o600});
const groups=['development','evaluation','held-out'];
const [action,root,file]=process.argv.slice(2);
const check=(ok)=>{if(!ok)throw Error('Invalid binding, split, response or unapproved input');};
const assignments=new Map();
function bind(type,key,split){
  check(typeof key==='string'&&key.trim()&&(!assignments.has(type+key)||assignments.get(type+key)===split));
  assignments.set(type+key,split);
}
function label(kind,a){
  if(['unreadable','uncertain'].includes(a.status))return a.status;
  check(a.status==='read');
  if(kind==='pump')check(/^\d{1,5}\.\d{1,2}$/.test(a.total)&&/^\d{1,3}\.\d{1,3}$/.test(a.liters));
  else check(/^\d{1,7}$/.test(a.odometer));
  check(readingKey(kind,a));
  return kind==='pump'?a.total+'|'+a.liters:a.odometer;
}
const packet=(role,list)=>save(join(root,role+'.json'),list.map(({code,kind})=>({code,kind,status:'',...(kind==='pump'?{total:'',liters:''}:{odometer:''})})));
async function prepare(){
  const list=[],seen=new Set();
  await mkdir(root,{mode:0o700});
  for(const input of await json(file)){
    const {uid,vehicle,session,id,kind,engine,attempt,split}=input;
    check(input.approvedDisplayOnly===true&&groups.includes(split)&&['pump','odometer'].includes(kind)&&
      Number.isInteger(engine)&&Number.isInteger(attempt)&&!seen.has(id));
    seen.add(id);
    const image=sharp(resolve(dirname(file),input.path),{limitInputPixels:960*300}).grayscale();
    const {data,info}=await image.png().toBuffer({resolveWithObject:true});
    check(info.width<=960&&info.height<=300);
    const hash=createHash('sha256').update(data).digest('hex');
    for(const [type,key] of Object.entries({uid,vehicle,session,id,hash}))bind(type,key,split);
    const code=randomUUID();
    await writeFile(join(root,code+'.png'),data,{mode:0o600,flag:'wx'});
    list.push({uid,vehicle,session,id,kind,engine,attempt,split,hash,code});
  }
  await save(join(root,'private.json'),list);
  await packet('A',list);await packet('B',[...list].reverse());
}
async function reconcile(){
  const list=await json(join(root,'private.json'));
  const answers=async role=>{
    const entries=await json(join(root,role+'.json'));
    const map=new Map(entries.map(a=>[a.code,a]));
    check(entries.length===map.size);return map;
  };
  const a=await answers('A'),b=await answers('B'),c=action==='resolve'?await answers('C'):null;
  check(a.size===list.length&&b.size===list.length);
  const review=[],out=[];
  for(const row of list){
    const {code,kind}=row;
    const bytes=await readFile(join(root,code+'.png'));
    check(createHash('sha256').update(bytes).digest('hex')===row.hash);
    const read=map=>{const x=map.get(code);check(x?.kind===kind);return label(kind,x);};
    const first=read(a),second=read(b),disputed=first!==second||first==='uncertain';
    if(disputed)review.push(row);
    out.push({code,split:row.split,disputed,visual:disputed?(c?read(c):'pending'):first});
  }
  if(!c)await packet('C',review);
  else check(c.size===review.length);
  await save(join(root,c?'resolved.json':'comparison.json'),out);
  console.log({count:list.length,review:review.length});
}
if(action==='prepare')await prepare();
else if(action==='compare'||action==='resolve')await reconcile();
else throw Error('prepare NEW_DIRECTORY MANIFEST.json | compare DIRECTORY | resolve DIRECTORY');
