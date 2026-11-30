# Database architecture

`User` owns `CreatorProfile`, `Client`, `Deliverable`, `ServicePackage`, and `Quotation`. A quotation owns immutable `QuotationItem` and `QuotationPackage` snapshots. `AuditEvent`, sessions, and email deliveries provide traceability.

```mermaid
erDiagram
USER ||--|| CREATOR_PROFILE : owns
USER ||--o{ CLIENT : owns
USER ||--o{ DELIVERABLE : owns
USER ||--o{ QUOTATION : owns
QUOTATION ||--o{ QUOTATION_ITEM : contains
QUOTATION ||--o{ QUOTATION_PACKAGE : contains
```

Owner-plus-ID indexes support scoped lookups. Quotations have a unique owner/number pair; sessions and idempotency keys are unique. User business rows soft-delete through `DeletedAt`. EF migrations are applied during deployment before releasing application traffic.

