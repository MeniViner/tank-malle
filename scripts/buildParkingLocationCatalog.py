#!/usr/bin/env python3
"""Build the separate ODbL parking database from a pinned Geofabrik regional PBF.

Dependencies: osmium and shapely. Download the source and verify its published
MD5 first; pass both its exact source URL and actual filename. No user data is
read during this process. See public/parking-location/v1/README.txt for licensing.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

import osmium
from shapely import wkb


def name(tags):
    value = (tags.get('name:he') or tags.get('name') or '').strip()
    return value if 0 < len(value) <= 120 else ''


def coords(ring):
    return [[round(x, 6), round(y, 6)] for x, y in ring.coords]


def build(pbf):
    database = {'cities': [], 'lots': []}
    factory = osmium.geom.WKBFactory()

    class Areas(osmium.SimpleHandler):
        def area(self, feature):
            tags = feature.tags
            label = name(tags)
            if not label or tags.get('disused') == 'yes' or tags.get('access') == 'no':
                return
            if tags.get('amenity') == 'parking':
                kind = 'lots'
            elif (tags.get('boundary') == 'administrative' and tags.get('admin_level') == '8'
                  and not re.search(r'מועצה אזורית|regional council|district', label, re.I)
                  and tags.get('place') not in ('suburb', 'neighbourhood', 'quarter', 'borough')):
                kind = 'cities'
            else:
                return
            try:
                geom = wkb.loads(factory.create_multipolygon(feature), hex=True)
                if not geom.is_valid or geom.is_empty:
                    return
                geom = geom.simplify(0.000025, preserve_topology=True)
                if geom.geom_type not in ('Polygon', 'MultiPolygon') or geom.is_empty:
                    return
                polys = [geom] if geom.geom_type == 'Polygon' else geom.geoms
                for poly in polys:
                    bounds = [round(v, 6) for v in poly.bounds]
                    # Drop empty/sliver shapes. Match only containment, never nearest points.
                    if len(poly.exterior.coords) < 4 or poly.area < 1e-9:
                        continue
                    database[kind].append([label, bounds, [coords(poly.exterior), *(coords(ring) for ring in poly.interiors)]])
            except (RuntimeError, ValueError):
                return

    Areas().apply_file(str(pbf), idx='flex_mem')
    for entries in database.values():
        entries.sort(key=lambda row: (row[0], row[1]))
    return database


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('source_url')
    parser.add_argument('expected_md5')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    assert re.fullmatch(r'https://download\.geofabrik\.de/asia/israel-and-palestine/israel-and-palestine-\d{6}\.osm\.pbf', args.source_url)
    md5 = hashlib.md5()
    with args.pbf.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            md5.update(chunk)
    assert md5.hexdigest() == args.expected_md5
    catalog = build(args.pbf)
    print({key: len(rows) for key,rows in catalog.items()})
    assert len(catalog['cities']) > 100 and len(catalog['lots']) > 100, 'Unexpectedly sparse export'
    catalog.update(version=1, source=args.source_url, sourceMd5=md5.hexdigest(), license='ODbL-1.0', attribution='© OpenStreetMap contributors')
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')


if __name__ == '__main__':
    main()
