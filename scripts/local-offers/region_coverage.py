#!/usr/bin/env python3
"""Produce a small, explicit attraction day-trip market list from trusted static Census ZIP centroids.
Approximate straight-line distance, not road time; no visitor geolocation or runtime lookup.
"""
import argparse,csv,json,math,pathlib
from local_offer_scout import slug,towns_from_sitemap

def distance_miles(a,b):
    lat1,lon1,lat2,lon2=map(math.radians,(*a,*b)); x=math.sin((lat2-lat1)/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 3958.8*2*math.asin(min(1,math.sqrt(x)))

def coordinates(zip_file,markets_file):
    z={zip_code:(float(lat),float(lon)) for zip_code,lat,lon in csv.reader(open(zip_file))}
    return {(state,slug(city)):z[zip_code] for city,state,zip_code in csv.reader(open(markets_file),delimiter='\t') if zip_code in z}

def region_keys(offer,towns,coords,radius=150):
    if offer.get('category')!='attraction':return []
    origin=(offer['state'],slug(offer['city']));states=set(offer['regionalStates']);p=coords.get(origin)
    if not p:return []
    return sorted(state.lower()+'/'+city for (state,city),url in towns.items() if (state,city)!=origin and state in states and (state,city) in coords and distance_miles(p,coords[(state,city)])<=radius)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--feed',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--zip-coordinates',required=True);p.add_argument('--market-zips',required=True);p.add_argument('--output',required=True);a=p.parse_args();feed=json.loads(pathlib.Path(a.feed).read_text());towns=towns_from_sitemap(a.sitemap);geo=coordinates(a.zip_coordinates,a.market_zips)
    for row in feed['offers']:
        if row.get('regionalStates'):row['regionalTownKeys']=region_keys(row,towns,geo)
    pathlib.Path(a.output).write_text(json.dumps(feed,indent=2,ensure_ascii=False)+'\n')
