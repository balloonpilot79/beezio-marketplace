#!/usr/bin/env python3
"""Independent release transition checks: approved history cannot silently change or disappear."""
import argparse, datetime as dt, json, pathlib
from local_offer_scout import towns_from_sitemap, when
from region_coverage import coordinates, region_keys
from build_review_feed import build
from sync_menu_registry import sync

def read(path):
    return json.loads(pathlib.Path(path).read_text())

def require(condition, message):
    if not condition:
        raise ValueError(message)

def compare_local(baseline, refreshed, report, reviewed, towns, geo, now):
    expected, stats = build(baseline, reviewed, towns, now, report, True)
    for row in expected['offers']:
        if row.get('regionalStates'):
            row['regionalTownKeys'] = region_keys(row, towns, geo)
    require(refreshed == expected, 'Refreshed local rows differ from approved exact-source merge and geographic coverage')
    rows = {r['id']: r for r in refreshed['offers']}
    require(len(rows) == len(refreshed['offers']), 'Duplicate local IDs after refresh')
    source = {r['id']: r for r in report.get('candidates', [])}
    changed = 0
    for old in baseline['offers']:
        new = rows.get(old['id'])
        require(new is not None, 'Lost existing local history: '+old['id'])
        require(new.get('enabled') == old.get('enabled'), 'Local enable switch changed: '+old['id'])
        immutable = {'verifiedAt', 'regionalTownKeys'}
        if old.get('expiryKind') == 'review':
            immutable.add('endsAt')
        require({k:v for k,v in old.items() if k not in immutable} ==
                {k:v for k,v in new.items() if k not in immutable}, 'Changed reviewed terms: '+old['id'])
        if new['verifiedAt'] != old['verifiedAt']:
            require(old['id'] in source and source[old['id']]['verifiedAt'] == new['verifiedAt'], 'New date lacks source evidence: '+old['id'])
            require(when(old['verifiedAt']) < when(new['verifiedAt']) <= now, 'Unverified date: '+old['id'])
            if old.get('expiryKind') == 'review':
                require(when(new['endsAt']) == when(new['verifiedAt']) + dt.timedelta(days=14), 'Wrong review cutoff: '+old['id'])
            changed += 1
    require(changed == stats['exactSourceRechecksRefreshed'], 'Local refreshed evidence count disagrees')
    return changed, stats['inserted']

def compare_menu(baseline, known, result, report, towns, now):
    expected, _ = sync(known, report, towns, now)
    require(expected == result, 'Final menu registry is not exact allowed scout merge')
    def campaigns(registry):
        return {c['id']: c for c in registry['campaigns']}
    before, intermediate, after = map(campaigns, (baseline, known, result))
    require(before.keys() == intermediate.keys() == after.keys(), 'Menu campaign identity changed')
    for ident, campaign in before.items():
        for current in (intermediate[ident], after[ident]):
            require({k:v for k,v in campaign.items() if k!='locations'} ==
                    {k:v for k,v in current.items() if k!='locations'}, 'Changed menu campaign metadata or master switch: '+ident)
        def locations(c):
            found = {(l['state'], l['slug']):l for l in c['locations']}
            require(len(found)==len(c['locations']), 'Duplicate branches: '+ident)
            return found
        old, checked, final = map(locations,(campaign, intermediate[ident], after[ident]))
        require(old.keys()==checked.keys() and old.keys()<=final.keys(), 'Lost or unexpected existing menu branch')
        for k, row in old.items():
            newer=checked[k]
            require(row['enabled']==newer['enabled']==final[k]['enabled'], 'Branch enable switch changed: '+str(k))
            require(row['state']==newer['state']==final[k]['state'] and row['city']==newer['city']==final[k]['city'], 'Branch moved: '+str(k))
            require(when(row['checkedAt'])<=when(newer['checkedAt'])<=when(final[k]['checkedAt'])<=now, 'Branch evidence date regressed: '+str(k))
            if row['checkedAt']==newer['checkedAt']:
                require(row==newer,'Held menu branch changed without evidence: '+str(k))
            elif ident=='taco-johns-menu':
                require({a:b for a,b in row.items() if a not in ('checkedAt','reviewBy')} ==
                        {a:b for a,b in newer.items() if a not in ('checkedAt','reviewBy')}, 'Taco Johns terms or identity changed: '+str(k))
        for k,row in final.items():
            require(when(row['checkedAt']) < when(row['reviewBy']) <= when(row['checkedAt'])+dt.timedelta(days=14),
                    'Branch deadline exceeds freshness window: '+str(k))

def main():
    p=argparse.ArgumentParser()
    for name in ('baseline','candidate','scouted','reviewed','known-menus','subway','sitemap','zip-coordinates','market-zips'):
        p.add_argument('--'+name,required=True)
    a=p.parse_args(); base=pathlib.Path(a.baseline); candidate=pathlib.Path(a.candidate)
    now=dt.datetime.now(dt.timezone.utc)
    towns=towns_from_sitemap(a.sitemap)
    local_count,new_count=compare_local(read(base/'local-specials.json'),read(candidate/'local-specials.json'),read(a.scouted),read(a.reviewed),towns,coordinates(a.zip_coordinates,a.market_zips),now)
    compare_menu(read(base/'corporateMenuCampaigns.json'),read(a.known_menus),read(candidate/'corporateMenuCampaigns.json'),read(a.subway),towns,now)
    print(f'Transition verified: {local_count} exact rechecks, {new_count} independently reviewed additions, all held history and switches preserved; exact menu source merge validated.')

if __name__=='__main__':
    main()
