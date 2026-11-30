# MASTER BUILD PROMPT — PRODUCTION-READY CREATOR QUOTATION SaaS

You are acting as a **Senior Software Architect, Senior Full-Stack Engineer, Security Engineer, DevOps Engineer, Database Architect, QA Engineer, and Technical Writer**.

Your task is to build the **entire production-ready application from scratch in one continuous execution**.

Do NOT stop after scaffolding.
Do NOT provide only examples.
Do NOT leave TODOs for core functionality.
Do NOT create fake/mock implementations where real implementations are expected.
Do NOT ask me to make routine architectural decisions.
Do NOT wait for confirmation between phases.
Do NOT stop after generating a plan.

**Inspect the repository first, then implement the complete system end-to-end.**

The final repository must be capable of being installed, configured, tested, built, deployed, and used as a real SaaS product.

If you encounter an implementation problem, investigate it, choose the safest reasonable solution, implement the fix, and continue.

---

# 1. PRODUCT

Build a SaaS platform for:

> **Creators, influencers, freelancers, agencies, and businesses to create professional quotations for brand collaborations and services.**

The product allows a user to:

1. Create an account.
2. Configure their professional/creator profile.
3. Configure social platforms.
4. Configure custom deliverables/services.
5. Configure individual pricing.
6. Create reusable packages.
7. Create a quotation for a client/brand.
8. Select platforms and dynamically available deliverables.
9. Add individual deliverables.
10. Add packages.
11. Adjust quantities and rates.
12. Apply discounts.
13. Apply taxes.
14. Add custom charges/adjustments.
15. Configure payment terms.
16. Configure quotation validity.
17. Configure terms and conditions.
18. Preview the quotation.
19. Generate a professional PDF quotation.
20. Generate a professional Excel quotation.
21. Download either file.
22. Email the quotation to the client.
23. Store quotation history.
24. Duplicate previous quotations.
25. Manage clients.
26. Manage quotation templates/settings.
27. Track quotation status.
28. Maintain audit history.

The architecture must allow future expansion into:

- Public quotation links
- Client acceptance
- Client rejection
- E-signatures
- Invoice generation
- Payment tracking
- Subscription billing
- Team/agency accounts
- Custom domains
- Analytics
- Email open tracking
- CRM
- AI-assisted quotation generation

Do not overbuild these future features into the MVP, but architect the system so they can be added cleanly.

---

# 2. PRODUCT PHILOSOPHY

This is NOT a generic CRUD dashboard.

The product must feel like a polished commercial SaaS product.

Prioritize:

- usability
- professional visual design
- security
- maintainability
- correctness
- accessibility
- responsive design
- performance
- clean architecture
- predictable business logic
- excellent generated documents

Avoid unnecessary complexity.

Use a pragmatic production architecture.

---

# 3. DEFAULT TECHNOLOGY STACK

Use the following architecture unless repository constraints require a compatible adjustment.

## Frontend

- Next.js
- TypeScript
- React
- Tailwind CSS
- shadcn/ui
- React Hook Form
- Zod
- TanStack Query where appropriate
- Lucide icons

Use modern App Router architecture.

## Backend

- ASP.NET Core
- C#
- REST API
- Entity Framework Core
- PostgreSQL

Use clean separation between:

- API
- Application/business logic
- Domain
- Infrastructure

Do not turn the application into unnecessary enterprise ceremony.

## Database

PostgreSQL.

Use:

- EF Core migrations
- proper indexes
- foreign keys
- constraints
- transactions
- timestamps
- soft deletion where appropriate
- optimistic concurrency where appropriate

## Authentication

Implement secure authentication.

Support:

- registration
- login
- logout
- refresh/session handling
- password hashing
- email verification architecture
- forgot password
- reset password
- session invalidation

Never store plaintext passwords.

Use modern secure password hashing.

## File Storage

Abstract file storage behind an interface.

The production implementation should support Cloudinary or another object-storage provider.

Do not tightly couple business logic to Cloudinary APIs.

## Email

Create an email abstraction.

Production provider must be configurable using environment variables.

