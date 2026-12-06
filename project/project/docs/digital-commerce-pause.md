# Digital commerce pause

New digital checkouts are rejected on the canonical PayPal create route, including mixed carts and the legacy checkout alias. Earlier PayPal orders retain their existing capture and delivery behavior. Digital entitlement lookup and access, receipts, refunds, paid order records, historical listings, and files are unchanged. Keep the historical access and refund copy visible.

Deploy the application and apply `20261206203000_pause_digital_product_publication.sql`. The database change closes direct publication and buyer-view access as well as the application checks. Confirm the live buyer view retains its preceding column shape before applying. Verify with catalog, exact digital product URL, an ordinary physical product, and authenticated historical download access. Do not initiate an actual payment solely to test the pause.

To lift the pause, explicitly remove the database's `enforce_digital_commerce_pause` trigger and restrictive `Pause digital catalog reads for non-owners` policy, restore the buyer view's preceding predicate, and restore the desired storefront entry points and checkout switch together. No data restore is required.
