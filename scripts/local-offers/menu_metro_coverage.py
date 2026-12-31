#!/usr/bin/env python3
"""Build a compact nearby-town lookup from existing postal/ZCTA centroids.
No geolocation calls, no invented participating branches, no route-mile claims.
A source town is drawn only from real independently verified branch locations.
"""
import argparse,csv,json,pathlib
from region_coverage import coordinates,distance_miles
from local_offer_scout import slug

def compile_coverage(registry,zip_file,market_file,postal_file,radius=15):
    primary=coordinates(zip_file,market_file)
    zips={z:(float(lat),float(lon)) for z,lat,lon in csv.reader(open(zip_file))}
    points=dict(primary)
    for name,state,z in csv.reader(open(postal_file),delimiter='\t'):
        if z in zips:
            points.setdefault((state,slug(name)),zips[z])
    origins={(l['state'],l['slug']) for c in registry['campaigns'] for l in c['locations'] if l.get('enabled') is True}
    mapping={}
    for state,key in sorted(origins):
        origin=points.get((state,key))
        if not origin:continue
        neighbors={}
        for (s,k),point in points.items():
            if s!=state or k==key:continue
            distance=distance_miles(origin,point)
            if distance<=radius: neighbors[s.lower()+'/'+k]=round(distance,1)
        mapping[state.lower()+'/'+key]=dict(sorted(neighbors.items()))
    return {'schema':1,'radiusMiles':radius,'origins':mapping}

def main():
    p=argparse.ArgumentParser()
    for field in ('registry','zip-coordinates','market-zips','postal-cities','output'):p.add_argument('--'+field,required=True)
    a=p.parse_args()
    registry=json.loads(pathlib.Path(a.registry).read_text())
    data=compile_coverage(registry,a.zip_coordinates,a.market_zips,a.postal_cities)
    pathlib.Path(a.output).write_text(json.dumps(data,separators=(',',':'),sort_keys=True)+'\n')
    print(f"{len(data['origins'])} verified origin towns; {len(set(t for rows in data['origins'].values() for t in rows))} nearby postal town names (not necessarily published Beezio towns)")
if __name__=='__main__':main()
