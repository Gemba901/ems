import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { PerformanceIntelligenceService } from "../services/leadership-excellence/performance-intelligence.service";
import { PlanningApiError } from "../services/leadership-excellence/performance-planning.service";
import { useAuthStore, type User } from "../store/auth.store";

const originalFetch = globalThis.fetch;
const user: User = {
  userId: "library-user",
  name: "Library User",
  email: null,
  phone: "",
  organizationId: "library-organization",
  organizationName: "Library organization",
  organizationUrl: null,
  organizationTimeZone: "UTC",
  roleId: 2,
  roleLevel: "MANAGEMENT" as User["roleLevel"],
  isAdminOrg: false,
  jobTitle: null,
  departmentId: null,
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  useAuthStore.getState().logout();
});

test("library reads and revisioned commands use the current authenticated session", async () => {
  useAuthStore.getState().setAuth(user, "current-token");
  const calls: { input: string; options: RequestInit }[] = [];
  globalThis.fetch = async (input, options) => {
    calls.push({ input: String(input), options: options || {} });
    return Response.json({ revision: calls.length, entries: [] });
  };
  const controller = new AbortController();
  await PerformanceIntelligenceService.getLibrary(
    "stale-token",
    controller.signal,
  );
  const command = {
    expectedRevision: 1,
    action: "SAVE_DRAFT" as const,
    payload: { name: "Waste per accepted unit", unit: "KES/unit" },
  };
  const result = await PerformanceIntelligenceService.libraryCommand(
    "stale-token",
    command,
    controller.signal,
  );
  assert.equal(result.revision, 2);
  assert.equal(
    calls[0].input,
    "/api/leadership-excellence/performance-intelligence/library",
  );
  assert.equal(
    calls[1].input,
    "/api/leadership-excellence/performance-intelligence/library/commands",
  );
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[1].options.body)), command);
  for (const { options } of calls) {
    assert.equal(
      new Headers(options.headers).get("Authorization"),
      "Bearer current-token",
    );
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.cache, "no-store");
    assert.equal(options.signal, controller.signal);
  }
});

test("a library conflict retains its status and issues so the editor can recover the held draft", async () => {
  globalThis.fetch = async () =>
    Response.json(
      { message: ["The library changed.", "Refresh before saving."] },
      { status: 409 },
    );
  await assert.rejects(
    PerformanceIntelligenceService.libraryCommand("token", {
      expectedRevision: 3,
      action: "APPROVE",
      definitionId: "kpi-1",
      payload: {},
    }),
    (error) =>
      error instanceof PlanningApiError &&
      error.status === 409 &&
      error.issues.join(" ") === "The library changed. Refresh before saving.",
  );
});

test("a non-JSON upstream error is never returned as a successful library response", async () => {
  globalThis.fetch = async () =>
    new Response("Service temporarily unavailable", { status: 503 });
  await assert.rejects(
    PerformanceIntelligenceService.getLibrary("token"),
    (error) =>
      error instanceof PlanningApiError &&
      error.status === 503 &&
      error.issues.length === 1 &&
      error.message.includes("Please try again"),
  );
});
