# Area 07 · Performance Intelligence

[Leadership Excellence](README.md) · [Area 03](03-performance-planning.md) · [Area 04](04-performance-execution.md)

Use **Leadership Excellence → 07 · Performance Intelligence** to agree on how to measure work, spot issues and check the records behind a result.

| If you want to… | Open |
|---|---|
| Define a measure that several teams can reuse | 07.01 KRA & KPI libraries |
| Decide what needs attention today | 07.02 Performance dashboards |
| Explain a change, follow up or share results | 07.03 Analysis & reports |

## Who can do what

Access requires Leadership Excellence in the selected organisation. Each source area also checks which records you can see.

| Role | Library access | Reporting views |
|---|---|---|
| Employee | View reference examples and effective approved definitions | My performance |
| HR | Also create, adapt, revise and submit definitions | My performance |
| Head of department (HOD) | Same editing rights as HR | My performance and My department |
| Management, Admin, Super Admin | Edit definitions and decide on submissions assigned to them | Personal, department and organisation views |

## 07.01 · Define a KPI once

A **key result area (KRA)** groups responsibilities, such as Product quality. A **key performance indicator (KPI)** defines how to measure one result. An **assignment** in Area 03 applies that definition to a goal with a target, people and a reporting calendar. Publishing a definition alone creates no reporting periods.

1. Search the library first. Choose **New KPI definition** or **Adapt as new KPI** on an existing entry. Adapting makes a separate draft and leaves the original intact.
2. Select a KRA or create one. For a Production inspection measure, use the following values.

   | Field | Example |
   |---|---|
   | Responsibility area (KRA) | Product quality |
   | KPI name | Inspection compliance |
   | What does this KPI measure? | Share of required inspections completed and documented on time |
   | Unit and good performance | % · Higher is better |
   | Calculation | A ÷ B × 100 |
   | Input A | Inspections completed and documented on time |
   | Input B | Total required inspections |
   | Combine reporting periods | Recalculate using combined source figures |
   | Suitable data source | Signed inspection register and inspection schedule |
   | Suggested reporting frequency | Monthly |

3. **Save draft** allows incomplete work. Complete the required fields, choose one authorised approver and select **Send for review**. The designated approver can **Approve** or **Return for changes** with a reason.
4. Once the approved version takes effect, select it in [Area 03](03-performance-planning.md) under **KRA / KPI definition**. Set a monthly target of 98%. Choose the accountable owner, data provider and independent verifier. Complete the plan approval.

To change a published definition, choose **Revise**, explain why and set an effective date after the previous version's effective date. Submit it for approval again. Existing approved plans keep their original definition, so old reports remain reproducible.

## 07.02 · Find work that needs attention

Choose **Planning period** and **View**. Under **More filters**, narrow the results by dates, department, person, pillar, QCDSMT result area, company objective, goal or search text. Select **Apply filters**. Choosing an objective includes accessible work linked to that approved version.

Read the dashboard cards together. **Measures in view** counts KPIs and goal measures. **Off target** counts unfavourable comparisons. **Missing results** counts reporting periods, including overdue drafts or returns without an official result. Periods awaiting verification have a separate count. **Overdue actions** highlights late delivery work.

Check the pillar breakdown, flagged measures, open support requests, reviews and monitoring alerts. Select **Open analysis & reports** to investigate with the same filters.

## 07.03 · Explain a result

| Report tab | What to check |
|---|---|
| Measures & trends | Choose **Measure to analyse**. Check the approved version, verified trend, target and individual periods. Use **Compare two periods** within that version. |
| Monitoring | Follow source links to **Performance & gaps** or **Alerts & follow-up** in Area 05. The assigned verifier handles submissions separately in **Verify results**. |
| Actions & support | Follow [Area 04](04-performance-execution.md) actions, verified milestone progress and support requests. Completing an action leaves the KPI result unchanged. |
| Reviews & development | Check Area 06 approved reviews, acknowledgements, coaching response status and action effectiveness. Confidential notes, responses and assessment evidence stay in Area 06. |

### Worked example

Production records 196 on-time inspections out of 200 in Area 04. After Area 05 verifies the submission, the official result is **196 ÷ 200 × 100 = 98%**. The gap against 98% is **0 percentage points**.

If the next verified month is 90 out of 100, the combined result is **286 ÷ 300 × 100 = 95.33%**. The calculation uses the inspection counts, so the larger month carries more weight. When rate targets differ between months, check individual periods for the applicable target.

- The displayed gap is actual minus target. For a lower-is-better measure, a negative gap can be favourable.
- Sum measures add verified values. Closing and milestone measures use the latest verified value. Company and department goal measures use their own latest verified Area 03 results.
- Missing values stay blank. Check verified coverage before presenting a partial result. While a correction awaits verification, the previous verified result remains official.

## Share or troubleshoot

**Print current view** prints the selected analysis. **Download full CSV** exports all authorised records matching the applied filters, including other report tabs. Check the filters before sharing.

| Problem | First check |
|---|---|
| Definition missing in planning | Confirm its organisation, approval and effective date. |
| No data for a month | Include the complete reporting period in the date range. Check the approved assignment and your view. Actions and support use due dates. |
| Result looks outdated | Open the period's history and check verification. Select **Refresh** after a change. Monitoring alerts reflect the last saved Area 05 refresh. |

## Implementation references

[Library approvals](../../apps/api/src/leadership-excellence/performance-intelligence/library/performance-intelligence-library.service.ts) · [Report sources](../../apps/api/src/leadership-excellence/performance-intelligence/performance-intelligence.service.ts) · [Filters and calculations](../../apps/api/src/leadership-excellence/performance-intelligence/intelligence.projection.ts) · [API and storage](../../apps/api/src/leadership-excellence/performance-intelligence/README.md)
