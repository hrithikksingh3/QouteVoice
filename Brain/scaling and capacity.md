# Scaling & capacity — "what happens when it grows?"

This is the **system design** page. Practise explaining it out loud.

## 1. Current limits (free tier) — know these numbers
| Resource | Limit | Meaning for us |
|---|---|---|
| Workers requests | **100,000 / day** | ≈ 1.15 req/s average; a busy user session is ~20–60 requests → **~1,500–5,000 active sessions/day** |
| Workers CPU | **~10 ms / request** | drives every design choice (PDF, hashing) |
| Worker bundle | 3 MB compressed | ours: **231 KiB** |
| Neon storage | 0.5 GB | a quotation with 5 lines ≈ 2–3 KB → **~150,000 quotations** |
| Neon compute | ~100 CU-hours/month, sleeps after ~5 min | fine for sporadic use; **don't ping** |
| KV | 1 GB, 1,000 writes/day, 100k reads/day | logos only → ~1,000 uploads/day |
| Resend | 100 emails/day | the first limit a growing business hits |
| Render static | 100 GB bandwidth/month | frontend ≈ 130 KB per first load → ~700k visits |

## 2. A quick capacity estimate (how to reason)
Assume 1,000 users, each makes 3 quotations/month and opens the app 10 times/month:
- Page loads: 1,000 × 10 = 10,000/month (static → free CDN).
- API calls: each load ≈ 6 calls → 60,000 + quotation work 3 × 30 calls × 1,000 = 90,000 → **~150k/month = 5k/day** → **5 % of the daily limit**.
- Emails: 3 × 1,000 = 3,000/month = 100/day → **right at the Resend free cap** (first bottleneck).
- Storage: 3,000 quotations/month × 3 KB = 9 MB/month → years of headroom.

## 3. What breaks first, and the fix (in order)
1. **Email cap (100/day)** → upgrade Resend, or add a queue (Cloudflare Queues) and batching.
2. **100k requests/day** → Workers Paid ($5/mo): 10M requests/month, 30 s CPU (also removes the 10 ms constraint).
3. **Neon compute hours / cold wake (~1 s)** → paid plan with autosuspend off, or connection pooling (already using the pooled host).
4. **Neon storage 0.5 GB** → paid plan; archive old quotations.
5. **Hot rows** (`Profiles.NextQuotationNumber`, `RateLimits`) → fine until thousands of writes/sec per user.

## 4. How the architecture scales horizontally
```mermaid
flowchart LR
  subgraph Edge["Cloudflare edge (300+ cities)"]
    W1[Worker] & W2[Worker] & W3[Worker]
  end
  W1 & W2 & W3 --> POOL["Neon pooler (PgBouncer)"] --> PG[("Postgres primary")]
```
- **Stateless Workers** → Cloudflare runs as many instances as needed, near the user. No sessions in memory (sessions are rows).
- **The database is the shared resource.** Read replicas, caching and indexes are the levers.
- **Static frontend on a CDN** scales without effort.

## 5. Techniques already used
- **Indexes** on `(UserId, …)` columns used by lists; **pagination** (max 100); no N+1 (one SQL builds a quotation with children).
- **One round trip per request group** (`db.batch`) because each Neon call is an HTTP request (~10–30 ms).
- **Aggregation in SQL** for dashboard totals instead of loading all rows into JS.
- **Cache headers:** logos are `immutable` for a year (public, unguessable ids).
- **No work on the hot path that isn't needed:** PDFs only when asked.

## 6. If we needed 100× more
| Layer | Step |
|---|---|
| Compute | Workers Paid; move heavy document work to a Queue + Durable Object / Container |
| DB | Neon Scale plan; add read replica for dashboard/lists; cache dashboard per user for 30–60 s in KV |
| Email | Queue + provider webhooks, retry with backoff |
| Files | Move logos/PDF archive to R2 (CDN-backed) |
| Search | Postgres `pg_trgm` index, then a search service if needed |
| Security | WAF + Turnstile always on; per-account rate limits via Durable Objects |
| Observability | Logpush + alerting; tracing with request ids |

## 7. Caching — what we do *not* cache (on purpose)
User-specific API responses are `Cache-Control: no-store`. Caching them in a shared cache could leak one user's data to another. Only public immutable logos are cached.

## 8. Reliability
- **Availability:** static CDN + Workers (multi-region) + Neon (single region primary). A Neon outage = "can't load data" but static pages still load.
- **Backups:** Neon point-in-time restore + your own `pg_dump` (see [backup and recovery](backup%20and%20recovery.md)).
- **Rollback:** `wrangler rollback`; Render deploy rollback; migrations are additive so old code still works.

## 9. Interview angle
Be able to (1) state the bottleneck order, (2) explain stateless vs stateful, (3) say why you didn't cache per-user data, (4) say what you'd change at 10×, 100×, and (5) quote 3–4 numbers from §1.
