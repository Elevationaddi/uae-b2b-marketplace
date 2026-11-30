# Scalability and performance assessment

**Audit date:** 2026-11-30. **No figure in this document is an estimate presented as a measurement.** The only measurement is the local read-path check below.

## What has actually been measured

`pnpm perf:check` on 2026-11-30: 50 concurrent anonymous clients for 20 seconds against the API on one container, test profile, local PostgreSQL in Docker, the small fictional seed (12 categories, 3 storefronts, a handful of products). Result: 6,936 requests, 347 requests per second, 0 errors, p50 144 ms, p95 218 ms, p99 295 ms across home, categories, search, suggestions, product, related products, suppliers and reviews.

**What this does not show:** behaviour with a large catalogue, signed-in users, writes (checkout, RFQs, messages), Vercel cold starts, the network distance from Vercel `fra1` to Render Frankfurt, the 256 MB Render Free database, or file uploads. Nothing else has been load-tested.

## Design characteristics that help

- Stateless API and web on serverless functions: horizontal scale is automatic on Vercel within plan limits.
- Indexed queries for the main lists; trigram GIN index for product search (`product_versions_search_trgm`); cursor pagination.
- Background work in the database with leases, safe with several workers.
- Money and stock writes are short transactions with row locks, so correctness holds under concurrency (tested for last-unit stock and quote acceptance).

## Likely bottlenecks, in the order they will appear

1. **Database connections.** Each Vercel function instance opens its own Prisma pool. Render Free allows 100 connections and offers no pooler. With `connection_limit=3`, about 30 warm instances exhaust it. Paid Render plans raise memory, not necessarily the connection limit (confirm); a PgBouncer service on Render is a paid add-on.
2. **Database size and memory.** Render Free has 256 MB RAM and 1 GB storage. Product images are in Blob, but messages, audit events, notifications, order events and ledger rows grow continuously. Search on trigram indexes needs memory as the catalogue grows.
3. **Scheduler cadence.** On Vercel Pro, one cron call per minute drains the outbox and payment events in batches (`outbox.dispatch` drains up to 10 batches of 20 per run). Roughly a few thousand emails per hour; at higher volume the batch sizes or call frequency need tuning. On Hobby it runs once a day, which is unusable.
4. **Function duration.** API function `maxDuration` is 60 s; exports and large lists must stay paginated.
5. **Uploads.** 10 MB default limit through the API function; Vercel request body limits for functions apply (confirm the current limit before raising `UPLOAD_MAX_BYTES`). Large files would need direct-to-Blob client uploads (code change).
6. **Reporting.** Finance summaries and exports query live tables; at tens of thousands of orders they need summary tables or read replicas (Render read replicas are a paid feature).

## Assessment by scale

| Scale | Can the architecture support it? | Infrastructure needed | Evidence level |
|---|---|---|---|
| 100 businesses, 100 suppliers | Yes, very likely | Paid Render PostgreSQL (smallest plans), Vercel plan with minute cron | Design reasoning + small local load check |
| 1,000 businesses, 1,000 suppliers | Probably, with tuning | Larger Render database (1-4 GB RAM), connection pooling, measured indexes | Untested |
| 10,000 businesses | Unknown | Larger database, pooling, possibly read replica, summary tables for reporting, direct Blob uploads | Untested; needs a load test before committing |
| Large catalogues (100,000+ SKUs) | Unknown | Search quality and speed with trigram only; may need PostgreSQL full-text configuration for Arabic | Untested |
| Many simultaneous checkouts | Correct under concurrency (tests); throughput untested | Database CPU | Concurrency tested, throughput not |
| High RFQ and message volume | Polling-based notifications add load | Realtime would need a different approach on serverless | Untested |

## When free or included allowances run out

| Allowance | Limit | Effect |
|---|---|---|
| Render PostgreSQL Free | 1 GB, 256 MB RAM, 100 connections, expires after 30 days, no backups | Unsuitable for any real data regardless of volume |
| Render Hobby workspace bandwidth | 5 GB per month, then USD 0.15 per GB (billed only if a payment method is on file; otherwise services suspend) | Database traffic from Vercel counts; a busy pilot could exceed it |
| Vercel Hobby | 1,000,000 invocations, 4 active CPU-hours, 100 GB transfer per month; features stop when exceeded; cron once a day | Not suitable for a functional scheduler; commercial use unverified |
| Vercel Pro | USD 20 credit per month shared by all projects on the team (including your existing project) | Usage above the credit is billed unless project budgets pause it |
| Vercel Blob (Hobby) | 1 GB storage, 10 GB transfer per month | Documents and images of a pilot fit; growth needs Pro usage pricing |
| GitHub Actions | Monthly free minutes for private repositories | CI stops at a USD 0 budget when exhausted |

## Scaling roadmap (approved platforms only)

1. **Pilot:** Vercel plan with minute cron, Render paid PostgreSQL with PITR (smallest plan that holds the data), scanner service on Render, measured load test with a realistic catalogue.
2. **First growth:** larger Render database plan; connection pooling on Render; direct-to-Blob uploads; summary tables for finance reports; scheduler batch tuning.
3. **Later:** read replica for reporting (paid Render feature, confirm), Render high-availability option (confirm), moving the API to a Render web service (Option B) if long-lived connections or background throughput become the constraint.

Each step needs your spending approval; none needs a new platform.