Support quotation email sending with generated attachments.

---

# 4. REPOSITORY STRUCTURE

Create a clean monorepo.

Use a structure similar to:

```text
/
├── apps/
│   ├── web/
│   └── api/
│
├── packages/
│   ├── shared/
│   ├── validation/
│   └── document-generation/
│
├── Brain/
│   ├── README.md
│   ├── architecture.md
│   ├── database architecture.md
│   ├── api architecture.md
│   ├── security.md
│   ├── local setup.md
│   ├── deploy.md
│   ├── environment variables.md
│   ├── user guide.md
│   ├── admin guide.md
│   ├── quotation engine.md
│   ├── pdf generation.md
│   ├── excel generation.md
│   ├── email system.md
│   ├── testing.md
│   ├── troubleshooting.md
│   ├── production checklist.md
│   ├── backup and recovery.md
│   ├── monitoring.md
│   ├── incident response.md
│   ├── threat model.md
│   ├── privacy.md
│   ├── data retention.md
│   ├── contributing.md
│   ├── changelog.md
│   ├── interview questions.md
│   └── decisions.md
│
├── tests/
├── scripts/
├── .env.example
├── .gitignore
├── README.md
└── ...
```

Adapt the exact structure if necessary, but **Brain must exist at repository root**.

---

# 5. BRAIN DOCUMENTATION REQUIREMENT

The `Brain` folder is mandatory.

It is the project's internal engineering knowledge base.

Every major architectural decision and operational process must be documented there.

At minimum create:

### README.md

Explain:

- what the product is
- repository structure
- technology stack
- development workflow
- links to all Brain documents

### architecture.md

Document:

- system architecture
- frontend architecture
- backend architecture
- domain boundaries
- authentication flow
- quotation flow
- document generation flow
- email flow
- file storage flow
- error handling
- deployment architecture

Include Mermaid diagrams where useful.

### database architecture.md

Document:

- entities
- relationships
- important fields
- indexes
- constraints
- lifecycle
- soft deletion
- migrations
- transaction boundaries

Include an ER diagram.

### api architecture.md

Document:

- endpoint conventions
- authentication
- authorization
- request validation
- response format
- pagination
- filtering
- sorting
- errors
- rate limiting
- versioning strategy

### security.md

Document:

- authentication security
- password security
- session security
- JWT/token strategy if used
- CSRF considerations
- CORS
- XSS protection
- SQL injection protection
- SSRF protection
- file upload security
- email security
- secrets management
- rate limiting
- brute-force protection
- authorization
- IDOR prevention
- audit logs
- security headers
- dependency security
- logging/privacy
- production security checklist

### local setup.md

Provide complete setup instructions for a new developer.

Include:

- prerequisites
- Node version
- .NET version
- PostgreSQL
- environment variables
- database setup
- migrations
- seed data
- frontend startup
- backend startup
- testing
- common issues

### deploy.md

Provide complete production deployment instructions.

Cover:

- frontend
- backend
- PostgreSQL
- file storage
- email
- environment variables
- migrations
- HTTPS
- domain configuration
- CORS
- health checks
- logging
- monitoring
- backups
- rollback
- deployment verification

### user guide.md

Explain the complete user workflow in non-technical language.

### quotation engine.md

Document exactly how quotation pricing works.

### pdf generation.md

Document:

- templates
- layout
- typography
- branding
- page breaks
- headers/footers
- totals
- terms
- file naming

### excel generation.md

Document:

- workbook structure
- formulas
- formatting
- sheets
- formulas
- print settings
- protection considerations

### email system.md

Document:

- email provider
- templates
- attachment handling
- retry behavior
- failure handling
- security
- logging

### testing.md

Document:

- unit tests
- integration tests
- API tests
- frontend tests
- security tests
- document-generation tests
- E2E tests

### threat model.md

Create a practical threat model covering:

- account takeover
- brute force
- credential stuffing
- XSS
- CSRF
- SQL injection
- IDOR
- SSRF
- malicious uploads
- path traversal
- insecure direct file access
- email abuse
- API abuse
- rate-limit bypass
- privilege escalation
- data leakage
- tenant isolation problems

