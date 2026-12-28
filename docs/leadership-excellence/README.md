# Leadership Excellence (BEES Pillar 01)

## User guides

Open **Leadership Excellence** in the organisation where you work. Choose the same planning period when moving between areas. The screens and records you can access depend on your role and assignments.

| I want to… | Open |
|---|---|
| Turn a SWOT finding into a measurable objective, set goals and assign a KPI | [03 · Performance Planning](03-performance-planning.md) |
| Enter a result, submit milestone evidence or request help | [04 · Performance Execution](04-performance-execution.md) |
| Define a reusable measure, investigate a result or export a report | [07 · Performance Intelligence](07-performance-intelligence.md) |

### Follow one inspection KPI from planning to reporting

1. **Define the measure in 07.** A Key Result Area (KRA) groups related responsibilities, such as product quality. A Key Performance Indicator (KPI) measures one result. For inspection compliance, divide inspections documented on time by all required inspections and multiply by 100.
2. **Make the commitment in 03.** Link a reviewed SWOT finding to a company objective and a Production goal. In the employee's plan, add a monthly KPI assignment with a 98% target. Choose the data provider and a separate verifier. Complete approval for the relevant period.
3. **Enter the result in 04.** For a finished month, the provider enters 196 on-time inspections out of 200 required, adds the inspection register reference and submits that row. The calculated value is 98%. Other months can remain open.
4. **Verify the result in 05.** The assigned verifier opens **Verify results**, checks the figures against the register and verifies or returns the submission. A submitted result can be waiting for verification even when the figures meet the target.
5. **Read the result in 07.** Once verified, the month shows 98% against 98% with a gap of zero. This measures one assignment for one month. The company and department retain their own measures.

### Who checks what?

| Record | Where to go | Who decides | What changes |
|---|---|---|---|
| Company objective or department goal | 03 · Company objectives or Department goals | Designated approver | The approved version can be linked to the next level. |
| Scheduled KPI result | 04 · KPI results → 05 · Verify results | Assigned verifier, different from the submitter | A verified result becomes official for its reporting period. |
| Action milestone | 04 · My actions | Authorised management or the relevant head of department (HOD), separate from the action owner | The verified milestone adds its weight to progress. KPI results stay unchanged. |
| Support request | 04 · Support requests | Assigned recipient acknowledges it | Acceptance time is recorded separately from resolution and closure. |
| Action effectiveness | 06 · Improvement actions | Authorised assessor | The assessment records whether completed work produced the intended outcome. |

## How the areas share information

| Source | Used by | Information shared |
|---|---|---|
| 01 · Strategic Direction | 03 | Approved company purpose, vision, mission and values for planning. |
| EMS and 02 · Organisation Framework | 03 | Employees, departments, reporting structure and applicable approved calendars. |
| 07 · KRA & KPI libraries | 03 | Approved definitions in effect. Planning adds people, dates and targets to each assignment. |
| 03 · Performance Planning | 04 | Approved commitments, scheduled assignments, targets, delivery actions and milestones. |
| 03 and 04 | 05 | Plans, submissions and action progress for verification, gap tracking and alerts. |
| 05 · Monitoring & Control | 06 | Plans, verified results and existing actions for reviews and follow-up. |
| 03, 04, 05 and 06 | 07 | Approved plans, measurements, work progress, alerts, approved reviews and action assessments. Private coaching notes stay in 06. |

**Two places to record results.** Use **03 → Results & review** for a commitment's own measurement. Use **04 → KPI results** for a scheduled KPI assignment that goes to **05 → Verify results**. Enter each observation at its source. Area 07 reads both sources and keeps them distinct.

### Proposed SPMS additions

The following items from the SPMS handover are proposals for further work. The guides above describe the current screens.

- **Planning** — record planning sessions and attendance, weight named priorities within each pillar and group related SWOT findings.
- **Accountability** — show the same department goal under its HOD and support team goals between departments and individuals.
- **Delivery and reporting** — group actions and tasks under strategic initiatives, compare previous and current years automatically, and close a cycle with selective carry-forward.

## Development reference

Module key `LEADERSHIP_EXCELLENCE` · Integration branch `feat/leadership-excellence` · [Original prototype](../Gemba_Areas_01_02_03_04_05_06_07_Performance_Intelligence.html) · [Current navigation](../../apps/web/components/leadership-excellence/lex-navigation.ts)

## Areas and owners

