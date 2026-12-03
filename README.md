# PrismFlow — Enterprise Ticket Management System

Intake → smart assignment → development → code review → QA → resolution, with four role-based workspaces, a tamper-evident audit trail, real-time notifications, SLA tracking and reports.

React · TypeScript · Vite · Tailwind · Express · MongoDB (Mongoose, transactions) · JWT · Socket.IO

```
prismflow/
├── backend/            Express + TypeScript API
│   └── src/ config · models · services · controllers · routes · middleware · validators · sockets · scripts(seed) · tests
├── frontend/           React + Vite + Tailwind app
│   └── src/ components · layouts · pages · features · context · hooks · services · routes · types · tests
├── documentation/      API.md (all 64 endpoints) · ARCHITECTURE.md
├── scripts/            verify-contract.sh
├── docker-compose.yml  Mongo (replica set) + API + web
└── .env.example
```

## What you get

| Area | Highlights |
|---|---|
| **Roles** | Admin, Staff/Developer, Tester/QA, User — separate login portals (`/login/admin`, `/staff`, `/qa`, `/user`), separate dashboards. Roles are enforced by the API on every request. |
| **Dispatch matrix** | Ranked candidates with real skill-match %, workload, capacity, availability, BEST MATCH, bulk assign, reassign with confirmation, tester assignment, deadlines and instructions, capacity override that is audited. |
| **Lifecycle** | NEW → OPEN → ASSIGNED → IN_PROGRESS → CODE_REVIEW → QA_PENDING → TESTING → RESOLVED → CLOSED, plus ON_HOLD, REJECTED, REOPENED, CANCELLED. Every transition is validated on the server. |
| **History** | Append-only, hash-chained timeline with icons, filters, search, date range, expandable details and an integrity check. |
| **Communication** | Public comments, internal notes (never sent to requesters), replies, attachments, unread markers, information requests. |
| **Notifications** | Socket.IO push + persistent list + unread counter + dropdown. |
| **Reports** | Volume, resolution and first-response times, developer and tester performance, assignment performance, QA rejection rate, overdue and reopened tickets; export to Excel, PDF, CSV. |
| **UI** | Collapsible sidebar (drawer on mobile), light/dark theme (Sun/Moon, persisted), responsive tables → cards, toasts, confirm dialogs, loading/empty/error states. |

## Run it locally

**Prerequisites:** Node 20+ (tested on 22), MongoDB 6+ **running as a replica set** (transactions need it; a single node is fine).

```bash
# 1. MongoDB as a single-node replica set (Docker one-liner)
docker run -d --name prismflow-mongo -p 27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec prismflow-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
#    (no Docker? start any mongod with `--replSet rs0` and run the same rs.initiate once)

# 2. API
cd backend
cp .env.example .env          # defaults work for local development
npm install
npm run seed                  # demo users + 15 tickets (prints the logins)
npm run dev                   # http://localhost:4000

# 3. Web (new terminal)
cd frontend
npm install
npm run dev                   # http://localhost:5173  (proxies /api and /socket.io to :4000)
```

Standalone `mongod` (no replica set)? Set `USE_TRANSACTIONS=false` — everything works, but ticket changes and their audit records are no longer atomic.

### Demo logins (local development only)

Password for all: `PrismFlow#2026` (`SEED_PASSWORD` in `.env` — keep it quoted, since `#` starts a comment in dotenv files). The sign-in page shows a "fill demo credentials" shortcut in dev builds only.

| Role | Portal | Email |
|---|---|---|
| Admin | `/login/admin` | admin@prismflow.test |
| Developer | `/login/staff` | sarah.jenkins@ · devon.vance@ · elena.rostova@ · marcus.chen@ prismflow.test |
| Tester | `/login/qa` | nadia.okafor@ · tomas.berg@ prismflow.test |
| User | `/login/user` | alex.rivera@ · jordan.lee@ · sam.patel@ prismflow.test |

