# Production checklist

- [ ] Neon database created; `npm run db:migrate` succeeded
- [ ] Worker secrets set (`DATABASE_URL`, `JWT_KEY` ≥ 32 bytes, Resend); KV namespace id in `wrangler.toml`
- [ ] `ALLOWED_ORIGINS` / `WEB_ORIGIN` equal the Render URL; Worker redeployed
- [ ] `render.yaml` rewrite points at the Worker; headers applied
- [ ] Sign-in persists across page reloads (cookie check, see deploy.md fallback)
- [ ] Register → quotation → PDF → Excel → email to yourself works
- [ ] `wrangler tail` shows no "exceeded CPU" during login, PDF and Excel
- [ ] Resend sender domain verified
- [ ] External monitor on `/health/live`
- [ ] Rotate any credentials that were stored in the old root `.env`
