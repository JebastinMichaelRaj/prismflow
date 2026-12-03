# PrismFlow API reference

Base URL `/api`. JSON in/out. Every success response is `{ "success": true, "data": …, "meta"?: … }`; every error is `{ "success": false, "error": { "code", "message", "details"? } }`.

**Authentication.** `Authorization: Bearer <accessToken>` (15 min). The refresh token lives in an httpOnly cookie (`pf_refresh`, path `/api/auth`) and is rotated on every use. Identity and role always come from the verified token plus the database — never from the request body, query or headers.

**Authorisation.** The *Permission* column is enforced by middleware; on top of that, row-level rules decide *which* tickets a caller can see (requesters: own; developers: assigned to them; testers: assigned for testing; admins: all) and the workflow state machine decides *which transitions* are legal. A ticket outside the caller’s scope returns `404`, not `403`.

**Errors.** `400` validation (`details` maps field → message) · `401` unauthenticated / revoked session · `403` forbidden · `404` not found / not visible · `409` conflict (`CONFIRMATION_REQUIRED`, `ASSIGNMENT_BLOCKED`, duplicate) · `422` invalid transition or business rule · `429` rate limited.

| Method | Path | Auth | Permission | Description |
|---|---|---|---|---|
| POST | `/api/auth/register` | none | — | Self-register an end user (role is always USER; any role in the body is ignored). |
| POST | `/api/auth/login` | none | — | Sign in. Optional `portal` (ADMIN/STAFF/TESTER/USER) must match the account role. Sets the httpOnly refresh cookie, returns an access token. |
| POST | `/api/auth/refresh` | none | — | Rotate the refresh cookie and get a new access token. Reuse of an old cookie revokes the whole token family. |
| POST | `/api/auth/logout` | none | — | Revoke the current refresh token. |
| POST | `/api/auth/forgot-password` | none | — | Request a reset link (same response whether or not the email exists). In development the token is returned as `devResetToken`. |
| POST | `/api/auth/reset-password` | none | — | Set a new password with a one-time token; ends all sessions. |
| GET | `/api/auth/me` | JWT | own data / visibility rules | Current user, permissions and (for staff/testers) profile. |
| POST | `/api/auth/logout-all` | JWT | own data / visibility rules | End every session, including already-issued access tokens. |
| POST | `/api/auth/change-password` | JWT | own data / visibility rules | Change password (needs the current one); ends all sessions. |
| GET | `/api/meta` | JWT | own data / visibility rules | Categories, priority levels and (non-users) SLA rules for forms. |
| GET | `/api/dashboard` | JWT | dashboard:view | Role-specific dashboard payload (admin / staff / tester / user). |
| GET | `/api/notifications` | JWT | own data / visibility rules | Own notifications (`unread=true`, paging). `meta.unread` is the counter. |
| POST | `/api/notifications/read-all` | JWT | own data / visibility rules | Mark all own notifications read. |
| PATCH | `/api/notifications/:id/read` | JWT | own data / visibility rules | Mark one own notification read. |
| GET | `/api/tickets` | JWT | any of ticket:read:own / ticket:read:assigned / ticket:read:all | List tickets visible to the caller. Filters: `q,status,priority,category,assignee,tester,creator,sla,scope,from,to`; `sort,order,page,limit`. |
| POST | `/api/tickets` | JWT | ticket:create | Create a ticket (status NEW, PRISM-#### id, SLA deadline, audit record, notifications) in one transaction. |
| POST | `/api/tickets/assign-bulk` | JWT | ticket:assign | Assign many tickets; returns per-ticket results. |
| GET | `/api/tickets/:id` | JWT | own data / visibility rules | Ticket detail (by ObjectId or PRISM-#### key), role-sanitised, with the actions the caller may take. |
| PATCH | `/api/tickets/:id` | JWT | own data / visibility rules | Edit fields. Admin: all; creator: title/description while NEW. |
| POST | `/api/tickets/:id/status` | JWT | own data / visibility rules | Generic transition for steps without a dedicated action (open, reject, cancel, hold, start, code-review, close…). |
| POST | `/api/tickets/:id/resume` | JWT | own data / visibility rules | Resume from ON_HOLD to the stored previous status. |
| POST | `/api/tickets/:id/start` | JWT | ticket:work | Assignee starts work (requires an accepted assignment). |
| POST | `/api/tickets/:id/progress` | JWT | ticket:work | Post a progress percentage and note. |
| POST | `/api/tickets/:id/submit-review` | JWT | ticket:work | Submit resolution details and move to CODE_REVIEW (records DEVELOPMENT_COMPLETED). |
| POST | `/api/tickets/:id/complete-review` | JWT | ticket:work | Approve code review and send to QA_PENDING. |
| POST | `/api/tickets/:id/send-back` | JWT | ticket:assign | Admin returns a QA_PENDING ticket to the developer (reason required). |
| POST | `/api/tickets/:id/close` | JWT | ticket:close | Close a RESOLVED ticket (admin or its creator). |
| POST | `/api/tickets/:id/reopen` | JWT | ticket:reopen | Reopen a RESOLVED/CLOSED ticket with a reason; restarts the SLA clock. |
| POST | `/api/tickets/:id/feedback` | JWT | ticket:feedback | Creator rates the resolution (1–5), once. |
| GET | `/api/tickets/:id/recommendations` | JWT | ticket:assign | Ranked candidates with skill match %, workload, capacity, availability and BEST MATCH (`kind=DEV|TEST`). |
| POST | `/api/tickets/:id/assign` | JWT | ticket:assign | Assign/reassign the developer. Reassignment needs `confirmReassign`; blocked candidates need `override` + `overrideReason`. |
| POST | `/api/tickets/:id/assign-tester` | JWT | ticket:assign | Assign/change the tester (same rules as developer assignment). |
| GET | `/api/tickets/:id/assignments` | JWT | ticket:assign | Permanent assignment history. |
| POST | `/api/tickets/:id/assignment/respond` | JWT | any of ticket:work / ticket:qa | Developer/tester accepts, or rejects with a reason. |
| POST | `/api/tickets/:id/qa/start` | JWT | ticket:qa | Assigned tester starts testing. |
| POST | `/api/tickets/:id/qa/result` | JWT | ticket:qa | Tester records PASSED (→ RESOLVED) or FAILED (→ IN_PROGRESS with feedback). |
| GET | `/api/tickets/:id/comments` | JWT | own data / visibility rules | Public comments (never contains internal notes). |
| POST | `/api/tickets/:id/comments` | JWT | comment:create | Add a public comment / reply / information request. |
| POST | `/api/tickets/:id/comments/read` | JWT | own data / visibility rules | Mark public comments read. |
| GET | `/api/tickets/:id/notes` | JWT | note:read | Internal notes (staff, testers, admins only). |
| POST | `/api/tickets/:id/notes` | JWT | note:create | Add an internal note. |
| POST | `/api/tickets/:id/notes/read` | JWT | note:read | Mark internal notes read. |
| GET | `/api/tickets/:id/attachments` | JWT | own data / visibility rules | List attachments (internal ones hidden from users). |
| POST | `/api/tickets/:id/attachments` | JWT | attachment:upload | Upload up to 5 files (multipart field `files`; optional `internal`, `testReport`). Content is verified against the extension. |
| GET | `/api/attachments/:id/download` | JWT | own data / visibility rules | Download (add `?inline=1` for images). Authorised per ticket and visibility. |
| GET | `/api/tickets/:id/history` | JWT | own data / visibility rules | Chronological audit timeline. Filters: `group,eventType,q,from,to`. |
| GET | `/api/tickets/:id/history/verify` | JWT | audit:view | Re-computes the hash chain and reports tampering. |
| GET | `/api/audit` | JWT | audit:view | Admin-wide audit trail with filters. |
| GET | `/api/audit/security` | JWT | audit:view | Security event log (logins, token reuse, resets, role changes). |
| GET | `/api/users` | JWT | user:manage | List users with profiles. |
| POST | `/api/users` | JWT | user:manage | Create a user (any role) and staff/tester profile. |
| PATCH | `/api/users/:id` | JWT | user:manage | Edit, change role, (de)activate, set password. |
| GET | `/api/staff/workload` | JWT | staff:read | Workload board (`kind=DEV|TEST`). |
| PATCH | `/api/staff/me/availability` | JWT | any of ticket:work / ticket:qa | Staff/tester sets own availability. |
| PATCH | `/api/staff/:id/profile` | JWT | staff:manage | Edit skills, capacity, availability, specialties. |
| GET | `/api/roles` | JWT | role:manage | Roles and the permission catalogue. |
| PUT | `/api/roles/:name/permissions` | JWT | role:manage | Replace a role’s permissions (admin-only permissions can’t be delegated). |
| GET | `/api/config/categories` | JWT | config:manage | All categories (admin). |
| POST | `/api/config/categories` | JWT | config:manage | Create a category. |
| PATCH | `/api/config/categories/:id` | JWT | config:manage | Edit a category. |
| PUT | `/api/config/sla` | JWT | config:manage | Create/update an SLA rule (priority × category). |
| DELETE | `/api/config/sla/:id` | JWT | config:manage | Delete a category-specific SLA rule. |
| PATCH | `/api/config/priorities/:key` | JWT | config:manage | Edit a priority level. |
| GET | `/api/reports` | JWT | report:view | Analytics. `format=json|xlsx|pdf|csv`, `from`, `to`. |

## Real-time (Socket.IO)

Connect to the same origin with `io({ auth: { token: <accessToken> } })`. Connections without a valid, non-revoked token are refused. The server joins the socket only to its own `user:<id>` room (admins also join `admins`).

| Event | Payload | When |
|---|---|---|
| `notification` | `{ id, type, title, message, ticketId, read, createdAt }` | A notification was created for you. |
| `ticket:updated` | `{ ticketId, status }` | A ticket you are on changed; open pages refetch. |

## Status lifecycle

`NEW → OPEN → ASSIGNED → IN_PROGRESS → CODE_REVIEW → QA_PENDING → TESTING → RESOLVED → CLOSED`, plus `ON_HOLD` (resumes to its previous status), `REJECTED`, `CANCELLED` (terminal) and `REOPENED`. Failed QA returns the ticket to `IN_PROGRESS`. The full transition table, who may perform each step and which need a reason lives in `backend/src/services/workflow.ts`.

## Audit event types

`TICKET_CREATED, TICKET_EDITED, PRIORITY_CHANGED, CATEGORY_CHANGED, STATUS_CHANGED, ASSIGNMENT_CREATED, ASSIGNMENT_ACCEPTED, ASSIGNMENT_REJECTED, REASSIGNED, ASSIGNMENT_OVERRIDE, TESTER_ASSIGNED, COMMENT_ADDED, INTERNAL_NOTE_ADDED, ATTACHMENT_UPLOADED, PROGRESS_UPDATED, DEVELOPMENT_COMPLETED, SENT_TO_CODE_REVIEW, SENT_TO_QA, TESTING_STARTED, TESTING_PASSED, TESTING_FAILED, REOPENED, RESOLVED, CLOSED, ON_HOLD, RESUMED, FEEDBACK_SUBMITTED`. Each record stores event type, previous/new value, description, performer (id, name, role), timestamp, related attachment, visibility (`INTERNAL` records are never returned to requesters), `seq` and a SHA-256 hash chained to the previous record of the same ticket.
