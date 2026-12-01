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
