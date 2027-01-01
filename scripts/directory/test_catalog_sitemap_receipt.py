import datetime as dt, json, unittest
from catalog_sitemap_receipt import extract, validate, digest
NOW=dt.datetime(2027,1,1,tzinfo=dt.timezone.utc)
STAMP='2027-01-01T00:00:00Z'
def xml(*paths):
 return ('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>https://beezio.co'+p+'</loc></url>' for p in paths)+'</urlset>').encode()
class ReceiptTests(unittest.TestCase):
 def test_exact_public_paths(self):
  data=extract(xml('/directory/ia/ottumwa','/store/example','/product/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee','/store/example','/signup'),STAMP,NOW)
  self.assertEqual(data['paths'],['/product/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee','/store/example'])
  raw=json.dumps(data).encode();self.assertEqual(validate(raw,digest(raw),NOW),data)
  with self.assertRaises(ValueError):validate(raw,'0'*64,NOW)
  with self.assertRaises(ValueError):validate(raw,digest(raw),NOW+dt.timedelta(days=7))
 def test_reject_bad_sources(self):
  for value in [xml('/store/private?token=bad','/directory/ia/ottumwa'),xml('/directory/ia/ottumwa','/product/721f1a14-645b-4aee-97b2-ec9ae780eeca'),xml('/store/example'),b'<!DOCTYPE whatever>']:
   with self.assertRaises(ValueError):extract(value,STAMP,NOW)
if __name__=='__main__':unittest.main()
