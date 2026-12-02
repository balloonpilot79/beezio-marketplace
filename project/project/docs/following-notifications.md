# Beezio following and notifications

Customers can follow business pages and U.S. communities for free. New follows start with every applicable category enabled. A community follow never changes the customer's shopping area. My Feed stays available when notifications are muted or switched off.

## Website rollout

1. Apply `20261202180000_following_notifications.sql` after the existing business follow and classified listing migrations. The migration keeps existing follows and restores up to seven days of recent eligible product activity. The other categories begin collecting new public activity when the migration runs.
2. Deploy the site and Netlify Functions from the same source revision. Keep `BEEZIO_NEWSLETTER_OWNER_APPROVED` unset. Newsletter opt-outs still work and transactional email uses its existing routes.
3. Use a customer account to follow a storefront and two communities. Publish a test item through the normal approval path, mark its notification as read, then withdraw the item. Verify the public feed, bell, mobile layout and dashboard aggregates using the test account.

Businesses manage announcements and see aggregate activity under **Audience and announcements**. Admins can approve or remove announcements and compare community activity under **Following and notification performance**.

A follow is attached to its Beezio business account. Branded storefronts hosted by the same account share that account's followers. Community matches use the content's public city and state. Location-based promotions and listings follow their publication and expiry windows. Website summaries are due at 8 a.m. daily or Mondays in the customer's selected time zone, with quiet hours applied. Notice history covers recent activity that remains public. Large bursts produce up to three instant website notices per business and category per hour, while My Feed can show the remaining eligible activity.

## Optional browser push

1. Generate a VAPID key pair with the installed `web-push` CLI. Keep the private key and a separate random worker secret of at least 32 characters in server-side secret storage.
2. Configure Netlify Functions with `BEEZIO_PUSH_PUBLIC_KEY`, `BEEZIO_PUSH_PRIVATE_KEY` and `BEEZIO_PUSH_WORKER_SECRET`.
3. After confirming available compute allowance, configure an authenticated scheduler to POST to `https://beezio.co/.netlify/functions/following-push-worker` using the worker secret as its bearer credential. Start with a five-minute interval. Set the function-scoped `BEEZIO_PUSH_ENABLED=true` when ready to accept opt-ins. No schedule is installed by this change.
4. Send a real test notification on a compatible desktop browser and Android, then on an iPhone using Beezio from its Home Screen. The iPhone requires iOS 16.4 or later and a separate permission gesture inside the installed web app.
5. Check delivery totals and failures in the admin dashboard. Successful delivery means the browser's push service accepted the message. The service worker sends click-throughs to the relevant Beezio page. Verify that unsubscribing, a removed listing and denied device permissions behave as expected.

The worker sends up to one push per device per hour and three per day. Invalid subscriptions are deactivated. Push and summary preferences are stored in Supabase and can be used by a future native application. The website works independently of device installation and push permission.

This implementation uses the existing Supabase and Netlify projects and the browser vendors' Web Push services. No paid provider is added. Website traffic and the optional worker use existing function and database capacity. The worker checks up to 100 subscriptions per invocation. Check usage and delivery latency before increasing processing frequency or parallelism, and keep the worker disabled until any additional spend is approved. The service-role-only `following_prune()` function removes data outside the 90-day retention window and can be run with existing maintenance when scheduled.
