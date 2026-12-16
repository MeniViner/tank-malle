import { chromium,webkit } from '@playwright/test';
for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
    const page=await browser.newPage({viewport:{width:360,height:740}});
    await page.goto('http://127.0.0.1:5397/scripts/scan-real/platform.html?1');
    await page.waitForFunction(()=>window.summary?.status==='ok');
    const rows=await page.evaluate(async()=> (await import('/scripts/scan-real/offer.tsx')).measure());
    console.log(engine.name(),rows.length);
    for(const i of [0,1,2]){
      const t=rows.map(r=>r[i]).sort((a,b)=>a-b);
      console.log(i,[(t[9]+t[10])/2,t[18],t[19]].map(v=>+v.toFixed(2)));
    }
  }finally{await browser.close();}
}
