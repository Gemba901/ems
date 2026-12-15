/**
 * Plain helpers for showing a person's record across the employee life cycle: who fills a missing detail,
 * where each onboarding detail came from, and which modules count. No React, so they can be tested.
 */
import { LIFECYCLE_MODULES } from "./lifecycle-modules";
import type { DetailOrigin, LifecycleCompletion, LifecycleOwner, ModuleCompletion, OriginDetail } from "@/services/ems-lifecycle.service";

/** Whose view this is: the person themselves, or HR looking at someone's record. */
export type RecordViewer = "self" | "hr";

const OWNER_NAMES: Record<LifecycleOwner, string> = { EMPLOYEE: "Employee", HR: "HR", HOD: "HOD", MANAGER: "Manager" };

/**
 * Staff can't change their own details in BEES yet (self-service with HR approval is Phase 2), so until then a
 * detail the workbook gives to the employee is one they ask HR to add. Turn on when self-service is live.
 */
export const SELF_SERVICE_LIVE = false;

/**
 * Who fills a detail, in the viewer's words. HR sees the workbook's action owners; the person sees who can change it
 * today ("HR" until self-service is live, then "You" / "You or HR").
 */
export function ownerLabel(owners: readonly LifecycleOwner[], viewer: RecordViewer, selfService = SELF_SERVICE_LIVE): string {
  if (viewer === "hr") return owners.map((owner) => OWNER_NAMES[owner]).join(" / ") || "HR";
  if (owners.includes("EMPLOYEE") && selfService) return owners.includes("HR") ? "You or HR" : "You";
  if (owners.includes("HR")) return "HR";
  if (owners.includes("MANAGER") || owners.includes("HOD")) return "Your manager";
  return "HR";
}

export const ORIGIN_ORDER: readonly DetailOrigin[] = ["MISSING", "CHANGED", "ADDED", "FROM_SETUP"];

export function originHeading(origin: DetailOrigin, viewer: RecordViewer): string {
  switch (origin) {
    case "FROM_SETUP": return viewer === "self" ? "From HR when your record was set up" : "From the import";
    case "CHANGED": return "Changed since setup";
    case "ADDED": return viewer === "self" ? "Added since setup" : "Added since (not in the import)";
    case "MISSING": return "Still missing";
  }
}

/** Onboarding details grouped by where they came from, most actionable first; empty groups left out. */
export function originGroups(details: readonly OriginDetail[]) {
  return ORIGIN_ORDER
    .map((origin) => ({ origin, details: details.filter((detail) => detail.origin === origin) }))
    .filter((group) => group.details.length > 0);
}

export interface ModuleRow extends ModuleCompletion { title: string; shortTitle: string }

/** Modules that count towards completion, with their life-cycle titles, in workbook order. */
export function moduleRows(completion: Pick<LifecycleCompletion, "modules">): ModuleRow[] {
  return completion.modules.map((module) => {
    const stage = LIFECYCLE_MODULES.find((entry) => entry.slug === module.slug);
    return { ...module, title: stage?.title ?? module.slug, shortTitle: stage?.shortTitle ?? module.slug };
  });
}

/** Life-cycle modules that hold nothing in BEES yet (so they don't count), for a short "not counted" note. */
export function uncountedModules(completion: Pick<LifecycleCompletion, "modules">) {
  const counted = new Set(completion.modules.map((module) => module.slug));
  return LIFECYCLE_MODULES.filter((stage) => !counted.has(stage.slug));
}

/** The kit badge tone for a completion percentage. */
export function completionTone(percent: number): "success" | "info" | "warning" | "danger" {
  if (percent >= 97) return "success";
  if (percent >= 90) return "info";
  if (percent >= 75) return "warning";
  return "danger";
}

export const longDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** "Set up by HR on 12 Nov 2026": staff only ever see the date, never which import or who. */
export function setupSentence(setup: { setUpOn: string; fromImport: boolean }): string {
  return setup.fromImport ? `Your record was set up by HR on ${longDate(setup.setUpOn)}.` : `Your record was added to BEES on ${longDate(setup.setUpOn)}.`;
}

/** A card's short line: "10 details missing · Personal email, Work mobile, Current address +7 more". */
export function missingSummary(gaps: readonly { label: string }[], shown = 3) {
  if (!gaps.length) return null;
  const names = gaps.slice(0, shown).map((gap) => gap.label).join(", ");
  const more = gaps.length > shown ? ` +${gaps.length - shown} more` : "";
  return `${gaps.length} ${gaps.length === 1 ? "detail" : "details"} missing · ${names}${more}`;
}

/** The person's own headline under their score: how much is filled, and any detail needed from the start. */
export function myRecordSentence(completion: Pick<LifecycleCompletion, "overall" | "requiredMissing">) {
  const required = completion.requiredMissing;
  const head = `${completion.overall}% of your record is filled in.`;
  if (!required.length) return { head, required: null };
  const list = required.map((gap) => `${gap.label} (${ownerLabel(gap.owners, "self")})`).join(", ");
  return { head, required: required.length === 1 ? `One detail needed from the start is missing: ${list}.` : `${required.length} details needed from the start are missing: ${list}.` };
}