The seed runs through the real services, so every history chain is genuine, then spreads timestamps over two weeks so reports and timelines look lived-in. It numbers tickets from `PRISM-0039` and reuses the four tickets visible in your screenshots. **It wipes the database** and refuses to run when `NODE_ENV=production`.

## Tests

```bash
cd backend  && npm test                 # 98 tests: workflow, scoring, RBAC, auth, uploads, audit, transactions, Socket.IO
cd frontend && npm test                 # 43 component tests (jsdom)
./scripts/verify-contract.sh            # 14 tests: the frontend's real service layer against a live seeded API
```

The backend tests need a replica-set MongoDB (`TEST_MONGODB_URI` to override; default database `prismflow_test`, which is wiped).

## Production deployment

**Docker (recommended)**

```bash
cp .env.example .env     # set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
docker compose up --build -d
# open http://localhost:8080
```

Put TLS in front (load balancer or nginx), then set `COOKIE_SECURE=true`, `CLIENT_URL=https://your.host`, and uncomment HSTS in `frontend/nginx.conf`. Do **not** run the seed against production.

**Without Docker:** `npm run build` in both folders; run `node dist/server.js` (set `NODE_ENV=production`, a replica-set `MONGODB_URI`, both JWT secrets, `CLIENT_URL`, `COOKIE_SECURE=true`); serve `frontend/dist` from nginx using `frontend/nginx.conf` as the template (SPA fallback, `/api` and `/socket.io` proxy, CSP).

**Operational checklist:** MongoDB replica set with backups · persistent volume for `UPLOAD_DIR` · the API refuses to boot in production with default secrets · create real admin accounts via a one-off script or the seed’s users then change passwords · mail transport for password reset (see below).

## Configuration

`backend/.env.example` documents every variable. The important ones: `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`/`CORS_ORIGINS`, `COOKIE_SECURE`, `UPLOAD_DIR`, `MAX_UPLOAD_MB`, the rate-limit values, `USE_TRANSACTIONS`.

## Decisions, assumptions and known limits (please read)

* **Your original source code was never provided**, so this is built from the screenshots and your specification rather than migrated. Kept: PrismFlow branding, `PRISM-####` ids, the four-column lifecycle board, the "Skill & Capacity Dispatch Matrix", the staff names, categories and the sample tickets. There was no existing data to migrate.
* **Two specs, one lifecycle.** The second prompt’s statuses are used. The first prompt’s `UNDER_REVIEW` is `NEW → OPEN` (admin review), `ACCEPTED` is the state of the *assignment* (accept before start), `QA_IN_PROGRESS` is `TESTING`, and `DEVELOPMENT_COMPLETED`, `QA_PASSED` and `QA_FAILED` are recorded as audit events (a failed test returns the ticket to `IN_PROGRESS` with the tester’s feedback).
* **Four developers are seeded, not three**, because your screenshot shows four (Sarah, Devon, Elena, Marcus).
* **Code review** is done by the assignee or an admin (the assignee "approves" before QA). Change `CODE_REVIEW` rules in `workflow.ts` if you want a separate reviewer.
* **No mail server is bundled.** Password-reset links are logged and returned as `devResetToken` **in development only**; wire SMTP into `authController.forgotPassword` for production.
* **Not verified in a real browser.** This environment had no browser, so layout, responsive behaviour and dark-mode appearance have not been looked at by eye. What *was* verified: type-checks, production builds, 43 jsdom component tests (theme persistence, guards, forms, assignment/override/reassign flows, internal-note isolation, timeline filters), and 14 contract tests that run every frontend API call against the live backend. Please do a visual pass on desktop, tablet and phone before release.
* **Docker files were not executed** here (no Docker available); the stack was verified with a real MongoDB 7 replica set and the compiled backend instead.
* Excel/PDF exports were checked for correct type, signature and content size, not opened in Excel or a PDF viewer.
* Scaling notes: rate-limit counters are in memory (use a shared store with several API instances); Socket.IO needs an adapter across instances; uploads are on local disk and are verified by file signature but not virus-scanned.
* The audit chain is tamper-**evident**, not tamper-proof (see `documentation/ARCHITECTURE.md`).