### interview questions.md

Create a detailed technical interview preparation document explaining the architecture and likely questions.

Include:

- why the stack was selected
- authentication
- database design
- quotation architecture
- PDF generation
- Excel generation
- security
- scalability
- caching
- transactions
- deployment
- testing
- tradeoffs

### production checklist.md

Create a checkbox-style deployment checklist.

---

# 6. AUTHENTICATION

Implement production-quality authentication.

Requirements:

- secure registration
- login
- logout
- password hashing
- password reset
- email verification architecture
- session expiration
- refresh/session rotation where applicable
- account lockout or progressive throttling
- rate limiting
- secure cookies where applicable
- no credentials in logs
- no sensitive data in client storage
- secure error messages
- authorization middleware

Users must only access their own resources.

Prevent:

```text
User A → quotation ID belonging to User B
```

through URL/API manipulation.

Every resource query must be tenant/user scoped.

---

# 7. USER PROFILE

Create a reusable creator/business profile.

Fields should support:

- name
- business name
- profile image/logo
- email
- phone
- website
- address
- GST/VAT/tax identifier
- currency
- timezone
- default quotation prefix
- quotation numbering
- default terms
- default payment terms
- brand colors
- social profiles

---

# 8. SOCIAL PLATFORM SYSTEM

Do NOT hardcode the entire product around Instagram.

Create a configurable platform system.

Initial seed platforms:

- Instagram
- YouTube
- Facebook
- LinkedIn
- X
- TikTok
- Website
- Custom

Each platform may define available deliverables.

Example:

Instagram:

- Reel
- Post
- Carousel
- Story
- Collab Reel
- Collab Post
- UGC Reel
- Custom

YouTube:

- Long-form Video
- Short
- Community Post
- Integrated Mention
- Dedicated Video
- Product Review
- Custom

Allow users/admins to create custom platforms and deliverables.

---

# 9. DELIVERABLE SYSTEM

Deliverables must be configurable.

Each deliverable should support:

- name
- description
- platform
- default rate
- currency
- active/inactive
- display order
- metadata
- optional duration
- optional revision count
- optional usage rights
- optional notes

The quotation builder should dynamically display deliverables based on selected platforms.

---

# 10. PACKAGE SYSTEM

Allow users to create reusable packages.

Package:

```text
name
description
items
discount
custom price
active
```

A package can contain multiple deliverables.

Example:

```text
Starter Campaign

2 × Instagram Reel
3 × Instagram Story
1 × Instagram Carousel

Individual Value: ₹50,000
Package Price: ₹42,000
```

Store both:

- calculated individual value
- package discount
- final package price

Never destroy the original item pricing.

---

# 11. QUOTATION BUILDER

Create a polished multi-step or single-page quotation builder.

Suggested flow:

```text
Client
↓
Campaign
↓
Platforms
↓
Deliverables
↓
Packages
↓
Pricing
↓
Terms
↓
Preview
↓
Generate
```

Allow users to navigate backward without losing data.

Autosave drafts.

Quotation fields:

- quotation number
- client
- brand
- brand logo
- campaign
- issue date
- expiry date
- currency
- items
- packages
- subtotal
- discount
- tax
- adjustments
- total
- payment terms
- notes
- terms
- custom fields

---

# 12. PRICING ENGINE

Create a centralized pricing engine.

Never duplicate pricing calculations throughout frontend components.

Conceptually:

```text
subtotal
+
custom charges
-
discount
+
tax
=
grand total
```

Use decimal-safe monetary calculations.

Never use floating-point arithmetic carelessly for financial values.

Validate:

- negative values
- absurd quantities
- invalid discounts
- invalid tax
- currency mismatch
- package calculations

Server-side calculations are authoritative.

Never trust client-side totals.

---

# 13. QUOTATION STATUS

Implement:

```text
DRAFT
GENERATED
SENT
VIEWED
ACCEPTED
REJECTED
EXPIRED
CANCELLED
```

Only implement transitions that make sense.

