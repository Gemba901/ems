"use client";

import { useState } from "react";
import type { DirectionProblem } from "@/services/leadership-excellence/strategic-direction.service";
import { useAuthStore } from "@/store/auth.store";
import { DIRECTION_ADMINS, DIRECTION_EDITORS } from "@/components/leadership-excellence/strategic-direction/roles";
import {
  useApprovedDirection,
  useDirectionActions,
  useDirectionDraft,
} from "@/hooks/leadership-excellence/useStrategicDirection";
import { CompanyDirectionEditor } from "@/components/leadership-excellence/strategic-direction/CompanyDirectionEditor";
import { DirectionReadView } from "@/components/leadership-excellence/strategic-direction/DirectionReadView";
import { PillarsSection } from "@/components/leadership-excellence/strategic-direction/PillarsSection";
import {
  EDITOR_SECTIONS,
  READER_SECTIONS,
  useSectionSpy,
} from "@/components/leadership-excellence/strategic-direction/useSectionSpy";
import {
  ConfirmDialog,
  DIRECTION_THEME,
  DirectionStatusBadge,
  EYEBROW,
  formatDate,
} from "@/components/leadership-excellence/strategic-direction/ui";
import { joinNames } from "@/components/leadership-excellence/strategic-direction/approvals";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast.context";

// Element ids for the read view, matching the editor's section ids.
const READ_ANCHORS = {
  organisation: "organisation",
  vision: "vision-section",
  mission: "mission-section",
  values: "values-section",
};

function Heading({
  title,
  intro,
  badge,
  action,
}: {
  title: string;
  intro: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <div className={EYEBROW}>Strategic Direction</div>
        <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </div>
      {(badge || action) && (
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          {action}
        </div>
      )}
    </div>
  );
}

const Message = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">{children}</p>
);

function EmployeeView() {
  const approved = useApprovedDirection();
  useSectionSpy(READER_SECTIONS, approved.status);
  return (
    <div className="space-y-6">
      <Heading
        title="Our company direction."
        intro="Read the current approved wording. Drafts and revisions are not published until they are approved."
      />
      {approved.isPending ? (
        <Message>Loading…</Message>
      ) : approved.isError ? (
        <Message>Could not load the company direction. {(approved.error as Error).message}</Message>
      ) : approved.data ? (
        <DirectionReadView
          content={approved.data}
          eyebrow={`Approved company direction · Version ${approved.data.version}`}
          summary={`Approved · ${formatDate(approved.data.approvedAt)}.`}
          anchors={READ_ANCHORS}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-base font-semibold">No approved company direction yet</h2>
          <p className="text-sm text-muted-foreground">
            Management is preparing the direction. Its approved version will appear here once it is approved.
          </p>
        </div>
      )}
      <PillarsSection weights={approved.data?.pillarWeights} guidance={false} />
    </div>
  );
}

function EditorView({ canManageApprovers }: { canManageApprovers: boolean }) {
  const draft = useDirectionDraft();
  const actions = useDirectionActions();
  const [problems, setProblems] = useState<DirectionProblem[]>([]);
  const [revising, setRevising] = useState(false);
  const { toast } = useToast();
  useSectionSpy(EDITOR_SECTIONS, draft.status);
  const live = draft.data?.approved;
  const locked = draft.data?.status === "APPROVED";

  async function startRevision(reason: string) {
    try {
      await actions.startRevision.mutateAsync(reason);
      setRevising(false);
      toast("Revision started.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Something went wrong.", "error");
    }
  }

  return (
    <div className="space-y-6">
      <Heading
        title={locked ? "Our company direction." : "Write your company direction."}
        intro={
          locked && live
            ? `Approved ${formatDate(live.approvedAt)}${live.approvedByNames.length ? ` by ${joinNames(live.approvedByNames)}` : ""}.`
            : "Enter your purpose, vision, mission and values below. You can save your work at any stage."
        }
        badge={
          draft.data && <DirectionStatusBadge status={draft.data.status} hasApproved={!!live} version={live?.version} />
        }
        action={
          locked && (
            <Button variant="outline" onClick={() => setRevising(true)} disabled={actions.startRevision.isPending}>
              Create revision
            </Button>
          )
        }
      />
      <ConfirmDialog
        open={revising}
        title="Create revision"
        message="This opens an editable copy of the approved wording. Employees keep seeing the approved version until the revision is approved."
        confirmLabel="Create revision"
        reasonLabel="Reason for the change"
        reasonPlaceholder="Briefly explain why this revision is needed."
        pending={actions.startRevision.isPending}
        onClose={() => setRevising(false)}
        onConfirm={(reason) => void startRevision(reason)}
      />
      {draft.isPending ? (
        <Message>Loading…</Message>
      ) : draft.isError ? (
        <Message>Could not load the draft. {(draft.error as Error).message}</Message>
      ) : (
        // Remount from the server copy after every successful change.
        <CompanyDirectionEditor
          key={`${draft.data.id ?? "new"}-${draft.data.updatedAt ?? ""}-${draft.data.status}`}
          draft={draft.data}
          canManageApprovers={canManageApprovers}
          actions={actions}
          problems={problems}
          setProblems={setProblems}
        />
      )}
    </div>
  );
}

/** Strategic Direction: one scrollable page: 01.01 direction, 01.02 pillars, 01.03 review. */
export default function StrategicDirectionPage() {
  const role = useAuthStore((s) => s.user?.roleLevel);
  if (!role) return null;
  return (
    <div className={DIRECTION_THEME}>
      {DIRECTION_EDITORS.includes(role) ? (
        <EditorView canManageApprovers={DIRECTION_ADMINS.includes(role)} />
      ) : (
        <EmployeeView />
      )}
    </div>
  );
}
