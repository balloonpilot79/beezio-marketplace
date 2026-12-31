import unittest
from coupon_chain_presence import town_presence
class ChainPresenceTests(unittest.TestCase):
    def test_exact_name_positive_evidence_only(self):
        v='a'*24; root='ankeny-ia/'
        files={root+'manifest.json':{'schema_version':1,'market':{'slug':'ankeny-ia','state':'IA'},'version':v,'categories':{'restaurants':{'pages':[v+'/restaurants/1.json']}},'savings_brands':['caseys','fake']},root+v+'/restaurants/1.json':[{'name':'McDonald’s','id':'node-1'},{'name':'Subway construction company','id':'node-2'},{'name':'Panda Express','id':'node-3'},{'name':'Taco Bell','id':'invalid'}]}
        key,row=town_presence(('IA','ankeny'),lambda path,*args:files[path])
        self.assertEqual(row['brands'],['caseys','mcdonalds','panda express']);self.assertTrue(row['restaurantsComplete'])
    def test_wrong_town_cannot_populate(self):
        self.assertEqual(town_presence(('IA','ankeny'),lambda *args:{'schema_version':1,'market':{'slug':'other-ia','state':'IA'}})[1],None)
