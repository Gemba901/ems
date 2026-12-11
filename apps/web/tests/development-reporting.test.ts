import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  isOwnDevelopmentChange,
  publishDevelopmentChange,
} from "../services/leadership-excellence/development-changes";
import {
  getApprovedReviewSources,
  getCoachingMetadataSources,
  getEffectivenessSources,
} from "../services/leadership-excellence/reviews-development.service";

test("Area06 mutations refresh the current report without invalidating another tenant or KPI records", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const key = ["lex-intelligence", "org-a", "viewer", "reports"];
  client.setQueryData(key, { acknowledgedReviews: 0 });
  client.setQueryData(["lex-intelligence", "org-b"], "other tenant");
  client.setQueryData(
    ["lex06-source", "org-a", "viewer", "review-1"],
    "old review",
  );
  client.setQueryData(["lex-execution", "org-a"], "unchanged KPI values");
  let reads = 0;
  const observer = new QueryObserver(client, {
    queryKey: key,
    staleTime: Infinity,
    queryFn: async () => {
      reads++;
      return { acknowledgedReviews: 1 };
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    publishDevelopmentChange(client, "org-a");
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(reads, 1);
    assert.deepEqual(client.getQueryData(key), { acknowledgedReviews: 1 });
    assert.equal(
      client.getQueryState(["lex06-source", "org-a", "viewer", "review-1"])
        ?.isInvalidated,
      true,
    );
    assert.equal(
      client.getQueryState(["lex-intelligence", "org-b"])?.isInvalidated,
      false,
    );
    assert.equal(
      client.getQueryState(["lex-execution", "org-a"])?.isInvalidated,
      false,
    );
  } finally {
    unsubscribe();
    client.clear();
  }
});

test("cross-tab notification has no review/coaching content and avoids an initiating-tab echo", () => {
  const originalChannel = globalThis.BroadcastChannel;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const messages: unknown[] = [];
  const channels: string[] = [];
  class Channel {
    constructor(name: string) {
      channels.push(name);
    }
    postMessage(message: unknown) {
      messages.push(message);
    }
    close() {}
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {},
  });
  globalThis.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;
  const client = new QueryClient();
  try {
    publishDevelopmentChange(client, "org-a");
    assert.deepEqual(channels, ["gemba-performance-development"]);
    const message = messages[0] as Record<string, unknown>;
    assert.deepEqual(Object.keys(message).sort(), [
      "organizationId",
      "origin",
      "type",
    ]);
    assert.equal(isOwnDevelopmentChange(message), true);
    assert.equal(
      isOwnDevelopmentChange({ ...message, origin: "another-tab" }),
      false,
    );
    assert.equal(isOwnDevelopmentChange(null), false);
  } finally {
    globalThis.BroadcastChannel = originalChannel;
    if (originalWindow)
      Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    client.clear();
  }
});

test("source links read only the three authenticated Area06 integration views with cancellation", async () => {
  const originalFetch = globalThis.fetch;
  const calls: { path: string; init?: RequestInit }[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ path: String(input), init });
    return Response.json([]);
  };
  try {
    const controller = new AbortController();
    await getApprovedReviewSources("report-token", controller.signal);
    await getCoachingMetadataSources("report-token", controller.signal);
    await getEffectivenessSources("report-token", controller.signal);
    assert.deepEqual(
      calls.map((c) => c.path),
      ["reviews", "coaching", "effectiveness"].map(
        (path) =>
          `/api/leadership-excellence/reviews-development/integration/${path}`,
      ),
    );
    for (const { init } of calls) {
      assert.equal(init?.method ?? "GET", "GET");
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer report-token",
      );
      assert.equal(init?.signal, controller.signal);
      assert.equal(init?.cache, "no-store");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