Keep an audit/history record.

---

# 14. PDF GENERATION

PDF is a core feature.

Generated PDF must look like a professional agency/creator quotation.

Requirements:

- A4
- professional margins
- strong typography
- brand colors
- creator logo
- brand logo
- quotation number
- date
- validity
- client information
- deliverables table
- package sections
- subtotal
- discounts
- tax
- grand total
- terms
- payment information
- footer
- page numbering

Handle:

- long tables
- multiple pages
- page breaks
- long text
- missing logos
- large logos
- malformed image URLs
- Unicode
- currency formatting

Do not allow client-provided content to break the PDF layout.

Sanitize/render untrusted data safely.

Generated filenames should be safe, e.g.:

```text
quotation-CV-Q-2026-0001.pdf
```

---

# 15. EXCEL GENERATION

Create a professional `.xlsx`.

Workbook should contain:

### Sheet 1
Quotation Summary

### Sheet 2
Deliverables

### Sheet 3
Packages

### Sheet 4
Terms & Conditions

Formatting requirements:

- professional headers
- logo where supported
- column widths
- number formats
- currency formats
- borders
- totals
- formulas
- freeze panes
- print area
- landscape/portrait appropriately
- page setup

Do not create a raw data dump.

Where appropriate, use formulas rather than hardcoded derived totals.

Server-generated values must remain authoritative.

---

# 16. EMAIL QUOTATION

Implement:

```text
POST /quotations/{id}/send
```

or equivalent.

Request:

```text
recipient email
subject
message
attachments
```

Generate the quotation first.

Attach PDF.

Optionally attach Excel.

Email must be sent through an abstraction:

```text
IEmailService
```

Implement retry-safe behavior.

Do not accidentally send duplicate emails if the request is retried.

Record:

- recipient
- quotation
- sent timestamp
- provider status
- failure reason
- message ID where available

Never log email credentials or sensitive secrets.

---

# 17. FILE UPLOAD SECURITY

For logos/images:

- validate MIME type
- validate file extension
- validate actual file signature where possible
- enforce size limits
- resize/normalize images
- reject executable files
- prevent path traversal
- use generated filenames
- never trust user-provided filenames
- store externally
- never execute uploaded files
- prevent SVG/script injection
- safely handle malformed images

---

# 18. FRONTEND UX

The frontend must look like a serious SaaS product.

Avoid generic AI-generated dashboard aesthetics.

Design goals:

- clean
- premium
- minimal
- professional
- responsive
- fast
- accessible

Use a consistent design system.

Provide:

- loading states
- skeletons
- empty states
- error states
- success states
- confirmation dialogs
- toast notifications
- form validation
- disabled states
- optimistic updates only where safe

Mobile must remain usable.

---

# 19. DASHBOARD

Dashboard should include:

- total quotations
- draft quotations
- sent quotations
- accepted quotations
- total quoted value
- recent quotations
- quick create button
- recent clients
- reusable packages

Add useful filtering/search.

---

# 20. CLIENT MANAGEMENT

Create reusable clients.

Client:

- name
- company/brand
- email
- phone
- logo
- address
- tax information
- notes
- quotation history

Allow selecting an existing client while creating a quotation.

---

# 21. SETTINGS

Settings sections:

```text
Profile
Business
Social Platforms
Deliverables
Packages
Quotation
Branding
Terms
Payment
Email
Security
```

Allow default configuration.

---

# 22. API SECURITY

Implement:

- request validation
- centralized exception handling
- consistent API errors
- rate limiting
- CORS restrictions
- security headers
- authorization
- resource ownership validation
- pagination
- maximum page size
- input length limits
- request size limits
- safe logging

Never return internal stack traces in production.

---

# 23. DATABASE SECURITY

Implement:

- constraints
- indexes
- FK relationships
- unique constraints where appropriate
- transaction boundaries
- migrations

Prevent tenant leakage.

Every query involving user-owned resources must scope by authenticated user/tenant.

---

# 24. AUDIT LOGGING

Create audit events for security/business-sensitive actions.

Examples:

