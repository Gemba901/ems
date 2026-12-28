"use client";

import { Compass, Route } from "lucide-react";
import type { CoreValue, PillarWeights, TextField } from "@/services/leadership-excellence/strategic-direction.service";
import { PillarGrid } from "./PillarsSection";
import { EYEBROW } from "./ui";

export type DirectionContent = Record<TextField, string> & {
  values: CoreValue[];
  pillarWeights: PillarWeights;
};

/** Element ids for the reading page, so the sidebar's "On this page" links land on each block. */
export interface ReadAnchors {
  organisation: string;
  vision: string;
  mission: string;
  values: string;
}

const Empty = () => <span className="text-muted-foreground italic">Not yet entered</span>;
const text = (value: string) => (value.trim() ? value : <Empty />);

/** Vision or mission: the statement large, with the reasoning underneath. */
function Statement({
  id,
  icon: Icon,
  heading,
  statement,
  why,
}: {
  id?: string;
  icon: typeof Compass;
  heading: string;
  statement: string;
  why: { label: string; text: string };
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <h3 className={EYEBROW}>{heading}</h3>
      </div>
      <p className="text-lg leading-relaxed font-medium whitespace-pre-line text-foreground">{text(statement)}</p>
      <div className="mt-auto border-t border-border pt-3">
        <div className="text-xs font-semibold text-secondary-foreground">{why.label}</div>
        <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{text(why.text)}</p>
      </div>
    </section>
  );
}

/** Reading page for the company direction: the approved version, or a draft preview (01.03). */
export function DirectionReadView({
  content,
  eyebrow,
  summary,
  anchors,
  showPillars,
}: {
  content: DirectionContent;
  eyebrow: string;
  summary?: React.ReactNode;
  anchors?: ReadAnchors;
  showPillars?: boolean;
}) {
  const values = content.values.filter((v) => v.name.trim() || v.why.trim());
  return (
    <article className="space-y-5">
      <header
        id={anchors?.organisation}
        className="scroll-mt-24 space-y-5 rounded-xl border border-border bg-card p-5 sm:p-8"
      >
        <div className="space-y-1">
          <div className={EYEBROW}>{eyebrow}</div>
          <h2 className="text-2xl font-semibold text-foreground sm:text-3xl">{text(content.company)}</h2>
          {content.business.trim() && <p className="text-sm text-muted-foreground">{content.business}</p>}
        </div>
        <section className="space-y-1 border-l-4 border-primary pl-4">
          <h3 className={EYEBROW}>Purpose: Why we exist</h3>
          <p className="text-base leading-relaxed whitespace-pre-line text-foreground sm:text-lg">
            {text(content.purpose)}
          </p>
        </section>
        {summary && <p className="text-xs text-muted-foreground">{summary}</p>}
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <Statement
          id={anchors?.vision}
          icon={Compass}
          heading="Vision: Our North Star"
          statement={content.vision}
          why={{ label: "Why this vision?", text: content.visionWhy }}
        />
        <Statement
          id={anchors?.mission}
          icon={Route}
          heading="Mission: Our Path"
          statement={content.mission}
          why={{ label: "Why this mission?", text: content.missionWhy }}
        />
      </div>

      <section
        id={anchors?.values}
        className="scroll-mt-24 space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6"
      >
        <h3 className={EYEBROW}>Core values: How we work</h3>
        {values.length === 0 ? (
          <p className="text-sm text-muted-foreground">No values entered yet.</p>
        ) : (
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {values.map((v, i) => (
              <li key={v.id} className="flex gap-3 rounded-lg bg-muted p-4">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-foreground">{v.name.trim() || <Empty />}</div>
                  {v.why.trim() && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{v.why}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {showPillars && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6">
          <h3 className={EYEBROW}>Our six excellence pillars</h3>
          <PillarGrid weights={content.pillarWeights} />
        </section>
      )}
    </article>
  );
}
