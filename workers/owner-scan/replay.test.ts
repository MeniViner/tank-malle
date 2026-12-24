import {expect,it,vi} from 'vitest';
import {generateKeyPair,SignJWT} from 'jose';
import worker from './index.mjs';
const state=vi.hoisted(()=>({key:undefined as CryptoKey|undefined}));
vi.mock('jose',async importOriginal=>({
  ...await importOriginal<typeof import('jose')>(),
  createRemoteJWKSet:()=>async()=>state.key,
}));
it('runs the signed Worker envelope with local JWKS and deterministic provider responses',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  state.key=publicKey;
  const uid='fixture';
  const sign=(issuer:string,audience:string,subject:string)=>new SignJWT({email_verified:true,admin:true,firebase:{sign_in_provider:'google.com'}})
    .setProtectedHeader({alg:'RS256'}).setSubject(subject).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('3m').sign(privateKey);
  const id=await sign('https://securetoken.google.com/tank-malle','tank-malle',uid);
  const app=await sign('https://firebaseappcheck.googleapis.com/157993868783','projects/157993868783','1:157993868783:web:a742075707dfd7d09a6a1a');
  const provider=vi.fn();
  vi.stubGlobal('fetch',provider);
  try{
    const run=()=>worker.fetch(new Request('https://worker.test/scan/pump',{method:'POST',headers:{
      Authorization:'Bearer '+id,'X-Firebase-AppCheck':app,Origin:'https://localhost','Content-Type':'image/jpeg'},
      body:new Uint8Array([255,216,1,2,255,217])}),{OWNER_UID:uid,GEMINI_API_KEY:'fixture'});
    const answer='{"total":"150.00","liters":"19.765","price":null}';
    provider.mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{thought:true,text:'ignored'},{text:answer}]}}]}));
    const success = await run();
    expect(success.status).toBe(200);
    expect(await success.text()).toBe(answer);
    const payload = JSON.parse(provider.mock.calls[0][1].body);
    expect(payload.contents[0].parts[1].inlineData).toEqual({
      mimeType: 'image/jpeg', data: '/9gBAv/Z',
    });
    expect(provider.mock.calls[0][1].body).not.toMatch(/19\.765|150\.00|7\.61|fixture/);
    for(const status of [429,500]){
      provider.mockResolvedValueOnce(new Response(null,{status}));
      expect((await run()).status).toBe(status===429?429:502);
    }
    provider.mockResolvedValueOnce(Response.json({candidates:[]}));
    expect((await run()).status).toBe(502);
  }finally{vi.unstubAllGlobals();}
});
