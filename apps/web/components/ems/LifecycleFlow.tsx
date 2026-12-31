"use client";

import { useId, useState } from "react";
import { ChevronDown, CircleCheck, CircleDashed, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FLOW_STATUS_LABELS, MODULE_FLOWS, type FlowLink, type FlowStatus } from "./lifecycle-flows";

const ICONS: Record<FlowStatus, typeof CircleCheck> = { live: CircleCheck, recommended: Star, planned: CircleDashed };
const TONES: Record<FlowStatus, string> = { live: "text-success", recommended: "text-warning", planned: "text-muted-foreground" };

function FlowMark({ status }: { status: FlowStatus }) {
  const Icon = ICONS[status];
  return <Icon aria-label={FLOW_STATUS_LABELS[status]} className={`mt-0.5 size-3.5 shrink-0 ${TONES[status]}`} />;
}

function FlowList({ title, links }: { title: string; links: FlowLink[] }) {
  return (
    <div className="min-w-0">
      <p className="text-caption font-semibold text-muted-foreground">{title}</p>
      <ul className="mt-1 space-y-1">
        {links.map((link) => (
          <li key={link.label} className={`flex items-start gap-1.5 text-caption ${link.status === "planned" ? "text-muted-foreground" : "text-foreground"}`}>
            <FlowMark status={link.status} />
            <span>{link.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A card's "Data flow" arrow: where the module gets its information and who it shares it with, folded by default. */
export function LifecycleFlow({ slug, title }: { slug: string; title: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const flow = MODULE_FLOWS[slug];
  if (!flow) return null;
  return (
    <div className="border-t border-border pt-2">
      <Button variant="ghost" size="xs" type="button" aria-expanded={open} aria-controls={id} aria-label={`${title}: data flow`}
        onClick={() => setOpen((value) => !value)} className="-ml-2 text-muted-foreground">
        <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
        Data flow
      </Button>
      {open && (
        <div id={id} className="mt-2 grid gap-3">
          <FlowList title="Gets its information from" links={flow.from} />
          <FlowList title="Shares it with" links={flow.to} />
        </div>
      )}
    </div>
  );
}

/** The key to the marks, once above the cards. */
export function FlowLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
      <span>Data flow:</span>
      {(Object.keys(FLOW_STATUS_LABELS) as FlowStatus[]).map((status) => (
        <span key={status} className="inline-flex items-center gap-1"><FlowMark status={status} />{FLOW_STATUS_LABELS[status]}</span>
      ))}
    </p>
  );
}
