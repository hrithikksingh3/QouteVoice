# Privacy — what data we hold and why

**Principle:** collect only what is needed to produce quotations; protect it; let people take it or delete it.

## 1. What is stored
| Data | Why | Where |
|---|---|---|
| Email, display name | identify the account, sign-in, recovery emails | `Users` |
| Password | **not stored.** Only a salted hash of a browser-derived key | `Users.PasswordHash` |
| Business profile (name, address, tax id, logo, payment details) | printed on the user's quotations | `Profiles`, KV (logo) |
| Clients (name, company, email, phone, address, tax info, notes) | the people the user quotes | `Clients` |
| Services, packages, platforms | build quotations | `Deliverables`, `Packages`, … |
| Quotations (lines, prices, terms) | the product itself | `Quotations*` |
| Email delivery records (recipient, status, provider id) | prove what was sent, prevent duplicates | `EmailDeliveries` |
| Audit events (type, entity id, time) | security & history | `AuditEvents` |
| Session records (hash of refresh token, expiry) | stay signed in | `RefreshSessions` |
| Rate-limit counters (hashed email / IP key) | abuse prevention, auto-expire | `RateLimits` |

## 2. What is *not* collected
No advertising trackers, no analytics cookies, no third-party scripts (except the optional Turnstile challenge when you enable it). **IP addresses are not stored in the database** (only used transiently for rate-limit counters). Logs contain no personal data.

## 3. Third parties
| Service | Receives | Why |
|---|---|---|
| Cloudflare (Workers, KV, optional Turnstile) | requests, logos | runs the API |
| Neon | all stored data | the database |
| Render | page requests | serves the website |
| Resend | recipient email, subject, message, attachments | delivers emails the user chooses to send |
| Have I Been Pwned | the first 5 characters of a SHA-1 hash of a password | breach check (cannot identify the password) |

## 4. Users' rights (built into the product)
- **Access / portability:** Settings → Account & security → *Download my data* (JSON of everything).
- **Correction:** every field is editable.
- **Deletion:** *Delete account* removes all rows and logos; only an anonymous "an account was deleted" record remains.
- **Sign-out control:** sign out everywhere; activity list.

## 5. Client data note
Clients' details belong to the *user's* business. The user is responsible for having a lawful reason to hold them; QuoteVoice stores them only to produce that user's documents and never uses them for anything else.

## 6. Security of stored data
TLS in transit; encrypted at rest by Neon/Cloudflare; tenant isolation in every query; secrets outside the code. See [security](security.md).

## 7. Retention
See [data retention](data%20retention.md).
