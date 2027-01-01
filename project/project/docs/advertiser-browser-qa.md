# Private browser QA procedure (not yet executed end to end)
The browser script in `scripts/qa-advertiser-browser.py` exercises the actual React routes, Supabase login, local API proxy and sandbox database. It is not a production smoke or a performance load test. Do not enable payment, use production credentials, deploy a public preview, or use real merchant accounts.

1. Confirm a dedicated sandbox project and inspect baseline counts for users, inquiries, orders, promotions, checkout intents and ledger. Use the existing reviewed migration only there, with no schema changes to production. Create exactly two seller fixtures, an admin and a buyer with confirmed `@example.invalid` email addresses, strong separate random passwords, active corresponding roles, and profiles. No outbound email. If sandbox RLS is narrower than normal, grant narrowly scoped owner SELECT for the exact fixture IDs only; remove the temporary policy after QA. Do not broaden production or general sandbox access.
2. Deploy/enable a separate JWT-protected QA-only inquiry adapter on that sandbox, using the reviewed handler. Guard by exact project and supplied fixture IDs; accept only those authenticated fixture users. The API must handle the same methods, headers, query strings, bodies and responses as the production adapter; all payment actions denied. Never copy service-role credentials to the client or local proxy.
3. In a **fresh checkout** run `npm ci --ignore-scripts`. Set `VITE_SUPABASE_URL` to the isolated sandbox URL, `VITE_SUPABASE_ANON_KEY` to its public anon key, `VITE_ADVERTISING_INQUIRIES_ENABLED=true`, `VITE_PAYMENTS_ENABLED=false`, `VITE_RELEASE_PREVIEW=false`, `VITE_ENABLE_SW=false`. Do not use the normal environment file containing production values.
4. Make an untracked local Vite config with React plugin, host `127.0.0.1`, port `3182`, strictPort true, and a proxy for exactly `/.netlify/functions/business-advertising-inquiries` rewriting only that path to `/functions/v1/<your QA-only adapter slug>` on the dedicated Sandbox URL, retaining query, method, body and Authorization (changeOrigin:true, secure:true). Example:
```ts
import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
const sandbox=process.env.BEEZIO_QA_SUPABASE_URL!;
const slug=process.env.BEEZIO_QA_ADAPTER_SLUG!;
export default defineConfig({plugins:[react()], optimizeDeps:{exclude:['lucide-react']},
 server:{host:'127.0.0.1',port:3182,strictPort:true,proxy:{
 '/.netlify/functions/business-advertising-inquiries':{
 target:sandbox,changeOrigin:true,secure:true,
 rewrite:path=>path.replace('/.netlify/functions/business-advertising-inquiries','/functions/v1/'+slug)
 }}}});
```
Run Vite with the local config. Do not expose or tunnel localhost.
5. Use installed Python Playwright and a functioning headless Chromium; set `BEEZIO_QA_SUPABASE_URL` to the sandbox and `BEEZIO_QA_PROJECT_REF` to the matching ref as a guard. Set the private process environment `BEEZIO_QA_IDENTITY_JSON` to the four synthetic login records keyed `seller_a`, `seller_b`, `admin`, `buyer` with `email` and `password` fields; do not commit any credentials. If using a locally installed browser binary, set `BEEZIO_QA_CHROMIUM`. Run `python scripts/qa-advertiser-browser.py`. It blocks external origins, non-auth sandbox browser mutation requests, and non-intake local POST; the actual intake proxy must independently enforce sandbox and fixture isolation. Browser script prints a pass only after actual UI and API assertions complete; do not treat successful load/build as pass.
6. Inspect exact synthetic rows and verify no changes to existing financial objects or unrelated data. Disable the QA adapter with HTTP 410; remove only exact owned, pre-recorded fixture ID/email pairs, their sessions, identities, roles, profiles and cascaded inquiries; verify baseline counts and no fixture rows remaining. Remove any temporary fixture SELECT rule, stop local app and remove test passwords. Keep empty reviewed sandbox schema only if agreed.

## Current limit
The test script syntax was checked, but the browser flow was not executed: the available Chromium wrapper lacked its binary, the official browser CDN returned 403 when fetching a headless test installation, and the provisioned browser returned ERR_CONNECTION_REFUSED for a loopback-only app. No QA endpoint was re-enabled or new fixture accounts created for this blocked browser attempt. Earlier separately completed authenticated HTTP/QA database tests and local React tests do not substitute for this browser gate.
