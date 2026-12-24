import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {eligible} from '../../src/lib/scan/sampleStats.ts';
const dir=await mkdtemp(join(tmpdir(),'blind-test-'));
const run=(action,folder='test')=>execFileSync(process.execPath,['scripts/scan-learn/blind.mjs',action,join(dir,folder),join(dir,'manifest')],{stdio:'pipe'});
const get=async name=>JSON.parse(await readFile(join(dir,'test',name+'.json'),'utf8'));
const put=(name,value)=>writeFile(join(dir,name),JSON.stringify(value));
try{
  const manifest=[];
  for(let i=0;i<3;i++){
    const path=i+'.png';
    await sharp(Buffer.from('<svg width="200" height="60"><rect width="200" height="60" fill="white"/><text x="5" y="45" font-size="38">'+(174200+i)+'</text></svg>')).png().toFile(join(dir,path));
    manifest.push({uid:'fixture',vehicle:'car',session:'s',kind:'odometer',attempt:1,engine:5,id:'i'+i,path,split:'evaluation',approvedDisplayOnly:true});
  }
  await put('manifest',manifest);run('prepare');
  const ids=await get('private');
  for(const role of ['A','B']){
    const entries=await get(role);
    for(const item of entries){
      assert.deepEqual(Object.keys(item),['code','kind','status','odometer']);
      const i=ids.findIndex(a=>a.code===item.code);
      item.status=i===2?'unreadable':'read';item.odometer=String(174200+i+(i===1&&role==='A'?1:0));
    }
    await put('test/'+role+'.json',entries);
  }
  run('compare');const third=await get('C');assert.equal(third.length,1);
  third[0].status='uncertain';await put('test/C.json',third);run('resolve');
  const results=await get('resolved');
  assert.deepEqual(results.map(r=>r.visual),['174200','uncertain','unreadable']);
  const r=ids.find(x=>x.code===results[0].code),visual=results[0].visual;
  const row={...r,guess:visual,final:visual,outcome:'read',result:'match',
    provenance:{odometer:'local',multiple:false,applied:4},evidence:{v:2,protected:0,delivery:'local',recognition:'read',
      response:'auto',stage:'off',local:visual,offered:visual,raw:.8}};
  const proof={...r,visual,independent:true};
  assert(eligible(row,'car',proof));assert(!eligible(row,'different',proof));assert(!eligible(row));
  for(const key of ['uid','vehicle','session','path']){
    const x={...manifest[1],uid:'other',vehicle:'other',session:'other',split:'held-out',[key]:manifest[0][key]};
    await put('manifest',[manifest[0],x]);assert.throws(()=>run('prepare','invalid-'+key));
  }
  console.log('Blind workflow PASS. 3 inputs, 1 review, 4 rejected overlaps.');
}finally{await rm(dir,{recursive:true,force:true});}
