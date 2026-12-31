import unittest,json
from chain_source_monitor import structured_chain_candidates
from local_offer_scout import when
from national_discovered import compile_offers
NOW=when('2026-12-30T21:00:00Z')
class NationalDiscovered(unittest.TestCase):
 def test_unknown_scope_held_explicit_us_accepted_earlier_expiry_respected(self):
  brand='mcdonalds';url='https://www.mcdonalds.com/us/en-us/deals.html'
  master=[{'brand':brand,'url':url,'category':'restaurant'}]
  data={'@type':'Offer','name':'Free fries deal','description':'Free fries with purchase.','price':'1.00','priceCurrency':'USD','validFrom':'2026-12-29T00:00:00Z','validThrough':'2027-01-05T00:00:00Z','seller':{'name':'McDonald’s'}}
  parse=lambda d:structured_chain_candidates('<script type="application/ld+json">'+json.dumps(d)+'</script>',brand,url,NOW)
  wrap=lambda rows:[{'chains':[{'brand':brand,'sourceUrl':url,'structuredOfferCandidates':rows}]}]
  self.assertEqual(compile_offers(master,wrap(parse(data)),[],NOW),[])
  correct=parse({**data,'eligibleRegion':{'@type':'Country','name':'United States'}})
  rows=compile_offers(master,wrap(correct),[],NOW);self.assertEqual(len(rows),1);self.assertEqual(rows[0]['brandKey'],brand)
  self.assertEqual(compile_offers(master,wrap(correct),rows,when('2027-01-05T00:00:00Z')),[])
