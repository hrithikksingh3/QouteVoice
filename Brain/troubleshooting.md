# Troubleshooting

If API startup fails, verify a non-empty connection string and JWT key. If a migration cannot connect, check PostgreSQL host, port, firewall, database, and TLS. A 401 means the access token is absent/expired; refresh or sign in again. A 404 for an existing resource normally means it belongs to another account. Failed email deliveries should be checked by delivery ID and provider logs.