```text
USER_REGISTERED
LOGIN_SUCCESS
LOGIN_FAILED
PASSWORD_CHANGED
PASSWORD_RESET
PROFILE_UPDATED
QUOTATION_CREATED
QUOTATION_UPDATED
QUOTATION_GENERATED
QUOTATION_SENT
QUOTATION_DELETED
PACKAGE_CREATED
DELIVERABLE_CREATED
```

Do not store sensitive secrets in audit logs.

---

# 25. OBSERVABILITY

Implement structured logging.

Support:

- correlation/request IDs
- error logging
- security event logging
- health endpoints
- readiness checks
- liveness checks

Production logs must not contain:

- passwords
- tokens
- API keys
- private credentials
- unnecessary personal data

---

# 26. ERROR HANDLING

Create a consistent API error contract.

Example:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields.",
    "details": {}
  },
  "requestId": "..."
}
```

Do not expose internal exceptions.

Frontend must translate errors into useful UX.

---

# 27. VALIDATION

Validate on:

1. Frontend
2. API boundary
3. Domain/business layer where required

Never rely exclusively on frontend validation.

Use schemas/DTOs.

Reject unexpected/invalid input where appropriate.

---

# 28. TESTING

Do not finish without tests.

Implement:

## Backend

- unit tests
- service tests
- pricing tests
- authorization tests
- API integration tests
- database tests where practical

## Frontend

- component tests for critical components
- form validation tests
- quotation builder tests

## E2E

At least test:

```text
Register
→ Login
→ Configure profile
→ Create deliverable
→ Create package
→ Create client
→ Create quotation
→ Add items
→ Calculate total
→ Generate PDF
→ Generate Excel
→ Send email using test provider/mock
```

## Security tests

Test:

- unauthorized API access
- cross-user resource access
- malformed IDs
- invalid ownership
- oversized upload
- invalid upload
- rate limiting
- invalid authentication
- expired session/token
- malicious input

---

# 29. SEED DATA

Create safe development seed data.

Example:

```text
Instagram
YouTube
Facebook
LinkedIn
X
TikTok
```

with useful default deliverables.

Clearly separate development/demo data from production data.

Never seed fake production credentials.

---

# 30. ENVIRONMENT CONFIGURATION

Create:

```text
.env.example
```

Document every environment variable in:

```text
Brain/environment variables.md
```

Never commit:

- API keys
- database passwords
- JWT secrets
- email credentials
- Cloudinary credentials
- production URLs containing secrets

Fail safely when required production configuration is missing.

---

# 31. DEPLOYMENT

Prepare the project for real deployment.

Deployment must include:

- production build
- database migration process
- environment configuration
- HTTPS
- CORS
- health checks
- logging
- storage configuration
- email configuration
- frontend/backend URLs
- secure cookies
- production headers
- rollback guidance

The deployment documentation must be detailed enough for another developer to deploy without asking the original developer.

---

# 32. CI/CD

Create a production-quality CI workflow.

At minimum:

```text
install
lint
typecheck
test
build
```

Backend:

```text
restore
build
test
```

Fail CI if critical checks fail.

Do not allow secrets in workflow source.

---

# 33. DOCKER

Where useful, create production-ready Dockerfiles.

Use:

- multi-stage builds
- non-root runtime users
- minimal runtime images
- health checks where appropriate
- no secrets baked into images

Create Docker Compose for local development if beneficial.

---

# 34. ACCESSIBILITY

Implement:

- semantic HTML
- keyboard navigation
- visible focus
- labels
- ARIA only where necessary
- sufficient contrast
- screen-reader-friendly forms
- accessible modals
- accessible tables

---

# 35. PERFORMANCE

Avoid premature optimization but implement obvious best practices:

- server-side pagination
- indexed database queries
- efficient EF Core queries
- no N+1 queries
- image optimization
- lazy loading where appropriate
- caching where justified
- efficient PDF/Excel generation
- streaming large files where appropriate

Do not cache user-specific data incorrectly.

---

# 36. SECURITY REVIEW BEFORE COMPLETION

Before declaring the project finished, perform a security pass over the entire repository.

Search for:

```text
TODO
FIXME
password
secret
token
apikey
api_key
connectionstring
jwt
console.log
debug
localhost
http://
```

Inspect results manually.

Verify no secrets are committed.

Check:

- authentication
- authorization
- IDOR
- injection
- XSS
- CSRF
- SSRF
- file upload
- path traversal
- rate limiting
- sensitive logging
- CORS
- headers
- session management
- password reset
- email verification
- database ownership checks

Fix issues you discover.

---

# 37. CODE QUALITY

Use:

- clear naming
- small focused services
- DTOs
- interfaces at real abstraction boundaries
- dependency injection
- cancellation tokens where useful
- async APIs
- proper disposal
- consistent error handling
- meaningful comments only where necessary

Do not create useless abstractions.

Do not duplicate business logic.

Keep business rules server-authoritative.

---

# 38. DOCUMENT GENERATION ARCHITECTURE

Do not generate PDF/Excel directly inside controllers.

Use something conceptually like:

```text
QuotationService
      ↓
