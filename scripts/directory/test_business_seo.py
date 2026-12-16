import json
import unittest
from business_seo import build_business_index

VERSION = "f" * 24
MARKET = {"slug": "daytona-beach-fl", "name": "Daytona Beach", "state": "FL"}

class BusinessSeoTests(unittest.TestCase):
    def test_duplicate_thin_and_local_providers(self):
        rows = [
            {"id":"way-10","name":"A Pest Control", "phone":"never indexed", "address":{"line1":"12 Main", "city":"Daytona Beach","region":"FL"}},
            {"id":"node-11","name":"A Pest Control", "address":{"line1":"12 Main", "city":"Daytona Beach","region":"FL"}},
            {"id":"way-12","name":"Thin mechanic","address":{"city":"Daytona Beach","region":"FL"}},
            {"id":"draft-13","name":"A hidden malformed row"},
        ]
        path = f"{VERSION}/services/1.json"
        data = build_business_index({"market":MARKET,"version":VERSION,"categories":{"services":{"pages":[path]}}}, lambda p: json.dumps(rows))
        self.assertEqual(data["listings"], {"way-10":["services",1,True],"node-11":["services",1,False],"way-12":["services",1,False]})
        self.assertNotIn("never indexed", json.dumps(data))

    def test_rejects_unrelated_storage_path(self):
        with self.assertRaises(ValueError):
            build_business_index({"market":MARKET,"version":VERSION,"categories":{"services":{"pages":["../private.json"]}}}, lambda p: None)
