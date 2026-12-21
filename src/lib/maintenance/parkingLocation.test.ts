import { describe, expect, it } from 'vitest';
import catalogData from '../../../public/parking-location/v1/catalog.json';
import {matchParkingLocation,type ParkingLocationCatalog} from './parkingLocation';
const catalog=catalogData as unknown as ParkingLocationCatalog;
const point={latitude:31.669835,longitude:34.570686,accuracy:5};
describe('matchParkingLocation',()=>{
  it('matches a real named municipal and parking polygon from the pinned data',()=>{
    expect(matchParkingLocation(catalog,point)).toEqual({city:'אשקלון',place:'חניה מכללת אשקלון'});
  });
  it('does not guess a lot at poor precision or in unmapped space',()=>{
    expect(matchParkingLocation(catalog,{...point,accuracy:80})).toEqual({city:'אשקלון',place:''});
    expect(matchParkingLocation(catalog,{...point,accuracy:350})).toEqual({city:'',place:''});
    expect(matchParkingLocation(catalog,{latitude:0,longitude:0,accuracy:1})).toEqual({city:'',place:''});
  });
  it('returns no match for overlapping differently named polygons or a boundary fix',()=>{
    const a = catalog.lots.find(row=>row[0]==='חניה מכללת אשקלון' && row[1][0]<point.longitude&&row[1][2]>point.longitude)!;
    expect(a).toBeTruthy();
    expect(matchParkingLocation({...catalog,lots:[a,['דומה',a[1],a[2]]] },point).place).toBe('');
    expect(matchParkingLocation({...catalog,lots:[a]}, {...point,longitude:a[1][0]}).place).toBe('');
  });
});
