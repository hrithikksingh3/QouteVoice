# Backup and recovery

- **Database**: Neon free keeps a short point-in-time-restore window (check the console; currently about 6 hours / 1 GB of history). Add a periodic logical export you control: `pg_dump "$DATABASE_URL" > backup.sql` (or Neon's export), store it encrypted off-site, and test a restore into a scratch Neon branch.
- **Logos (Workers KV)**: not versioned. They are re-uploadable; a lost logo only affects branding. Back up by listing keys with `wrangler kv key list --binding FILES` if needed.
- **Code & config**: Git is the source of truth; secrets are only in Cloudflare (re-create from your password manager).
- **Rollback**: `npx wrangler rollback` (Worker), Render → Deploys → Rollback (site). Migrations are forward-only and additive, so old code keeps working after a rollback.
- **Disaster recovery**: create a new Neon project, restore the dump, `npm run db:migrate`, `wrangler secret put DATABASE_URL`.
