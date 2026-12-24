import { bands, pumpRows } from './bands';
import { blobs, type Gray, type RGBA } from './image';
import { rectify, type LineProposal } from './proposals';
import type { EngineResult, Word } from './read';

/** Locate a compact strip of illuminated digits, including on a tilted instrument cluster. */
function illuminatedStrip(image: RGBA): LineProposal | undefined {
  const step = Math.max(1, Math.ceil(Math.max(image.width, image.height) / 560));
  const width = Math.floor(image.width / step), height = Math.floor(image.height / step);
  const mask = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = (y * step * image.width + x * step) * 4;
      const r = image.data[p], g = image.data[p + 1], b = image.data[p + 2];
      const peak = Math.max(r, g, b);
      if (peak < 100 || peak - Math.min(r, g, b) < 75) continue;
      // Join strokes at preview resolution before fitting their orientation.
      for (let dy = -1; dy <= 1; dy++) mask.fill(1, (y + dy) * width + x - 1, (y + dy) * width + x + 2);
    }
  }
  // At digital zoom the whole backlit LCD can be one connected component.
  const candidates = blobs(mask, width, height, 30, width * height * .09).filter(b => {
    const aspect = b.major / b.minor;
    return aspect >= 2.7 && aspect <= 9 && b.minor >= 4 && b.major <= width * .55 &&
      b.x0 > 1 && b.x1 < width - 2 && b.y0 > 1 && b.y1 < height - 2;
  });
  // Prefer an illuminated strip against dark instrument housing. This rejects
  // coloured trim, reflections and the bright edges of a windscreen.
  let best: LineProposal | undefined, bestScore = 0;
  for (const b of candidates) {
    const ux = Math.cos(b.angle), uy = Math.sin(b.angle);
    const brightness = (u: number, v: number) => {
      const x = Math.round((b.cx + ux * u - uy * v) * step);
      const y = Math.round((b.cy + uy * u + ux * v) * step);
      if (x < 0 || x >= image.width || y < 0 || y >= image.height) return 255;
      const p = 4 * (y * image.width + x);
      return Math.max(image.data[p], image.data[p + 1], image.data[p + 2]);
    };
    let surround = 0;
    for (const u of [-.3, 0, .3]) surround += brightness(u * b.major, b.minor) + brightness(u * b.major, -b.minor);
    if (surround / 6 >= 105) continue;
    const score = b.major * b.minor * (1 - surround / (6 * 255));
    if (score > bestScore) {
      bestScore = score;
      best = { level: 0, cx: b.cx * step, cy: b.cy * step, ux, uy, height: b.minor * step,
        length: b.major * step, count: 0, contrast: 0, polarity: 'light' };
    }
  }
  return best;
}

export function displayCloudCrop(image: RGBA, result: EngineResult, firstRow?: Word): Gray | undefined {
  // Pump totals are printed in large digits. Smaller marks on a receipt screen or
  // instruction panel can otherwise win on decoder confidence alone.
  const pumpAnchor = result.kind === 'pump' ? result.words.filter(w => w.digits.length >= 4 && w.fit >= .85)
    .sort((a, b) => b.fit * b.line.height - a.fit * a.line.height)[0] : undefined;
  const anchor = pumpAnchor ?? firstRow ?? result.words.reduce<Word | undefined>((best, word) =>
    !best || word.fit * word.digits.length > best.fit * best.digits.length ? word : best, undefined);
  const illuminated = result.kind === 'odometer' ? illuminatedStrip(image) : undefined;
  const line = illuminated ?? anchor?.line ?? result.candidateLine;
  if (!line) return;
  const pump = result.kind === 'pump';
  // Keep build 32's eligibility envelope before producing a tighter crop.
  // Shrinking the margin must not make an oversized anchor newly eligible.
  const originalHeight=line.height*(illuminated ? 1.45 : pump ? 4.2 : 2.4);
  const originalWidth=line.length+2*line.height*(illuminated ? .45 : pump ? 2.3 : 1.5);
  if(originalWidth*originalHeight>=image.width*image.height*.7 ||
     originalWidth/originalHeight>12 || originalHeight<12)return;
  if(pump){
    const group=pumpRows(bands(result.levels[0]));
    if(!group)return;
    // A pair of independent decimal rows is tighter than a box padded
    // around one anchor. Discard even the space between them.
    const {a,b}=group;
    const supported=(row:typeof a)=>result.words.some(w=>w.dot!=null&&w.digits.length>=4&&w.fit>=.7&&
      Math.abs(w.line.cy-row.y-row.height/2)<row.height*.45&&Math.abs(w.line.cx-row.x-row.width/2)<row.width*.35);
    if(!supported(a)||!supported(b))return;
    const left=Math.max(0,Math.min(a.x,b.x)-Math.round(a.height*.25),Math.ceil(line.cx-line.length/2-2.3*line.height));
    const right=Math.min(image.width,Math.max(a.x+a.width,b.x+b.width)+Math.round(a.height*.25),Math.floor(line.cx+line.length/2+2.3*line.height));
    const top=Math.max(0,a.y-Math.round(a.height*.15));
    const bottom=Math.min(image.height,b.y+b.height+Math.round(b.height*.15));
    const width=right-left,height=bottom-top;
    if(Math.abs(line.uy)>.05||top>a.y||bottom<b.y+b.height||left>Math.min(a.x,b.x)||
      right<Math.max(a.x+a.width,b.x+b.width)||width*height>image.width*image.height*.4||height<24)return;
    const crop=rectify(result.levels,{...line,cx:(left+right)/2,cy:(top+bottom)/2,ux:1,uy:0,length:width,height},
      Math.min(height,300,Math.floor(960*height/width)),false,0,1);
    for(let y=0;y<crop.height;y++){
      const sy=top+y*height/crop.height;
      if(sy>a.y+a.height+2&&sy<b.y-2)crop.data.fill(127,y*crop.width,(y+1)*crop.width);
    }
    return crop;
  }
  if(!illuminated&&(!anchor||anchor.digits.length<4))return;
  const band = illuminated ? 1.45 : 1.7;
  const padding = illuminated ? .45 : .65;
  const h = line.height * band, w = line.length + 2 * padding * line.height;
  if (w * h >= image.width * image.height * .45 || w / h > 12 || h < 12) return;
  return rectify(result.levels, line, Math.min(300, Math.max(1, Math.floor(960 * h / w))),
    !illuminated && !!anchor?.flipped, padding, band);
}
