# Directory Powerhouse: bulk listing import

Verified property and vehicle businesses with active Directory Powerhouse access can upload their own inventory. Open **Real Estate and Vehicle Listings**, select the listing type, and expand **Bulk inventory import**. Download the JSON template, replace the placeholders with genuine listings, and upload at most 25 records (250 KB) at a time. Use each record's stable inventory ID from your existing inventory system. Never recycle a retired ID for a different listing. Prices are whole U.S. cents, and each record needs one or more publicly accessible HTTPS photos and a business contact method.

**Check file** verifies the JSON format and displays the number of records. **Import for review** validates the listing details and stages them. If one row fails, nothing from the file is saved. Unchanged rows do not affect publication or moderation. An updated inventory ID updates the same listing and sends it back through review. The importer does not match old manual listings or remove unmentioned inventory. Use the existing management controls to close or renew listings. Do not include an already-entered manual listing in the bulk feed unless the manual entry has been handled separately.

Imports are local by default. The uploader cannot choose owner, verification, approval, expanded reach, fees, or placement in the file. The import itself doesn't charge a fee or replace the existing approval and advertisement authorization process. Entitlement is checked again when writing.

## Release check

Apply the shared Directory Powerhouse entitlement migration followed by `20261205195820_powerhouse_classified_inventory.sql` before deploying the UI. Use a test project/account to check an entitled, verified business can import genuine test fixtures in review mode, re-upload identical data without duplicates, and cannot override moderation. Verify a free account can still enter one listing the usual way but cannot import a batch.
