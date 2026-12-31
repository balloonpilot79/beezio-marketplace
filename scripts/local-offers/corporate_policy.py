"""Shared explicit merchant allowlist for automatic external coupon collection."""
import re, unicodedata, json, pathlib
NAMES=set(json.loads((pathlib.Path(__file__).resolve().parents[2]/'project/project/shared/corporateCouponBrands.json').read_text()))
def normalized(value):
    if not isinstance(value,str):return ''
    value=''.join(c for c in unicodedata.normalize('NFKD',value) if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+',' ',value.replace('’','').replace("'",'').casefold()).strip()
def approved_merchant(value):return normalized(value) in NAMES
