"use client";

import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/patterns/SectionCard";
import { Badge } from "@/components/ui/badge";
import { useAuthStore } from "@/store/auth.store";
import { EmsLifecycleService, type TeamMember } from "@/services/ems-lifecycle.service";

const RELATION: Record<TeamMember["relation"], string> = { MANAGER: "Your manager", TEAMMATE: "Teammate", REPORT: "Reports to you" };
const ORDER: TeamMember["relation"][] = ["MANAGER", "TEAMMATE", "REPORT"];

/** Your manager, the people who share your manager, and your own reports; current staff, work email only. */
export function MyTeam() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const mine = useQuery({ queryKey: ["ems-lifecycle-me"], queryFn: () => EmsLifecycleService.mine(accessToken!), enabled: !!accessToken });
  const team = [...(mine.data?.team ?? [])].sort((a, b) => ORDER.indexOf(a.relation) - ORDER.indexOf(b.relation));
  if (mine.isLoading || mine.error) return null;
  return (
    <SectionCard title="My team" description="Your manager, the people who share your manager, and anyone who reports to you.">
      {team.length ? (
        <ul className="divide-y divide-border">
          {team.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <span className="min-w-0">
                <span className="font-medium">{person.name}</span>
                <span className="block text-caption text-muted-foreground">
                  {[person.jobTitle, person.department].filter(Boolean).join(" · ")}
                  {person.workEmail && <> · <a className="text-primary underline-offset-4 hover:underline" href={`mailto:${person.workEmail}`}>{person.workEmail}</a></>}
                </span>
              </span>
              <Badge variant={person.relation === "MANAGER" ? "info" : "neutral"}>{RELATION[person.relation]}</Badge>
            </li>
          ))}
        </ul>
      ) : <p className="text-body text-muted-foreground">No manager or teammates are recorded for you yet. HR sets this in your record.</p>}
    </SectionCard>
  );
}
