# Cafe — fullstack demo (Next.js + Firebase)

**DEMO / SANDBOX.** No real money moves and no card numbers are ever collected.

## Quick start (local emulators)

Needs Node 22+ and Java 21+ (for the Firestore emulator).

```bash
npm install
cp .env.example .env.local
npm run emulators          # terminal 1
npm run seed               # terminal 2
npm run dev                # http://localhost:3000
```

In the emulator's Google sign-in popup you can create any account. Use `mrsahargames@gmail.com` to get the admin.
Use a **second** account to shop: checkout and claims are for the `client` role only.

## Real Firebase project

1. Create a project, enable **Authentication → Google** and **Firestore**.
2. In `.env.local`, fill the `NEXT_PUBLIC_FIREBASE_*` values and `FIREBASE_PROJECT_ID`, set `NEXT_PUBLIC_USE_EMULATORS=false`,
   delete both `*_EMULATOR_HOST` lines and provide `FIREBASE_SERVICE_ACCOUNT_BASE64` (or application default credentials).
3. `npx firebase deploy --only firestore --project <id>` (rules and indexes).
4. Add your domain under Authentication → Authorized domains, then `npm run build && npm start`.
5. Optional demo data: `npm run seed -- --allow-production` (needs application default credentials). Never on a live shop.

## Environment variables

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_FIREBASE_*` | Browser SDK config (public) |
| `NEXT_PUBLIC_USE_EMULATORS` | `true` for local emulators |
| `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_BASE64` | Admin SDK |
| `ADMIN_BOOTSTRAP_EMAIL` | Defaults to `mrsahargames@gmail.com` |
| `PAYMENT_WEBHOOK_SECRET` | HMAC secret, 16+ characters |
| `PRODUCT_API_SECRET_*` | Secrets an external product API may use; Firestore stores only the name |
| `PRODUCT_API_ALLOW_INSECURE_LOCAL` | Allows http/localhost product APIs, ignored in production |

## File tree

```
firestore.rules  firestore.indexes.json  firebase.json  .env.example
scripts/  seed.ts  seedData.ts  send-webhook.ts
tests/    fakeFirestore.ts  unit/{ledger,productApi}.test.ts  emulator/rules.test.ts
src/
  lib/shared/   types.ts  schemas.ts (Zod)  pricing.ts
  lib/server/   http.ts (RBAC middleware)  users.ts (bootstrap, roles, credits)
                payments.ts (checkout, webhook, refunds)  claims.ts  analytics.ts
                records.ts (ledger + audit)  firebaseAdmin.ts  errors.ts
    product-api/  types.ts  providers.ts  mapper.ts  safeFetch.ts  mockPreset.ts
  lib/client/   firebase.ts  auth.tsx  api.ts  cart.tsx  hooks.ts
  components/   Nav  CartDrawer  ProductCard  ui  admin/useDirectory
  app/          page (storefront)  checkout  orders  account  staff
                admin/{page, claims, orders, staff, clients, products}
                api/{auth/sync, products, checkout, claims, payments/webhook,
                     staff/orders/[id], admin/...}
```

## Schema

Money is integer cents, timestamps are ISO-8601 UTC strings.

| Collection | Contents | Client SDK read |
|---|---|---|
| `users/{uid}` | role, disabled, shift, credit balance, totals | self, admin |
| `products/{id}` | Product DTO | public |
| `product_costs`, `order_costs` | unit / order cost | admin |
| `orders/{id}` | lines, tender, payment + fulfilment status | owner, staff, admin |
| `ledger_entries/{id}` | append-only money and credit movements | owner, admin |
| `claims/{id}` | refund / credit / payout requests | owner, admin |
| `audit_logs/{id}` | actor, action, target, details | admin |
| `system_config/product_api` | active source and mapping | admin |
| `idempotency`, `payment_events`, `product_overrides` | server bookkeeping | none |

All client writes are denied. Composite indexes: `(uid ASC, createdAt DESC)` on `orders`, `claims`, `ledger_entries`.

## Security model

- Every API call verifies the ID token with revocation checking.
- A role counts only if the **custom claim and the stored profile agree**, so a demotion takes effect at once.
- Bootstrap requires the verified email, the `google.com` provider and an exact address match. It is idempotent and audited.
- You cannot demote or disable yourself, the bootstrap admin, or the last active admin.
- External product URLs: https and public addresses only, no redirects, 4 s timeout, 1 MB limit. Secret env names must start with `PRODUCT_API_SECRET_`.
- Ledger and audit records are written with `create` and never updated by the app. A project owner with console access can still change them.

## Money rules

- Prices are computed on the server. `Idempotency-Key` + request hash makes checkout retries safe.
- Credits are deducted in the same transaction that checks the balance; a declined payment returns them.
- Loyalty: 5% of the card portion.
- One compensation per order (a refund, a claim credit or a payout). Claims open for 14 days.
- Revenue = gross sales. Net margin = revenue − COGS − supplier − overhead − refunds − chargebacks − payouts. Record only non-ingredient bills as supplier costs, or COGS is counted twice.

## Webhook simulation

Choose "Stays pending until webhook" at checkout, then:

```bash
npm run webhook -- <orderId> succeeded   # or failed / refunded
```

## Tests

```bash
npm run typecheck
npm test              # 35 unit tests, in-memory Firestore stand-in
npm run test:rules    # security rules, needs the Firestore emulator
```

## Verification checklist (run against the emulators)

- [ ] `npm run test:rules` passes
- [ ] Bootstrap account becomes admin; a second account becomes client; one `admin.bootstrap` audit entry after re-login
- [ ] Card success, decline, delayed + webhook, wallet, split
- [ ] Two tabs spending the same credits: one succeeds, one gets "Insufficient cafe credits"
- [ ] Claim → approve → mark paid; a second settlement is refused
- [ ] Promote a client to staff in another window: the staff board appears without signing out
- [ ] Disable a user: their next request fails
- [ ] External source pointing at a dead URL: saving is refused; if it dies after saving, the house menu shows with a notice
- [ ] CSV export opens with correct columns

## Known limitations

- No rate limiting, CSP, or response caching for the public menu (each request calls an external source).
- Lists are capped (100 orders/claims live, 500 users); analytics reads every ledger row in the date range.
- A delayed payment holds credits until a webhook arrives; there is no expiry job.
- External products have no unit cost, so their COGS counts as zero.
- Analytics days are UTC.
- Route Handlers are used instead of Cloud Functions.
