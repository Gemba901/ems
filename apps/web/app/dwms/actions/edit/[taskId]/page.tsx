"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { LoadingState } from "@/components/patterns/LoadingState";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/auth.store";
import {
  DwmsService,
  getDwmsErrorMessage,
  type DwmsAssignedTaskForEdit,
} from "@/services/dwms.service";
import CreateTaskAction from "../../../components/actions/CreateTaskAction";

export default function EditAssignedTaskPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<LoadingState label="Loading task…" />}>
        <EditAssignedTaskContent />
      </Suspense>
    </ProtectedRoute>
  );
}

// Only go back to a DWMS page, so the link can't send someone off the app
function safeReturnTo(value: string | null) {
  return value && value.startsWith("/dwms/") && !value.startsWith("//")
    ? value
    : undefined;
}

function EditAssignedTaskContent() {
  const params = useParams<{ taskId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const taskId = params.taskId;
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const [task, setTask] = useState<DwmsAssignedTaskForEdit | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = useAuthStore.getState().accessToken ?? "";
      setTask(await DwmsService.getAssignedTaskForEdit(token, taskId));
    } catch (loadError: unknown) {
      setError(getDwmsErrorMessage(loadError, "Failed to load the task"));
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (taskId) void load();
  }, [taskId, load]);

  return (
    <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-5 px-4 pb-10 pt-6 sm:space-y-6 sm:px-6 sm:pt-8 lg:px-8">
      <Button
        variant="outline"
        type="button"
        onClick={() => router.back()}
        className="inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-foreground shadow-sm"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Button>

      {loading ? (
        <LoadingState label="Loading task…" />
      ) : error || !task ? (
        <ErrorState
          title="Unable to open this task"
          description={error ?? "The task was not found."}
          onRetry={() => void load()}
        />
      ) : !task.canEdit ? (
        <EmptyState
          title="This task can't be edited"
          description={task.lockedReason ?? undefined}
        />
      ) : (
        <CreateTaskAction editTask={task} returnTo={returnTo} />
      )}
    </div>
  );
}