QuotationCalculationService
      ↓
QuotationDocumentModel
      ↓
IPdfQuotationGenerator
IExcelQuotationGenerator
```

This makes document generation testable and replaceable.

---

# 39. MONETARY CORRECTNESS

Treat money carefully.

Use:

```text
decimal
```

or the equivalent precise monetary representation.

Never use JavaScript floating point for authoritative financial calculations.

Define rounding behavior.

Document it.

Ensure PDF, Excel, API and UI use the same calculation engine.

---

# 40. USER EXPERIENCE DETAILS

Quotation creation should feel extremely fast.

Example:

```text
Create Quotation

Client
[ Select / Create Client ]

Campaign
[ Summer Campaign ]

Platforms
☑ Instagram
☑ YouTube

Deliverables
Instagram Reel     2 × ₹15,000
Instagram Story    3 × ₹4,000
YouTube Short      1 × ₹8,000

Packages
[ Add Package ]

--------------------------------
Subtotal             ₹50,000
Discount              -₹5,000
Tax                   ₹8,100
--------------------------------
TOTAL                ₹53,100

[ Preview ]
[ Generate Quotation ]
```

Generation screen:

```text
Generate Quotation

[ Download PDF ]
[ Download Excel ]

Send to Client
[ email@example.com ]

[ Create & Send ]
```

---

# 41. QUOTATION DESIGN

Generated documents are a major selling point.

Create at least one excellent default template.

The template must support:

- creator branding
- client branding
- platform icons
- clean hierarchy
- professional colors
- whitespace
- readable tables
- clear totals
- professional terms
- page numbers

Avoid ugly spreadsheet-style PDFs.

---

# 42. DOCUMENT SAFETY

Treat all user-generated quotation content as untrusted.

Prevent:

- HTML injection
- script injection
- malformed document content
- formula injection in Excel

For Excel specifically, protect against formula injection from values beginning with:

```text
=
+
-
@
```

when they are user-controlled text fields.

---

# 43. DATA LIFECYCLE

Document and implement:

- creation
- update
- deletion
- soft deletion where appropriate
- retention
- export considerations
- backup considerations

Do not permanently delete important business records accidentally.

---

# 44. BACKUP / RECOVERY

Document:

- database backups
- retention
- restoration
- disaster recovery
- file-storage recovery
- migration rollback limitations

---

# 45. PRIVACY

Create:

```text
Brain/privacy.md
Brain/data retention.md
```

Document:

- what user data is stored
- why it is stored
- document storage
- client data
- email data
- logs
- deletion considerations

Do not collect unnecessary personal information.

---

# 46. README

The root README must be useful.

Include:

```text
Product overview
Features
Architecture
Tech stack
Repository structure
Local setup
Environment variables
Database setup
Running the application
Testing
Deployment
Security
Documentation
```

Link to Brain documents.

---

# 47. IMPLEMENTATION PROCESS

Follow this process internally:

### Step 1
Inspect repository.

### Step 2
Determine whether anything existing should be preserved.

### Step 3
Create architecture.

### Step 4
Create repository structure.

### Step 5
Implement database/domain.

### Step 6
Implement authentication.

### Step 7
Implement API.

### Step 8
Implement frontend.

### Step 9
Implement quotation engine.

### Step 10
Implement PDF generation.

### Step 11
Implement Excel generation.

### Step 12
Implement email.

### Step 13
Implement dashboard/settings.

### Step 14
Implement testing.

### Step 15
Implement deployment.

### Step 16
Write Brain documentation.

### Step 17
Run security review.

### Step 18
Run tests/build/lint/typecheck.

### Step 19
Fix discovered issues.

### Step 20
Run final production-readiness review.

---

# 48. IMPORTANT EXECUTION RULE

Do not stop merely because the first implementation is complete.

After implementing the system:

1. Run the tests.
2. Run linting.
3. Run type checking.
4. Run production builds.
5. Inspect errors.
6. Fix errors.
7. Re-run.
8. Review security.
9. Review database.
10. Review API authorization.
11. Review document generation.
12. Review responsive UI.
13. Fix discovered problems.
14. Repeat until the project reaches a stable production-ready state.

If a command fails because of an environment limitation, diagnose whether it is a code issue or environment issue and document the exact remaining requirement.

---

# 49. NO FAKE COMPLETION

Never claim something is implemented if it is not.

Do not write:

```text
TODO: implement later
```

for core features.

Do not create fake buttons that do nothing.

Do not create fake API endpoints.

Do not create fake generated files.

Do not use placeholder security mechanisms.

Do not use hardcoded production credentials.

Do not silently swallow exceptions.

If an external provider requires credentials, implement the integration and make configuration environment-driven.

---

# 50. FINAL ACCEPTANCE CRITERIA

The project is complete only when all of these are true:

- [ ] Repository builds
- [ ] Frontend builds
- [ ] Backend builds
- [ ] Database migrations work
- [ ] Authentication works
- [ ] Authorization works
- [ ] User isolation works
- [ ] Client management works
- [ ] Platform management works
- [ ] Deliverables work
- [ ] Packages work
- [ ] Quotation creation works
- [ ] Pricing calculations work
- [ ] Discounts work
- [ ] Taxes work
- [ ] Custom charges work
- [ ] Quotation status works
- [ ] PDF generation works
- [ ] Excel generation works
- [ ] Email sending architecture works
- [ ] Email attachments work
- [ ] Audit logging works
- [ ] Validation works
- [ ] Error handling works
- [ ] Rate limiting exists
- [ ] File upload security exists
- [ ] Security headers exist
- [ ] CORS is configured
- [ ] Sensitive logging is prevented
- [ ] Tests exist
- [ ] Tests pass
- [ ] Lint passes
- [ ] Typecheck passes
- [ ] Production builds pass
- [ ] Docker configuration works if included
- [ ] CI configuration exists
- [ ] Environment documentation exists
- [ ] Deployment documentation exists
- [ ] Brain folder is complete
- [ ] README is complete
- [ ] No secrets are committed
- [ ] No core TODOs remain
- [ ] No obvious security vulnerabilities remain
- [ ] Application is deployable

---

# 51. FINAL OUTPUT

At the very end, after all implementation and verification work, provide a concise final report containing:

```text
PROJECT STATUS
Architecture
Implemented features
Database
Authentication
Security
PDF
Excel
Email
Testing
Deployment
Documentation
Known external configuration requirements
```

Also provide the exact commands required to:

```text
install
run locally
migrate database
test
build
deploy
```

But only after actually implementing and validating the project.

---

# FINAL DIRECTIVE

**START NOW.**

Inspect the repository first.

Then build the complete application from scratch.

Do not stop at planning.

Do not ask me routine questions.

Make sensible engineering decisions yourself.

Implement the entire system.

Test it.

Fix it.

Security-review it.

Document it.

Prepare it for production deployment.

The final repository should represent a serious production-quality SaaS application, not a prototype or tutorial.

**Continue until the complete implementation and verification cycle is finished.**