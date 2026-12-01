# Data retention & lifecycle

| Data | Kept for | Removed by |
|---|---|---|
| Active account data | while the account exists | account deletion |
| "Archived" clients/services/packages/quotations (soft-deleted) | until the account is deleted | account deletion (hard delete). *Optional future:* purge soft-deleted rows older than N days |
| Refresh sessions | until expiry (14 days) or revocation; expired rows deleted 7 days later | daily cron |
| Rate-limit counters | minutes | cron + opportunistic cleanup |
| Audit events | while the account exists | account deletion (then one anonymous tombstone remains) |
| Email delivery records | while the quotation exists | account deletion |
| Logos in KV | until replaced or account deletion | `deleteByOwner` |
| Backups | per Neon's retention window | automatic expiry |

## Why soft delete first?
Business records (quotations) shouldn't vanish by accident. "Archive" hides them; they stay for history and for restoring. Only the account owner's explicit **Delete account** (password + typing `DELETE`) permanently erases everything.

## Backups and deletion
A deleted account may persist in Neon's point-in-time history until that window passes. State this honestly if asked.

## Suggested future policy (not implemented)
Auto-delete accounts inactive for 24 months after a warning email; purge soft-deleted rows after 90 days.

## Update 2026-12-01 — deletes are now permanent
"Archive" no longer exists for clients, services, packages, platforms, profiles or quotations: **Delete removes the rows (and the logo file in KV) immediately** so the 512 MB free database stays small. Safety nets: a confirmation dialog; a client with quotations needs an extra confirmation (`cascade`), a service used in packages needs one too (`force`). Quotations already created keep their own copy of line items, so deleting a service or package never changes them.
- Older soft-deleted rows can be removed in **Settings → Account & security → Storage → Remove them** (`POST /account/purge-archived`).
- Admins can delete a whole user (`accountOps.deleteUserData`, the same code as *Delete account*).
- The daily cron expires old quotations and deletes unverified accounts and expired invites.
- Backups: deleted data may live in Neon's history window until it expires.
