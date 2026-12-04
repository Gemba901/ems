"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { approvedPlanningSource } from "@/services/leadership-excellence/source-navigation";
import { usePlanning } from "./PlanningProvider";
import { planningToday } from "./PlanningLinks";
import { setPlanningUrl } from "./PlanningUrlState";
import { Modal } from "./PlanningUi";

export function PlanningApprovedSource({ cycle }: { cycle: string }) {
  const { data } = usePlanning();
  const search = useSearchParams();
  const kind = search.get("source");
  if (!kind) return null;
  const source = approvedPlanningSource(data, {
    kind, cycle, documentId: search.get("document") || "", itemId: search.get("item") || "",
    version: Number(search.get("version")),
  }, planningToday(data.references.timeZone));
  const close = () => setPlanningUrl({ source: null, document: null, item: null, version: null });
  if (!source) return <Modal title="Approved source unavailable" onClose={close}>
    <p>This approved version is not available for your selected planning period or access permissions.</p>
  </Modal>;
  const { document, snapshot, item } = source;
  const owner = data.references.people.find((person) => person.id === item.ownerId)?.name || "Not assigned";
  const params = new URLSearchParams({ cycle, document: document.id, item: item.id, version: String(snapshot.version) });
  return <Modal wide title={`Approved ${kind}`} description={`${item.code} · v${snapshot.version} · ${cycle}`} onClose={close}>
    <div className="space-y-5">
      <h3 className="text-lg font-semibold">{item.title}</h3>
      {"meaning" in item && item.meaning && <p className="whitespace-pre-wrap text-sm">{item.meaning}</p>}
      <dl className="grid gap-4 rounded-lg bg-muted p-4 text-sm sm:grid-cols-2">
        {[["Accountable owner", owner], ["Approved target", `${item.target ?? "Not set"} ${item.unit || ""}`],
          ["Start", item.startDate || "Not set"], ["Deadline", item.endDate || "Not set"],
          ["Approved", snapshot.approvedAt], ["Effective from", snapshot.effectiveDate]].map(([label, value]) =>
          <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}
      </dl>
      <p className="text-sm"><strong>Measure:</strong> {item.measure || "Not recorded"}</p>
      {item.definition && <p className="whitespace-pre-wrap text-sm"><strong>Measurement definition:</strong> {item.definition}</p>}
      <p className="text-sm text-muted-foreground">This is the approved source version used in the report. Later draft edits do not change this snapshot.</p>
      <Link className="inline-block text-sm text-primary underline" href={`/leadership-excellence/performance-planning/results?${params}`}>Open source measurements and reviews</Link>
    </div>
  </Modal>;
}
