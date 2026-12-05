# Local Classifieds

The town's Local Classifieds page has three categories: Help Wanted, Places for Rent, and Looking for a Place to Rent. These are free community notices, not service bookings, real-estate agent listings, or marketplace purchases. No payment or deposit is taken by Beezio in this flow.

## Before release

1. Include `20261205105400_local_classified_posts.sql` in the Supabase migration release before publishing the frontend.
2. Assign an existing active Beezio admin to the moderation queue. Signed-in accounts need a confirmed email to submit or report; no new moderator roles are required.
3. In a test project, sign in and submit a post from a town. Make sure the visitor feed is empty until the admin approves it. Verify it appears in the original town but not another town, and report it from a separate test account.

## Moderate posts

Open the existing Real Estate and Vehicle Advertising admin page and expand **Local Classifieds moderation**. Approve or reject pending notices. Inspect titles, descriptions and the submitted public contact link for scams, private details, or discriminatory job and housing wording before approval. Published notices last 30 days after approval. Do not publish an account email, private phone number, personal address, or other information the poster should keep private. Prefer a public business page, application form, or existing listing link for contact. Beezio does not populate any contact from the account.

Review reported notices in the same panel. Resolve a report if the notice can stay public, or remove the notice when needed. Authors can close their own notices. One author can submit five notices per day, and a signed-in account can report ten daily, once per notice.
