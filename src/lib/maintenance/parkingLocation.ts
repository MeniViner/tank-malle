type Point = readonly [longitude:number, latitude:number];
type Ring = readonly Point[];
type Feature = readonly [name:string, bounds:readonly [number,number,number,number], rings:readonly Ring[]];
export type ParkingLocationCatalog = {version:1; cities:readonly Feature[]; lots:readonly Feature[]};
export type ParkingLocationFix = {latitude:number; longitude:number; accuracy:number};
export type ParkingLocationMatch = {city:string; place:string};

let catalogLoad: Promise<ParkingLocationCatalog> | undefined;
export function loadParkingLocationCatalog() {
  if (!catalogLoad) catalogLoad = fetch('/parking-location/v1/catalog.json',{credentials:'omit'}).then(async response=>{
    if (!response.ok) throw new Error('Parking map unavailable');
    const data: ParkingLocationCatalog = await response.json();
    if (data?.version!==1 || !Array.isArray(data.cities) || !Array.isArray(data.lots)) throw new Error('Invalid parking map');
    return data;
  }).catch(error=>{catalogLoad=undefined;throw error;});
  return catalogLoad;
}

function query(enclosing:readonly Feature[], fix:ParkingLocationFix, mx:number, my:number, radius:number) {
  const {longitude:x,latitude:y} = fix;
  const names = new Set<string>(), edges = new Set<string>();
  for (const [name,[left,bottom,right,top],rings] of enclosing) {
    if(x<left-radius/mx||x>right+radius/mx||y<bottom-radius/my||y>top+radius/my)continue;
    let inside = false, tooClose = false;
    for(const ring of rings) {
      for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const [ax,ay]=ring[j],[bx,by]=ring[i];
        if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
        const px=(ax-x)*mx, py=(ay-y)*my, dx=(bx-ax)*mx, dy=(by-ay)*my;
        const span=dx*dx+dy*dy;
        const at=span ? Math.max(0,Math.min(1,-(px*dx+py*dy)/span)) : 0;
        if ((px+dx*at)**2+(py+dy*at)**2<=radius**2) tooClose=true;
      }
    }
    // Include edge-overlapping polygons as ambiguous when the fix is contained in more than one differently named feature.
    if (inside && !tooClose) names.add(name);
    if (tooClose) edges.add(name);
  }
  if(names.size!==1 || edges.size) return '';
  return [...names][0];
}

/** Only accept named polygons that contain the fix and its full accuracy buffer.
 * No centroid, distance-to-a-nearby-lot, address service or coordinate upload. */
export function matchParkingLocation(catalog:ParkingLocationCatalog,fix:ParkingLocationFix): ParkingLocationMatch {
  if (!Number.isFinite(fix.latitude)||!Number.isFinite(fix.longitude)||!Number.isFinite(fix.accuracy)||fix.accuracy<0||fix.accuracy>250||Math.abs(fix.latitude)>85||Math.abs(fix.longitude)>180) return {city:'',place:''};
  const mx=111_320*Math.cos(fix.latitude*Math.PI/180), my=110_574;
  // 8m beyond the reported accuracy covers the catalog's small shape simplification and rounding.
  const radius=Math.max(4,fix.accuracy)+8;
  return {city:query(catalog.cities,fix,mx,my,radius),place:fix.accuracy<=50?query(catalog.lots,fix,mx,my,radius):''};
}