| Area | Sub-components | Owner |
|---|---|---|
| 01 Strategic Direction | 01.01 Company direction · 01.02 Excellence pillars · 01.03 Preview & finalise | @rodgers-munene |
| 02 Organisation Framework | 02.01 EMS & organogram · 02.02 Positions & reporting · 02.03 Rules & calendar | _TBD_ |
| 03 Performance Planning | 03.01 SWOT findings · 03.02 Review & decide · 03.03 Company objectives · 03.04 Department goals · 03.05 Individual plans · 03.06 Results & review | _TBD_ |
| 04 Performance Execution | 04.01 My Department & My Performance · 04.02 KPI results, My actions and Support requests | _TBD_ |
| 05 Monitoring & Control | 05.01 Verify results · 05.02 Performance & gaps · 05.03 Alerts & follow-up | _TBD_ |
| 06 Reviews & Development | 06.01 Reviews · 06.02 Feedback & coaching · 06.03 Improvement actions | _TBD_ |
| 07 Performance Intelligence | 07.01 KRA & KPI libraries · 07.02 Performance dashboards · 07.03 Analysis & reports | _TBD_ |

The [planning workspace](../../packages/db/prisma/schema/lex-03-performance-planning.prisma) holds the plans and shared definition catalogue. The [execution workspace](../../packages/db/prisma/schema/lex-04-execution.prisma) holds assignment results, action updates and support requests. Monitoring and reviews use those records through services.

The [Area 07 library module](../../apps/api/src/leadership-excellence/performance-intelligence/library/performance-intelligence-library.module.ts) is separate from the [reporting module](../../apps/api/src/leadership-excellence/performance-intelligence/performance-intelligence.module.ts). Area 03 imports the library. The reporting module reads Areas 03–06. Keeping these imports separate avoids a circular dependency.

## Where your area lives

Each owner works only inside their own area's paths (`<area>` = `strategic-direction`, `organisation-framework`, `performance-planning`, `execution`, `monitoring-control`, `reviews-development`, `performance-intelligence`):

| Layer | Path |
|---|---|
| API module, controller, service, DTOs | `apps/api/src/leadership-excellence/<area>/` |
| Database models | `packages/db/prisma/schema/lex-0X-<area>.prisma` |
| Pages (one folder per sub-component, routes already exist) | `apps/web/app/leadership-excellence/<area>/` |
| Components | `apps/web/components/leadership-excellence/<area>/` |
| API client | `apps/web/services/leadership-excellence/<area>.service.ts` |

API routes are prefixed `/leadership-excellence/<area>`. Every controller already carries the tenant, JWT, roles and module guards — keep them.

Build pages from the shared UI kit (`components/ui`, `components/patterns`, `components/templates`) and design tokens, not raw Tailwind colours. See `docs/frontend/`.

## Shared files (module owner only)

Open a PR to the module owner instead of editing these:

- `apps/api/src/app.module.ts` and `apps/api/src/leadership-excellence/leadership-excellence.module.ts`
- `apps/api/src/leadership-excellence/common/` — `contracts.ts`, `lex-roles.ts`
- `packages/db/prisma/schema/lex-common.prisma`
- `apps/web/app/leadership-excellence/layout.tsx` and `page.tsx`
- `apps/web/components/leadership-excellence/LexSidebar.tsx` (already links every sub-page)

## Cross-area contracts

`apps/api/src/leadership-excellence/common/contracts.ts` holds the shapes one area hands to the next. Code against them before the providing area is built.

- An area that needs another area's data imports that area's module and injects its exported service. Never query another area's tables directly.
- Use approved plan versions for execution. Pass submitted results to verification and keep provisional data separate from verified results in reporting.
- Each providing owner writes their section of `contracts.ts` first (via PR to the module owner).

## Roles

Use the sets in `common/lex-roles.ts` with `@Roles(...LEX_APPROVERS)` etc. Every set includes `SUPER_ADMIN` — `RolesGuard` denies with a 403 and **no log line**, so a missing role is hard to trace. Roles are a coarse gate; finer rules (assigned editor, HOD reporting scope, no self-verification) belong in your service.

## Branches

- Branch from `feat/leadership-excellence`: `feat/lex-<area>-<topic>`.
- PRs go back into `feat/leadership-excellence`, never straight to `staging`.
- The module branch merges to `staging` when areas are stable.

## Migrations

We do not use `prisma migrate dev` (it asks for a database reset on drifted local databases — never accept it).

1. `git fetch origin && git rebase origin/feat/leadership-excellence` — get everyone's latest schema and migrations.
2. `cd packages/db && npx prisma migrate deploy` — bring your local database up to date.
3. Edit your `lex-0X-<area>.prisma`.
4. Create `prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql` with a timestamp of now. Write the SQL by hand, or generate it with
   `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema --script` and keep **only your own statements** (a drifted database adds unrelated ones, including `DROP`s).
5. `npx prisma migrate deploy && npx prisma generate`.
6. Push and open the PR promptly — an unmerged migration risks someone else's landing with a later timestamp.

Why rebase first: migrations run in folder-name order on a fresh database (CI, new environments). A migration timestamped before one it depends on fails there, and a diff built on stale schema files can drop another area's tables.

Migrations are not applied automatically on deploy; they are run with `migrate deploy` per environment.
