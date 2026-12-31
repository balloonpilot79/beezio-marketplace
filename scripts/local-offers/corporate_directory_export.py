#!/usr/bin/env python3
"""Reuse existing public OSM directory artifacts offline for corporate candidate
sources. No Supabase, no new map requests, no public write; no local merchants."""
import argparse, json, pathlib, re
from urllib.parse import urlsplit
from corporate_policy import normalized
from local_offer_scout import safe_url, towns_from_sitemap

DOMAINS={
 'publix':('publix.com',),'hy vee':('hy-vee.com',),'caseys':('caseys.com',),'mcdonalds':('mcdonalds.com',),
 'subway':('subway.com',),'burger king':('bk.com',),'taco bell':('tacobell.com',),'panda express':('pandaexpress.com',),
 'arbys':('arbys.com',),'popeyes':('popeyes.com',),'kfc':('kfc.com',),'taco johns':('tacojohns.com',),
 'circle k':('circlek.com',),'loves':('loves.com',),'pilot':('pilotcompany.com',),'flying j':('pilotcompany.com',),
 'kwik trip':('kwiktrip.com',),'kwik star':('kwiktrip.com',),'wendys':('wendys.com',),'dominos':('dominos.com',),
 'pizza hut':('pizzahut.com',),'dunkin':('dunkindonuts.com',),'target':('target.com',),'walmart':('walmart.com',),
 'aldi':('aldi.us',),'kroger':('kroger.com',),'texas roadhouse':('texasroadhouse.com',),'chilis':('chilis.com',),'applebees':('applebees.com',),'olive garden':('olivegarden.com',),'buffalo wild wings':('buffalowildwings.com',),'super 8':('wyndhamhotels.com',),'choice hotels':('choicehotels.com',),'marriott':('marriott.com',),'gatorland':('gatorland.com',),'amc':('amctheatres.com',),'cinemark':('cinemark.com',),'regal':('regmovies.com',),'bp':('bp.com',),'shell':('shell.us',),'motel 6':('motel6.com',),'cvs':('cvs.com',),'walgreens':('walgreens.com',),'chick fil a':('chick-fil-a.com',)
}
DOMAINS.update({'blank park zoo':('blankparkzoo.com',),'dollywood':('dollywood.com',),'anakeesta':('anakeesta.com',),'fun spot america':('fun-spot.com',),'ripleys entertainment':('ripleys.com',)})
# Discovery candidates only; no offers or location eligibility implied.
DOMAINS.update({'pancheros': ('pancheros.com',), 'chipotle': ('chipotle.com',), 'qdoba': ('qdoba.com',), 'moes southwest grill': ('moes.com',), 'jimmy johns': ('jimmyjohns.com',), 'jersey mikes': ('jerseymikes.com',), 'firehouse subs': ('firehousesubs.com',), 'culvers': ('culvers.com',), 'sonic drive in': ('sonicdrivein.com',), 'dairy queen': ('dairyqueen.com',), 'hardees': ('hardees.com',), 'carls jr': ('carlsjr.com',), 'jack in the box': ('jackinthebox.com',), 'five guys': ('fiveguys.com',), 'checkers': ('checkers.com',), 'wingstop': ('wingstop.com',), 'raising canes': ('raisingcanes.com',), 'zaxbys': ('zaxbys.com',), 'bojangles': ('bojangles.com',), 'churchs texas chicken': ('churchs.com',), 'little caesars': ('littlecaesars.com',), 'papa johns': ('papajohns.com',), 'papa murphys': ('papamurphys.com',), 'pizza ranch': ('pizzaranch.com',), 'panera bread': ('panerabread.com',), 'starbucks': ('starbucks.com',), 'ihop': ('ihop.com',), 'dennys': ('dennys.com',), 'perkins': ('perkinsrestaurants.com',), 'cracker barrel': ('crackerbarrel.com',), 'outback steakhouse': ('outback.com',), 'longhorn steakhouse': ('longhornsteakhouse.com',), 'red lobster': ('redlobster.com',), 'red robin': ('redrobin.com',), 'tgi fridays': ('tgifridays.com',), 'cheddars scratch kitchen': ('cheddars.com',), 'the cheesecake factory': ('thecheesecakefactory.com',), 'golden corral': ('goldencorral.com',), 'waffle house': ('wafflehouse.com',), 'bob evans': ('bobevans.com',), 'noodles company': ('noodles.com',), 'freddys': ('freddys.com',), 'smoothie king': ('smoothieking.com',), 'tropical smoothie cafe': ('tropicalsmoothiecafe.com',), 'whataburger': ('whataburger.com',), 'in n out burger': ('in-n-out.com',), 'steak n shake': ('steaknshake.com',), 'sky zone': ('skyzone.com',), 'urban air adventure park': ('urbanair.com',), 'topgolf': ('topgolf.com',), 'dave busters': ('daveandbusters.com',), 'chuck e cheese': ('chuckecheese.com',), 'k1 speed': ('k1speed.com',), 'six flags': ('sixflags.com',), 'adventureland resort': ('adventurelandresort.com','adventurelandpark.com'), 'great wolf lodge': ('greatwolf.com',), 'legoland': ('legoland.com',), 'disney parks': ('disneyworld.disney.go.com',), 'universal orlando resort': ('universalorlando.com',), 'sea world': ('seaworld.com',), 'ripley entertainment': ('ripleys.com',)})
ALIASES={'caseys general store':'caseys','caseys general stores':'caseys','dominos pizza':'dominos','pilot travel center':'pilot','loves travel stop':'loves','taco johns restaurant':'taco johns','dunkin donuts':'dunkin'}
def brand_for(name,url):
    key=normalized(name);key=ALIASES.get(key,key)
    try:host=safe_url(url).hostname
    except (ValueError,TypeError):return None
    if key not in DOMAINS or not any(host==d or host.endswith('.'+d) for d in DOMAINS[key]):return None
    return key
def export(root,towns):
    results=[];seen=set()
    for manifest_path in pathlib.Path(root).rglob('manifest.json'):
        try:
            m=json.loads(manifest_path.read_text()); v=m['version'];market=m['market'];state=market['state'].upper();city=market['name'];slug=market['slug']; key=(state,slug.rsplit('-',1)[0])
            if m.get('schema_version')!=1 or not re.fullmatch(r'[0-9a-f]{24}',v) or key not in towns or slug!=key[1]+'-'+state.lower():continue
            for category,group in m['categories'].items():
                if category not in ('restaurants','retail','automotive','things-to-do','lodging','hotels','shopping'):continue
                for i,path in enumerate(group['pages'],1):
                    if path!=f'{v}/{category}/{i}.json':continue
                    page=manifest_path.parent/path
                    if not page.is_file() or page.stat().st_size>2_000_000:continue
                    for row in json.loads(page.read_text()):
                        url=row.get('website');merchant=row.get('name');brand=brand_for(merchant,url)
                        if not brand or (key,brand,url) in seen:continue
                        seen.add((key,brand,url));results.append({'city':city,'state':state,'merchant':brand,'website':url,'approvedForDiscovery':True,'source':'Existing directory artifact; store and offer still need independent verification'})
        except (OSError,ValueError,KeyError,TypeError):continue
    return results
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--directory-output',required=True);p.add_argument('--sitemap',required=True);p.add_argument('--out',required=True);a=p.parse_args()
    rows=export(a.directory_output,towns_from_sitemap(a.sitemap));pathlib.Path(a.out).write_text(json.dumps(rows,indent=2)+'\n')
    print(f'{len(rows)} corporate source leads from existing artifacts; no local independently owned businesses')
