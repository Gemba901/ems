# Area 07 — Performance Intelligence

Area 07 reuses the Area 03 KRA/KPI catalogue and approved commitments, and the
authorised Area 04 result, action and support projections, and Area 05 monitoring
checks and saved active alerts, and Area 06 approved review, acknowledgement,
coaching metadata and action-effectiveness providers. It does not create
another goal register or copy report facts into a separate reporting table.

## Pages

- `/leadership-excellence/performance-intelligence/libraries`: search definitions,
  create/adapt drafts, submit to one approver, approve/return, and open dated
  revisions. Versions and history are collapsed by default.
- `/leadership-excellence/performance-intelligence/dashboards`: compact summary
  cards, counts by pillar, flagged measures, overdue actions, support follow-ups
  and active alerts, with compact review/development follow-ups. Links open source
  records or the relevant analysis tab.
- `/leadership-excellence/performance-intelligence/reports`: a distinct analysis
  workspace with a measure selector, verified trend chart, two-period comparison,
  detailed reporting rows and separate monitoring, delivery and reviews/development tabs. Comparisons
  stay within one approved measure/version; missing values never become zero.
  Print captures the selected view, while CSV exports all authorised records for
  the applied filters. Both pages reuse the same calculation and visibility rules.

## API

All paths below use the prefix `/leadership-excellence/performance-intelligence`.
Browser requests add the same-origin `/api` proxy prefix. Authentication, trusted
tenant, membership, role and Leadership Excellence module guards apply.

| Method | Path                  | Purpose                                                                      |
| ------ | --------------------- | ---------------------------------------------------------------------------- |
| GET    | `/library`            | Role-filtered shared definitions, approval versions and permitted operations |
| POST   | `/library/commands`   | Save a draft, submit, approve, return or revise a definition                 |
| GET    | `/dashboard`          | Authorised performance projection and available filter choices               |
| GET    | `/reports`            | Same authorised projection for reporting                                     |
| GET    | `/reports/export.csv` | Filtered source-linked CSV using the same report projection                  |

Report filters: `cycle`, `startDate`, `endDate`, `departmentId`, `personId`,
`objectiveKey`, `goalKey`, `pillar`, `alignment`, `scope`
(`MY`, `DEPARTMENT`, `ORGANIZATION`) and `search`.
Objective/goal keys identify the exact approved `document/item/vN`. Their filter
choices come only from authorised source records; a parent filter includes its
linked descendant assignments/actions without merging versions or counting twice.
Unsupported scopes are rejected. Choosing a filter cannot expand source access.
The selected planning cycle carries across the shared Leadership Excellence shell.
Date filters include complete measurement periods inside the selected range;
actions and support use their due dates. Review periods overlap the selected date
window; coaching and effectiveness assessments use their event dates.

Reports link to the original approved objective/goal, the KPI assignment and each
dated observation. History links retain the assignment or planning item version,
period and result identity. Unavailable source records show an explicit message;
they do not silently open a different current version. Source screens continue to
apply their normal permissions and controlled correction rules.

## Shared library lifecycle

The existing `LexPlanningWorkspace.state` remains the single storage owner.
`definitionLibrary` is optional versioned JSON metadata beside `kras` and
`definitions`, so this change does not require a database migration. Existing
custom definitions are treated as drafts, never retrospectively approved.
Reference examples remain labelled guidance.

Commands have `{ expectedRevision, action, definitionId?, payload }`:

- `SAVE_DRAFT`: definition fields, existing `kraId` or a new `kraName`, optional
  `adaptedFromId`, `adaptedKraFromId` and `approverId`. Incomplete drafts are allowed.
- `SUBMIT`: designated `approverId` and optional `effectiveDate`. Validates KRA,
  name, meaning, calculation, source figures, unit, direction, aggregation and
  suitable data source.
- `APPROVE`: only the designated current authorised approver can publish. An
  explicit `effectiveDate` can be chosen when review finishes after the original
  intended date; the date is never silently shifted.
- `RETURN`: a reason for the changes required.
- `REVISE`: reason and effective date; preserves previous approved versions.

Management/admin accounts approve. Management, admin, HR and HOD accounts can
draft/adapt. Employees see reference examples and effective approved versions,
not working drafts or future publications. Each command records actor, time and
action, and uses the same workspace row lock and concurrency revision as Area 03.
Planning backup restore cannot discard library governance history.

`PerformanceIntelligenceLibraryModule` depends on persistence/authentication only.
Area 03 consumes its effective-approved provider; the main Area 07 reporting
module consumes Area 03, Area 04, Area 05 and Area 06. This direction avoids a circular Nest module
or reference-loading dependency. Draft revision content stays separate from the
active catalogue; existing approved plans retain their immutable definitions.

## Calculation and source rules

