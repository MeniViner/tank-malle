// Development only. Rasterize individual glyphs, never transactions or test images.
// Usage: node scripts/scan-real/glyphs.mjs /path/to/LiberationSans-Regular.ttf
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const fontfile=process.argv[2];
assert.equal(createHash('sha256').update(readFileSync(fontfile)).digest('hex'),'8d91388f1d3604b3b8ae0e3ee2d140e50cd6122f9214514f4aca772540a4076d');
const glyphs={};
for(const text of '0123456789'){
  const a=await sharp({text:{text,font:'Liberation Sans 100',fontfile}}).resize(8,12,{fit:'fill'}).greyscale().raw().toBuffer();
  assert.equal(a.length,96);
  glyphs[text]=Array.from(a,v=>Math.round(v/17).toString(16)).join('');
}
console.log(JSON.stringify(glyphs,null,2));
