# RPG SaaS Backend

Multi-tenant REST API for technical assistance and equipment repair operations. Built by **@rpg Sistemas**, it centralizes service orders, inventory, CRM, and commercial quoting in a single backend so workshops and field teams can track equipment lifecycle, control parts stock, and convert approved quotes into executable work—with strict data isolation per tenant.

---

## Key Features

### Platform / Super Admin
- **Tenant lifecycle management** — create and configure companies, toggle access, and inspect tenant users from a master console.
- **Subscription & billing control** — register payment records, due dates, and paid status per tenant to support commercial operations.
- **Seat limits** — configure `maxConcurrentUsers` per tenant for plan-based capacity control.
- **Tenant suspension** — inactive tenants are blocked at authentication time (except Super Admin), protecting unpaid or offboarded accounts.

### Tenant Admin
- **Company profile** — manage trade name, contact data, registrations, and logo for branded documents and reports.
- **User administration** — create technicians and admins, upload avatars, toggle status, and assign roles (`ADMIN`, `TECHNICIAN`).
- **Suppliers & parts catalog** — maintain procurement sources, SKUs, cost/sale prices, minimum stock, and low-stock dashboards.
- **Checklist templates** — define reusable inspection questionnaires by equipment model for standardized preventive/corrective work.
- **Stock movements** — record inbound/outbound inventory with reasons and optional links to service orders for full traceability.

### Operations (Admin & Technician)
- **Customers & equipment** — register clients/leads, equipment models (name + brand), and serial-tracked assets with status workflow (`INSTALADO`, `RECEBIDO`, `EM_ANALISE`, `REPARO`, `FINALIZADO`, `OS_CANCELADA`).
- **Service orders (OS)** — open installation, preventive, or corrective orders; update problem/solution notes; cancel or reopen with event history.
- **Checklists on OS** — apply template answers during execution for quality consistency.
- **Parts & costs on OS** — attach replaced parts/services, labor, travel, and accommodation costs for financial visibility.
- **Media & signature** — upload before/during/after images and capture client signatures for auditability.
- **Document generation** — produce PDF reports (with QR access), Niimbot-oriented labels, and email delivery of finished OS documentation.
- **Operational dashboard** — open/completed OS counts, monthly throughput, six-month charts, and technician performance metrics.

### CRM & Quotes
- **Sales pipeline (Kanban)** — default stages (Initial Contact → Negotiation → Approved), deal creation, stage moves, and lost-deal tracking with reason.
- **Quotes** — draft/send/approve/reject quotes with sequential numbering per tenant, line items (products/services), and PDF export.
- **Stock reservation** — reserve parts while quotes are active and release them on rejection/deletion to prevent overselling.
- **Quote → Service Order** — convert approved quotes into OS, linking commercial wins to operational execution.

### Security & Cross-cutting
- **JWT authentication** with tenant and role claims; rate-limited login.
- **Role-based route guards** (`SUPER_ADMIN`, `ADMIN`, `TECHNICIAN`).
- **Password recovery** via email (SMTP/Nodemailer).
- **Helmet, CORS, and Zod validation** across the API surface.

---

## Architecture & Tech Stack

Layered **Node.js REST API** (Express 5) with multi-tenant isolation via `tenantId` on domain models. Persistence uses **PostgreSQL** through **Prisma ORM 7** (driver adapter `@prisma/adapter-pg`). Controllers validate input with **Zod**, business rules live in services, and providers handle PDF (Puppeteer + Handlebars), email (Nodemailer), and local file storage (Multer/Sharp). The API is designed to serve a separate SPA frontend (CORS defaults include a Vite local origin).

| Category | Technologies |
| --- | --- |
| Runtime & language | Node.js 20+, TypeScript |
| HTTP API | Express 5, Helmet, CORS, express-rate-limit |
| Data | PostgreSQL 15, Prisma 7, `pg` adapter |
| Auth | JWT (`jsonwebtoken`), bcrypt |
| Validation | Zod |
| Documents | Handlebars templates, Puppeteer/Chromium, QR Code |
| Media | Multer, Sharp |
| Email | Nodemailer (SMTP — e.g. Mailtrap for local, Resend for production) |
| Containers | Docker, Docker Compose |
| Dev tooling | tsx, TypeScript compiler |

---

## Project Structure

```text
rpg-saas-backend/
├── prisma/
│   ├── migrations/          # SQL migration history
│   ├── schema.prisma        # Data model & enums
│   └── seed.ts              # Demo tenant/admin seed
├── src/
│   ├── controllers/         # HTTP handlers
│   ├── services/            # Domain / business logic
│   ├── routes/              # Express routers (mounted under /api)
│   ├── middlewares/         # Auth, admin, super-admin, errors
│   ├── validators/          # Zod schemas
│   ├── providers/           # PDF, mail, storage
│   ├── templates/           # Handlebars (OS report, email, label)
│   ├── libs/                # Prisma client, JWT, Multer
│   ├── utils/               # Helpers (hash, roles, money, PDF header)
│   ├── errors/              # AppError
│   ├── assets/              # Static assets used in documents
│   └── server.ts            # App bootstrap
├── uploads/                 # Runtime files (avatars, logos, OS images/PDFs)
├── docker-compose.yml       # Postgres + API services
├── Dockerfile               # Node 20 Alpine + Chromium for PDF
├── prisma7.config.ts        # Prisma 7 datasource / seed config
├── package.json
└── .env.example
```

