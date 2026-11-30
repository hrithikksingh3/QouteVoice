# API architecture

Routes are versioned at `/api/v1`. JSON uses normal HTTP status codes; unexpected errors return `{ success:false, error:{code,message}, requestId }`. Authenticated endpoints require a bearer token and every lookup is owner scoped. Lists are bounded to 100 records per page. Fixed-window rate limiting protects all API endpoints; a production deployment should apply gateway/WAF limits too.

Core routes: `POST /auth/register`, `/login`, `/refresh`, `/logout`; CRUD `/clients` and `/deliverables`; `/quotations`, `/quotations/{id}/generate/pdf`, `/generate/xlsx`, `/send`, and `/duplicate`.

