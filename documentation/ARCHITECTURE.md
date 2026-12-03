# PrismFlow architecture notes

## Layers (built bottom-up)

```
Browser (React + Tailwind)
   │  REST (axios, Bearer access token)      Socket.IO (token in handshake)
Express routes ── middleware: helmet · CORS · rate limits · authenticate · requirePermission · zod validate
   │
Controllers (thin) ──► Services (all business rules) ──► Mongoose models ──► MongoDB (replica set, transactions)
```

* **Routes / controllers** only translate HTTP. They never contain rules.
* **Services** own the rules: `workflow.ts` (state machine), `assignmentEngine.ts` (pure scoring), `ticketService.ts` (transitions, assignment), `historyService.ts` (audit chain), `access.ts` (row-level visibility), `serializers.ts` (role-specific output).
* **Models** carry validation, references and indexes. `TicketHistory` blocks update/delete at the model layer.

## Identity and access control

1. `authenticate` verifies the JWT, then **re-reads the user from the database**. The role used for authorisation is the database role, so deactivation or demotion applies immediately. Tokens issued before `tokensValidAfter` (set on password change/reset and sign-out-everywhere) are refused, as are socket handshakes.
2. `requirePermission` checks the role’s permissions (stored in the `Role` collection, editable by admins, cached 30 s and invalidated on edit).
3. **Row-level visibility** (`access.ts`): users see tickets they created; developers those assigned to them (current or past work); testers those assigned for testing; admins everything. A ticket outside scope returns 404 so existence is not leaked.
4. **Transition authority** (`workflow.ts`): each transition lists who may perform it (admin, or assignee/tester/creator relationship). Dedicated endpoints and the generic `/status` endpoint go through the same `assertTransition`.
5. Nothing the client sends can change who they are: user, role and assignee ids come from the token/database; unknown body fields are stripped by zod.

## Ticket lifecycle

```
NEW ─review→ OPEN ─assign→ ASSIGNED ─accept+start→ IN_PROGRESS ─submit→ CODE_REVIEW ─approve→ QA_PENDING
                                                        ▲                                         │ tester starts
                                                        └────── QA failed (feedback) ◄── TESTING ─┤
                                                                                                   └ QA passed → RESOLVED ─close→ CLOSED
ON_HOLD (from most active stages; resumes to the stored previous status) · REJECTED / CANCELLED (terminal) · REOPENED (from RESOLVED/CLOSED, restarts the SLA clock)
```

Guards that are not just "who": accepting is required before starting; resolution details are required before code review/QA; a tester must be attached before testing; a ticket cannot PASS while a test case failed; ON_HOLD can only resume to its previous status.

## Smart assignment

Per candidate (developers or testers), computed from live database numbers:

| Component | Meaning | Weight (normal / HIGH+CRITICAL) |
|---|---|---|
| Skill match | For each required skill `min(staffLevel / requiredLevel, 1)`, averaged with the required level as weight → the **skill match %** shown in the UI | 40 % / 34 % |
| Workload | `1 − active / maxCapacity` | 23 % / 26 % |
| Experience | completed tickets in this category (capped at 5) | 12 % / 10 % |
| Availability | AVAILABLE 1 · BUSY 0.5 · AWAY/ON_LEAVE 0 | 12 % / 16 % |
| Active load | `1 / (1 + active)` | 8 % / 10 % |
| Specialty | category listed in the person’s specialties | 5 % / 4 % |

If a ticket lists no required skills, the skill weight is redistributed proportionally and the skill match is shown as “no required skills” (never a made-up number). **Blockers**: availability AWAY/ON_LEAVE, or `active ≥ maxCapacity`. Blocked people are ranked after eligible people and can never be BEST MATCH; an admin can assign anyway with `override` + a written reason, which is stored on the assignment and written to the audit log as an internal `ASSIGNMENT_OVERRIDE` event. Reassignment needs `confirmReassign`.

“Active” counts tickets in ASSIGNED, IN_PROGRESS, CODE_REVIEW, ON_HOLD, REOPENED (developers) or QA_PENDING, TESTING (testers).

## Audit history

Each ticket has its own append-only chain. A record stores `seq`, `prevHash` and `hash = SHA-256(prevHash | ticket | seq | event | previous | new | description | performer | role | attachment | timestamp)`. The record is written in the **same transaction** as the change it describes (`withTransaction`), so a failed audit write rolls the change back (covered by tests). `GET /tickets/:id/history/verify` recomputes the chain and reports the first broken `seq`.

This makes tampering *detectable*; it does not stop someone with direct database write access who also recomputes every later hash. For stronger guarantees, periodically copy each ticket’s latest hash to write-once storage.

## Communication

Public comments, internal notes and system activity are separate. Internal notes live in their own collection, behind their own permission, and `INTERNAL`-visibility history records plus internal attachments are filtered out of every requester response. Unread state is tracked per user (`readBy`).

## Notifications

Created after the transaction commits (so a rolled-back change never notifies), stored in MongoDB, pushed over Socket.IO to the recipient’s private room, and shown in the topbar dropdown with an unread counter. A background watcher notifies assignees about deadlines within 4 hours.

## Security controls

bcrypt hashing · short-lived JWT access tokens + opaque, hashed, rotating refresh tokens with reuse detection · lockout after 5 failed logins · constant-time-ish unknown-email handling · rate limits on auth and on all writes · zod validation on every endpoint · helmet · strict CORS with credentials · upload allow-list with magic-byte verification, random stored names, size/count limits, `nosniff` + sandbox CSP on downloads · CSV/Excel formula-injection neutralised in exports · security event log · production refuses to start with default JWT secrets.
