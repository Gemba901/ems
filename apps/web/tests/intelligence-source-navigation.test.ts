import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { approvedPlanningSource, executionPeriodSource } from "../services/leadership-excellence/source-navigation";
import { publishMonitoringChange, isOwnMonitoringChange } from "../services/leadership-excellence/monitoring-changes";
import type { PlanningView } from "../services/leadership-excellence/performance-planning/types";
import type { ExecutionAssignment, ExecutionResult } from "../services/leadership-excellence/execution/types";

const request = { documentId: "plan", itemId: "goal", version: 1, kind: "goal", cycle: "2026" };
function planning() {
  return { documents: [{ id: "plan", cycle: "2026", permissions: { canRead: true },
    data: { goals: [{ id: "goal", target: 999 }] },
    versions: [
      { version: 1, effectiveDate: "2026-01-01", approvedItem: { kind: "goal", itemId: "goal" }, itemVersions: { goal: 1 },
        data: { goals: [{ id: "goal", title: "Approved original", target: 40 }], objectives: [] } },
      { version: 2, effectiveDate: "2026-02-01", approvedItem: { kind: "goal", itemId: "sibling" }, itemVersions: { goal: 1, sibling: 2 },
        data: { goals: [{ id: "goal", title: "Copied sibling data", target: 999 }], objectives: [] } },
    ],
  }] } as unknown as PlanningView;
}
test("source link reads its approved version, never a working draft or sibling approval", () => {
  const view = planning();
  assert.equal(approvedPlanningSource(view, request, "2026-11-28")?.item.target, 40);
  assert.equal(approvedPlanningSource(view, { ...request, version: 2 }, "2026-11-28"), null);
  assert.equal(approvedPlanningSource(view, { ...request, version: 99 }, "2026-11-28"), null);
  assert.equal(approvedPlanningSource(view, { ...request, itemId: "unknown" }, "2026-11-28"), null);
  const snapshot = view.documents[0].versions[0];
  snapshot.approvedItem = undefined;
  snapshot.itemVersions = { anotherApprovedItem: 1 };
  assert.equal(approvedPlanningSource(view, request, "2026-11-28"), null);
});
test("source link cannot bypass read permission, period selection or effective date", () => {
  const view = planning();
  assert.equal(approvedPlanningSource(view, { ...request, cycle: "2027" }, "2026-11-28"), null);
  assert.equal(approvedPlanningSource(view, request, "2025-12-31"), null);
  view.documents[0].permissions.canRead = false;
  assert.equal(approvedPlanningSource(view, request, "2026-11-28"), null);
});
const assignment = { key: "plan/assignment/v1", periods: [{ id: "jan", label: "January", start: "2026-01-01", end: "2026-01-31", target: 40, upper: null }] } as ExecutionAssignment;
const result = { id: "observation", assignmentKey: assignment.key, periodId: "jan", periodStart: "2026-01-01", periodEnd: "2026-01-31",
  status: "SUBMITTED", actual: 50, official: { actual: 42, inputA: 10500, inputB: 250 },
  history: [{ event: "VERIFIED", detail: "Verified original 42" }, { event: "SUBMITTED", detail: "Correction awaiting verification" }],
} as ExecutionResult;
test("dated source retains official value and correction history; rejects foreign result/version IDs", () => {
  const source = executionPeriodSource(assignment, [result], "jan", "observation", "2026-01-01", "2026-01-31");
  assert.equal(source?.result?.official?.actual, 42);
  assert.equal(source?.result?.actual, 50);
  assert.equal(source?.result?.history.length, 2);
  assert.equal(executionPeriodSource(assignment, [result], "jan", "another-id"), null);
  assert.equal(executionPeriodSource({ ...assignment, key: "plan/assignment/v2" }, [result], "jan", "observation"), null);
  assert.equal(executionPeriodSource(assignment, [result], "jan", "observation", "2026-02-01"), null);
});
test("archived observation opens original period without adopting a newer schedule target", () => {
  const changed = { ...assignment, periods: [{ ...assignment.periods[0], start: "2026-02-01", end: "2026-02-28", target: 999 }] };
  const source = executionPeriodSource(changed, [result], "jan", "observation", "2026-01-01", "2026-01-31");
  assert.equal(source?.historical, true);
  assert.equal(source?.period.start, "2026-01-01");
  assert.equal(source?.period.target, null);
  assert.equal(executionPeriodSource({ ...assignment, periods: [] }, [result], "jan", "observation")?.result?.official?.actual, 42);
});
test("scheduled periods with no result remain empty rather than becoming zero", () => {
  const source = executionPeriodSource(assignment, [], "jan", null);
  assert.equal(source?.result, undefined);
  assert.equal(source?.period.target, 40);
  assert.equal(executionPeriodSource(assignment, [], "unknown", null), null);
});
test("Area05 notification refreshes this organisation's active report once and keeps other caches untouched", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reportKey = ["lex-intelligence", "org-a", "viewer", "reports"];
  client.setQueryData(reportKey, { actual: 42 });
  client.setQueryData(["lex-intelligence", "org-b"], { actual: 100 });
  client.setQueryData(["unrelated", "org-a"], "keep");
  client.setQueryData(["lex-execution", "org-a"], "old execution");
  let reads = 0;
  const observer = new QueryObserver(client, { queryKey: reportKey, staleTime: Infinity, queryFn: async () => { reads++; return { actual: 41 }; } });
  const unsubscribe = observer.subscribe(() => {});
  publishMonitoringChange(client, "org-a");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(reads, 1);
  assert.deepEqual(client.getQueryData(reportKey), { actual: 41 });
  assert.equal(client.getQueryState(["lex-execution", "org-a"])?.isInvalidated, true);
  assert.equal(client.getQueryState(["lex-intelligence", "org-b"])?.isInvalidated, false);
  assert.equal(client.getQueryState(["unrelated", "org-a"])?.isInvalidated, false);
  unsubscribe(); client.clear();
});
test("broadcast carries only tenant/event metadata and own-tab echo is distinguishable", () => {
  const originalChannel = globalThis.BroadcastChannel;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const messages: unknown[] = [];
  class Channel { postMessage(message: unknown) { messages.push(message); } close() {} }
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  globalThis.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;
  const client = new QueryClient();
  try {
    publishMonitoringChange(client, "org-a");
    assert.equal(messages.length, 1);
    const message = messages[0] as Record<string, unknown>;
    assert.deepEqual(Object.keys(message).sort(), ["organizationId", "origin", "type"]);
    assert.equal(isOwnMonitoringChange(message), true);
    assert.equal(isOwnMonitoringChange({ ...message, origin: "another-tab" }), false);
    assert.equal(isOwnMonitoringChange({ organizationId: "org-a" }), false);
  } finally {
    globalThis.BroadcastChannel = originalChannel;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    client.clear();
  }
});