---

## Prerequisites & Environment Variables

### Prerequisites
- **Node.js** 20+ (matches the Docker base image)
- **npm** (lockfile present)
- **Docker** & **Docker Compose** (recommended for PostgreSQL)
- Chromium/Puppeteer dependencies if generating PDFs outside Docker (the Dockerfile installs Chromium and sets `PUPPETEER_EXECUTABLE_PATH`)

### Environment variables

Copy `.env.example` to `.env` and fill in local values. Do not commit real secrets.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port the API listens on (example: `3333`) |
| `BASE_URL` | Public base URL used to build absolute paths for uploaded files |
| `NODE_ENVIRONMENT` | Runtime environment label (e.g. `development` / `production`) |
| `DATABASE_URL` | PostgreSQL connection string for Prisma (`postgresql://...`) |
| `JWT_SECRET_KEY` | Secret used to sign and verify JWT tokens |
| `FRONTEND_URL` | Allowed SPA origin for CORS and password-reset links |
| `BACKEND_URL` | Public API URL used in generated documents (e.g. QR / PDF links) |
| `MAIL_HOST` | SMTP host |
| `MAIL_PORT` | SMTP port |
| `MAIL_USER` | SMTP username |
| `MAIL_PASS` | SMTP password / API key |
| `MAIL_FROM_EMAIL` | Sender email address |
| `MAIL_FROM_NAME` | Sender display name |
| `PUPPETEER_EXECUTABLE_PATH` | Optional path to Chromium/Chrome for PDF generation (set automatically in Docker) |

> **Note:** `.env.example` documents alternate SMTP profiles (sandbox vs production-style SMTP). Use one active set of `MAIL_*` values in your local `.env`. When the API runs on the host (not inside Compose), point `DATABASE_URL` at `localhost` instead of the Compose service hostname `db`.

---

## Local Setup

### 1. Clone and install dependencies

```bash
git clone <repository-url> rpg-saas-backend
cd rpg-saas-backend
cp .env.example .env
npm install
```

Update `.env` with a valid `DATABASE_URL`, `JWT_SECRET_KEY`, and mail settings as needed.

### 2. Start PostgreSQL

Using Docker Compose (database only):

```bash
docker compose up -d db
```

Or run the full stack (API container + database):

```bash
docker compose up -d
```

Compose defines Postgres 15 with a persistent volume and exposes the API on port `3333` when the `api` service is started.

### 3. Apply migrations and seed

With the database reachable and `DATABASE_URL` configured:

```bash
npx prisma migrate deploy
npx prisma generate
npx prisma db seed
```

For iterative local schema work you may use `npx prisma migrate dev` instead of `migrate deploy`. The seed creates a demo tenant and admin user for onboarding (see console output after seeding).

### 4. Run the API in development

On the host:

```bash
npm run dev
```

The server mounts routes under `/api` (health check: `GET /api/ping`). Default local port follows `PORT` (example: `3333`).

### 5. Production-style build (optional)

```bash
npm run build
npm start
```

`build` compiles TypeScript to `dist/`; `start` runs `node dist/server.js`.

---

## API surface (overview)

All application routes are prefixed with `/api`.

| Area | Base path | Notes |
| --- | --- | --- |
| Health | `GET /api/ping` | Public |
| Auth | `/api/login` | Login, forgot/reset password (rate-limited) |
| Public OS PDF | `/api/serviceorder/:id/export/pdf`, `/api/serviceorder/:id/qr-pdf` | Public PDF/QR access |
| Master | `/api/master` | Super Admin tenants & payments |
| Tenant | `/api/tenant` | Current company profile |
| Users | `/api/user` | Tenant users |
| Dashboard | `/api/dashboard` | Operational metrics |
| Customers | `/api/customer` | Clients / leads |
| CRM | `/api/crm` | Pipeline & deals |
| Quotes | `/api/quotes` (+ related deal routes) | Quotes & conversion to OS |
| Equipment | `/api/equipment`, `/api/equipmentmodel` | Assets & models |
| Service orders | `/api/serviceorder` | Full OS workflow |
| Checklists | `/api/checklist-templates` | Admin templates |
| Inventory | `/api/parts`, `/api/suppliers`, `/api/stock-movements` | Parts & stock |

Protected routes require `Authorization: Bearer <token>` after the auth middleware.

---

## License

MIT — © @rpg Sistemas
