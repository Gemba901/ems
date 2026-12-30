import assert from "node:assert/strict";
import { test } from "node:test";
import { LEX_AREAS } from "../components/leadership-excellence/lex-navigation";
import { APPS, PILLARS, enabledApps, groupByPillar, searchApps } from "../components/dashboard/my-apps";

test("every app has a unique id and a known pillar", () => {
  assert.equal(new Set(APPS.map((a) => a.id)).size, APPS.length);
  for (const app of APPS) assert.ok(PILLARS.some((p) => p.code === app.pillar), app.id);
});

test("Leadership Excellence opens as its seven areas", () => {
  const lex = enabledApps(["LEADERSHIP_EXCELLENCE"]);
  assert.equal(lex.length, 7);
  assert.deepEqual(
    lex.map((a) => [a.id, a.label, a.href]),
    LEX_AREAS.map((area) => [`lex-${area.id}`, area.label, area.href]),
  );
});

test("only enabled modules show, and every pillar is listed", () => {
  const groups = groupByPillar(enabledApps(["EMS", "WORK"]));
  assert.deepEqual(groups.map((g) => g.code), PILLARS.map((p) => p.code));
  assert.deepEqual(groups.find((g) => g.code === "PEX")?.apps.map((a) => a.id), ["ems"]);
  assert.deepEqual(groups.find((g) => g.code === "OPX")?.apps.map((a) => a.id), ["work"]);
  assert.equal(groups.find((g) => g.code === "LEX")?.apps.length, 0);
});

test("search matches name, description and pillar, ignoring case", () => {
  const ids = (q: string) => searchApps(APPS, q).map((a) => a.id);
  assert.deepEqual(ids("  LEAVE "), ["leave"]);
  assert.ok(ids("people").includes("sims"));
  assert.deepEqual(ids("audits findings"), ["five-s"]);
  assert.equal(searchApps(APPS, "").length, APPS.length);
});