- Official actuals come from verified source observations. An unverified
  correction retains the previous official value and is labelled separately.
- Missing is not zero; not scheduled, not due, submitted and partial coverage
  are distinct. Null targets/actuals remain null in the API and export.
- A rate uses combined source figures: `6000/100` and `4500/150` produce
  `10500/250 = 42`, not an average of the two daily rates.
- Sum measures sum comparable verified periods. Closing/milestone measures use
  the latest chronological verified value. Different definitions/versions are
  never combined. Varying rate targets are compared per period unless a common
  comparable target exists; no denominator weights are invented.
- The signed gap is actual minus target; favourable direction comes from the
  approved definition. There is no invented overall score from unlike KPIs.
- Company/department measured results use their own Area 03 verified records;
  employee results and completed actions cannot replace them. Their summary is
  explicitly the latest verified reporting period, not an inferred year total.
- Delivery reports show verified milestone progress and previously reported action
  progress separately. For example, an earlier 80% report stays visible when the
  first 20% milestone is verified. A completed legacy action with no milestone
  record has no verified milestone percentage. CSV leaves unavailable percentages
  blank and preserves recorded zeros.
- CSV exports the same authorised projection, including filters, generated time,
  coverage, period/source IDs and versions. Spreadsheet formula-like text is
  escaped. Private SWOT and review notes are not exported.

## Monitoring integration

`MonitoringControlService.getIntelligenceData(user)` is the supported Area 05
read facade. It applies existing assignment and alert permissions before returning
period assessments and safe alert summaries. Area 07 intersects those with its
selected documents, assignment IDs, approved versions and reporting periods.
Checks are attached only when verified values, source inputs, targets and
verification timestamps match; a concurrent correction cannot attach a stale
assessment to a different official value. No individual achievement percentages
are summed or averaged into a company score.

Alerts use the last saved Area 05 monitoring refresh. Reporting does not run
alert synchronisation or write acknowledgement/verification records. Alert text
is rebuilt for the selected periods; private comments and event histories are
not exported. Dashboard, CSV and print use the same filtered view.

Area 05 verification/return refreshes the initiating organisation's execution and
report query caches. An organisation-scoped browser event refreshes open report
tabs; its origin prevents the initiating tab from fetching twice. Browser focus,
mount and manual Refresh also read the source again. There is no server-push
subscription between different devices. A pending correction preserves the last
verified actual; after verification the same report/export projection uses the
corrected source once, retaining the source's audit history.

The merged Area 05 Prisma client must be generated/built and its existing
migrations deployed by the owning deployment before its persisted monitoring
data can be queried. Area 07 itself introduces no schema migration.

## Reviews and development integration

`ReviewsDevelopmentModule` exports `ReviewsDevelopmentService` with three
permission-filtered read methods. Area 07 calls them with the signed-in user,
never a synthetic administrator:

| Provider method                      | Area 06 GET endpoint                                                   |
| ------------------------------------ | ---------------------------------------------------------------------- |
| `listApprovedReviews(user, filter)`  | `/leadership-excellence/reviews-development/integration/reviews`       |
| `listCoachingMetadata(user, filter)` | `/leadership-excellence/reviews-development/integration/coaching`      |
| `listEffectiveness(user, filter)`    | `/leadership-excellence/reviews-development/integration/effectiveness` |

The report's optional `development` section includes metadata rows and summary
counts. Provider results are intersected with the same authorised planning cycle,
department/person and objective/goal lineage used by Area 07. Reviewable plans
remain visible without KPI observations. Employee selection means the performance
subject or action owner; merely reviewing or assessing another person does not
make their performance part of the reviewer's **My performance** report.

- Reviews retain their latest approved version while a newer revision is a draft.
  Only an acknowledgement matching that approved version counts as acknowledged.
- Approved action links and plan-item version references come from the approved
  review snapshot, not its mutable working draft. Goal/pillar filters require those
  exact references. Legacy snapshots without them remain visible at plan scope.
- Coaching is metadata only: participants, kind, date, relation and response state.
  Narrow goal/KPI filtering uses current references, not an inferred historical score.
- Confidential review content, acknowledgement comments, coaching notes/responses,
  and assessment notes/evidence do not enter Area 07 JSON, CSV or print output.
  Source pages enforce their own access and version checks.
- Effectiveness assessments link to existing Area 04 actions. They never overwrite
  KPI actuals, achievement or company scores. There is no copied review/action register.
- CSV exports the same filtered development rows as the report. A provider failure
  fails the request rather than presenting unavailable information as zero records.

Area 06 mutations invalidate the organisation's open report caches; source pages
also refresh on focus or manual refresh. This is browser cache coordination, not
a server-push subscription across devices. Existing Area 06 schema migrations must
be present in the deployed database; the Area 07 connection adds no new tables.
