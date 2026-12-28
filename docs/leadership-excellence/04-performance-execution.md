# Area 04 · Performance Execution

[Leadership Excellence](README.md) · [Area 03](03-performance-planning.md) · [Area 07](07-performance-intelligence.md)

Use **Leadership Excellence → 04 · Performance Execution** to report actual KPI results, complete assigned work and ask for help. Each activity has its own record and its own decision.

| Question | Where to go | Who confirms it |
|---|---|---|
| Did Production meet its inspection target? | KPI results | The assigned KPI verifier in Area 05 |
| Did the owner finish the inspection checklist review? | My actions | A different authorised manager or department head in Area 04 |
| Did Quality receive the request for missing checklists? | Support requests | The assigned recipient accepts the request |

## 04.01 · Find the right work

[Area 03](03-performance-planning.md) supplies approved goals, KPI definitions, assignments, targets, reporting periods, actions and milestone weights. Area 04 uses the approved version once it takes effect. Change the plan in Area 03 if a target, owner or calendar needs revision.

1. Check **Planning period**. The selection carries over from planning, even when that period has no approved work. A direct link can specify another period.
2. Use **My Performance** for work linked to you. You may see a KPI because you own the goal, report the figures or verify them. Only the assigned reporting person can enter figures. Your personal action list shows the actions you own.
3. Heads of department (HODs) can use **My Department** for their department. Management, Admin and Super Admin can view work across departments in the organisation. Use the **Department** filter to narrow the list. Both views use the same records.
4. On **Overview**, open a goal to check its owner, measure, deadline, linked parent, KPIs, actions and support needs. Select **Refresh** after a new approval.

## 04.02 · Report a KPI result

Open **KPI results**, select the KPI name and choose a month or **All periods** under **Reporting periods**. Check the formula, source, calendar and approved target before entering figures.

For example, Production measures monthly inspection compliance with a target of at least 98%.

| Field | Example |
|---|---|
| Reporting period | November 2026 |
| Inspections completed and documented on time | 196 |
| Required inspections | 200 |
| Calculated actual | 196 ÷ 200 × 100 = 98% |
| Evidence reference or link | November inspection register, batch checks 001–200 |
| Notes | Four checks were late during changeovers. |

Enter one value for a direct reading. A ratio or percentage needs both source figures and a positive denominator. Leave an unknown figure blank. Enter zero only when the recorded value is zero. For a ratio of totals, the system adds the source figures across periods before dividing.

1. Enter figures in the scheduled rows. **Paste from spreadsheet** accepts tab-separated cells starting with the period start date (`YYYY-MM-DD`), then the value or two source figures, evidence and notes. Review the rows before saving.
2. Use **Save draft** for incomplete work. Future and unscheduled periods cannot receive entries.
3. Tick the ready rows and choose **Submit selected**. You can submit one month independently. Area 04 allows submission from the period's end date in the organisation's calendar. Submitted rows lock until a decision.
4. The assigned verifier opens **Area 05 → Verify results**. Verification requires a source reference, an active employee record and a different person from the submitter. Area 05 checks that the UTC date is past the period end. For November, the verifier can verify from 1 December UTC.
5. If returned, read the feedback, correct the figures and resubmit. A correction to a verified result needs a reason in **Notes**. The previously verified value stays official until the replacement is verified.

**Verified actual** shows official results. **Including submitted** is provisional. A submitted 98% can therefore appear while the verified value is still blank.

## 04.02 · Complete and check an action

1. The action owner opens **My actions** or selects **Start** beside an action in the goal details. In the action window, choose **Start action**. If work stalls, use **Mark as blocked**, give the reason and later choose **Resume action**.
2. Choose **Add evidence** on the relevant milestone. Enter a document reference or link, then **Submit for verification**.
3. A different authorised manager or the HOD for the action's department opens **My Department → My actions**. The list is titled **Department actions** in this view. Filter by **Milestones awaiting verification**, open the action and choose **Verify milestone** or **Return for changes** with a reason. The owner can resubmit corrected evidence.

Only verified weights count. If a 10% checklist review is verified and a 25% batch check awaits review, progress is 10%. The action completes when every milestone is verified. Its completion leaves the inspection KPI unchanged.

## 04.02 · Ask for support

1. Open **Support requests → Ask for support**. Choose a goal and optionally a related action. Enter a title, explain the help needed, select a colleague from the organisation's employee directory and set **Needed by**. Choose **Send request**.
2. The recipient opens **Received by me** and selects **Accept request**. The first saved response from that recipient also counts as acceptance. Opening the request alone leaves it unacknowledged. The screen shows the sender, recipient, sent time, first acceptance time and elapsed time.
3. The recipient or authorised management can save a response and mark the request resolved. Only the recipient can acknowledge receipt. The requester or management can then **Close request**. Use **Resolved / closed** to find it again.

## Follow-up and troubleshooting

Area 05 monitors results, gaps and overdue work. Area 06 uses verified results for reviews and assesses whether completed actions helped. [Area 07](07-performance-intelligence.md) summarises permitted results, actions and support requests.

| Problem | What to check |
|---|---|
| Goal visible, KPI missing | Check the approved version in Area 03 for a scheduled KPI assignment. A goal's own measurement has a separate result in **03 → Results & review**. |
| Submitted row missing from my verification queue | Check who is named as verifier on the assignment. Only that person's queue in **05 → Verify results** receives the submission. |
| Goal visible, action missing | Check the action's accountable owner in Area 03. Owning a goal does not automatically assign its actions. |
| A period already has a result | Open the original approved version and correct that row. Overlapping entries are blocked. |
| Records changed during entry | Choose **Reload current records and keep my entries**. Compare refreshed records with your edits before retrying. |

## Implementation references

[Execution rules](../../apps/api/src/leadership-excellence/execution/execution.rules.ts) · [Visibility and ownership](../../apps/api/src/leadership-excellence/execution/execution.projection.ts) · [Area 05 verification checks](../../apps/api/src/leadership-excellence/monitoring-control/verification/verification.service.ts) · [API and storage](../../apps/api/src/leadership-excellence/execution/README.md)
