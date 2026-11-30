# Threat model

Primary threats: credential stuffing (rate limits and lockout), account takeover (BCrypt and rotating sessions), IDOR (all owner-scoped queries), injection (DTO validation and EF parameters), document/formula injection (text-only PDF and escaped spreadsheet text), and email abuse (auth, quota at gateway, idempotency). TLS, CSP/HSTS, managed secrets, WAF limits, audit review, encrypted backups, and monitored access anomalies are deployment controls.

