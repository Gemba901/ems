# Area 03 · Performance Planning & Alignment

[Leadership Excellence](README.md) · [Area 04](04-performance-execution.md) · [Area 07](07-performance-intelligence.md)

Use **Leadership Excellence → 03 · Performance Planning** to turn a business issue into measurable commitments. Start with a reviewed SWOT finding, agree on a company objective, then link department goals and individual plans. Each level has its own result. A department can link directly to the approved objective without creating a separate company goal.

## Before you start

1. Select the organisation and **Planning period**. If you can create periods, use the pencil, set **From** and **To**, and save. A new period starts with a draft SWOT assessment. The dates can cover a calendar year, financial year or several years.
2. Check the approved company direction from Area 01. Confirm that the Employee Management System (EMS) has the right departments, employees and reporting relationships.
3. In Area 02, check **Rules & calendar**. For each objective, department goal and individual plan, select an applicable approved calendar covering the plan dates. Its schedules determine available frequencies and reporting periods.
4. Confirm the plan owner and one authorised approver. You can save incomplete drafts and finish setup before approval.

| Who | What they can do |
|---|---|
| Management, admin and super admin | Manage planning and configure approvers. Assigned plan coordinators can edit their plans. |
| Head of department (HOD) | Manage department and employee drafts within their department. |
| Employee | Work on their own individual draft and choose an approved department goal they can access. |
| Designated approver | Review and approve within their authority. SWOT and company approvals require a management or administrator role. The relevant HOD can also approve department and individual plans when designated. |

Raw SWOT findings are confidential. Management, the assessment owner and selected coordinators or contributors can access them. Seeing an approved objective does not automatically grant access to the underlying evidence.

## Follow the six screens

The example follows a Production team that wants more inspections completed and recorded on time.

### 03.01 · SWOT findings

Choose the primary pillar and a strength, weakness, opportunity or threat. Use a separate block for each finding. Under **Operational Excellence → Weakness**, enter “Shift changes delay scheduled inspections.” Add the explanation, impact and evidence or source.

Use the **QCDSMT** tags to select the business outcomes affected. They cover Quality, Cost, Delivery, Safety, Morale and Technology. Choose **Q · Quality** for this example. You can select more than one.

Finding weightage determines priority. Scores 1–3 are low, 4–7 medium and 8–10 high. A score of 8 marks this issue high. Management still decides how to respond.

**Use library template** can fill a finding, objective or department goal. Edit the text, verify the figures and select your own links and people before saving.

### 03.02 · Review & decide

The queue shows **Under review** and **Needs evidence**. The designated reviewer checks evidence and records a response. Request missing evidence or choose **Create / link an objective** for this example. A reviewed finding can support several objectives. An issue that needs only operational action can instead go directly to a department action.

### 03.03 · Company objectives

Select **Create objective**, choose the pillar and link reviewed findings from this period. State the outcome, explain how it supports the company vision and describe the approach and safeguards.

- **Objective** — Improve inspection reliability across production lines.
- **Measure** — Inspections recorded on time divided by required inspections, multiplied by 100. Higher is better.
- **Commitment** — Raise compliance from 92% in the previous year to at least 98% by year-end. Use the signed inspection register, select an accountable owner and review monthly.

Enter objective priority from 1 to 10 and weightage separately. Approving one objective cannot take the total above the displayed pillar allocation. Whole-company plan approval requires the exact allocation for each pillar used. The designated approver selects **Review & approve**, checks the evidence and measurement details, ticks the confirmation and selects **Confirm approval**.

### 03.04 · Department goals

On the approved objective, choose **Add department goal** and select **Production**. Make the goal specific, measurable, achievable, relevant and time-bound (SMART). For example, “Complete and document at least 98% of scheduled Production inspections on time each month through year-end.”

Enter the department's measured baseline and period, calculation, unit, target, direction, source, frequency, owner and deadline. Explain how shift supervisors will cover handovers and why that supports the objective. Keep the due date within the parent period. Saving the link generates the goal code.

The designated approver uses **Review goal** and **Confirm approval**. After approval, use **Add action** for delivery work. For example, assign a supervisor to introduce a handover checklist. Set the due date, expected result and evidence. Give each milestone a whole-number weight. The weights must total 100%. Only verified milestones earn progress in Area 04.

### 03.05 · Individual plans

Choose **Individual plan and KPI**, select the EMS employee and link each contribution to one accessible approved department goal in the same period. An authorised cross-department goal is allowed. Set the employee's own measure, target and deadline.

To schedule result entry in Area 04, expand **KPI assignments → Add KPI**. Entering a goal target alone does not create a reporting schedule.

1. Choose the KRA and KPI definition. Check the formula, unit and aggregation against the shared [Area 07 library](07-performance-intelligence.md).
2. Choose an accountable KPI owner, data source, data provider and independent verifier. The provider and verifier must be different people.
3. Enter the baseline or explain its absence. Set dates within the goal, select the approved calendar and choose result update and management review frequencies.
4. Choose the same target for every period or enter individual period targets. For this example, use **98% monthly**. Check the generated dates and save the plan.

The designated approver selects **Review & approve** and checks the evidence, measurement, owner and dates before confirming approval. This covers the entire individual plan. Company objectives and department goals can be approved separately while unrelated drafts remain editable.

### 03.06 · Results & review

Use **Record result** for a planning commitment's own outcome. Select a completed reporting period for the approved commitment, enter the measured figures and source, then have the designated approver verify them. The recorder cannot verify their own result. The company approver can record a decision, reason and next review date.

For an assigned monthly KPI, enter the figures once in [Area 04](04-performance-execution.md). For example, 196 on-time inspections out of 200 gives **98%**. Area 05 handles verification of that submission. Areas 06 and 07 use authorised plans and results for reviews and reporting. Finishing the checklist action does not establish the inspection rate.

## When something is missing

| Symptom | What to check |
|---|---|
| Calendar list is empty | In Area 02, check that an approved calendar covers the plan dates and applies to this department or employee. |
| Parent dropdown is empty | Check the organisation, exact planning dates, parent approval and access. Individual plans use department goals. |
| Approval is blocked | Open **Check readiness** and use **Go to field**. Check calendar coverage, approval authority and missing measurements. |
| An approved target needs correction | Open a dated revision, record the reason and obtain approval again. Earlier approved versions retain their history. |
| The form reports changed records | Keep your entries, reload current records and reconcile changes before saving again. |

## Implementation references

[Guided screens](../../apps/web/components/leadership-excellence/performance-planning/PlanningProgrammeWorkspace.tsx) · [Approval checks](../../apps/api/src/leadership-excellence/performance-planning/planning.programme.ts) · [Access and assignment rules](../../apps/api/src/leadership-excellence/performance-planning/planning.rules.ts) · [API and storage](../../apps/api/src/leadership-excellence/performance-planning/README.md)
