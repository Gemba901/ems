"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { isOwnMonitoringChange } from "@/services/leadership-excellence/monitoring-changes";
import {
  ExecutionApiError,
  ExecutionService,
  type ExecutionCommand,
  type ExecutionView,
} from "@/services/leadership-excellence/execution.service";
import { Button, card } from "../performance-planning/PlanningUi";
import { Button as UiButton } from "@/components/ui/button";
import { discardChanges, useConfirm } from "@/components/patterns/ConfirmProvider";

const LEAVE_WITH_UNSAVED = discardChanges(
  "You have unsaved entries. Leave without saving them?",
  "Leave",
);

interface ContextValue {
  data: ExecutionView;
  busy: boolean;
  run: (
    action: ExecutionCommand["action"],
    payload: Record<string, unknown>,
    revision?: number,
  ) => Promise<ExecutionView>;
  refresh: () => Promise<ExecutionView | undefined>;
  setUnsaved: (value: boolean) => void;
  confirmNavigation: () => Promise<boolean>;
}
const Context = createContext<ContextValue | null>(null);
export function useExecution() {
  const context = useContext(Context);
  if (!context) throw new Error("ExecutionProvider is required.");
  return context;
}

export function ExecutionProvider({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const key = useMemo(
    () => [
      "lex-execution",
      user?.organizationId,
      user?.userId,
      user?.roleLevel,
    ],
    [user?.organizationId, user?.userId, user?.roleLevel],
  );
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const unsaved = useRef(false);
  const confirm = useConfirm();
  const router = useRouter();
  const confirmNavigation = async () =>
    !unsaved.current || confirm(LEAVE_WITH_UNSAVED);
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (
        !unsaved.current ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const link = event.target.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === "_blank" ||
        link.hasAttribute("download") ||
        link.href === window.location.href
      )
        return;
      // The in-app dialog can't block the click like window.confirm did, so
      // stop it now and follow the link ourselves once the person agrees.
      event.preventDefault();
      event.stopPropagation();
      const href = link.href;
      void confirm(LEAVE_WITH_UNSAVED).then((leave) => {
        if (!leave) return;
        const url = new URL(href);
        if (url.origin === window.location.origin)
          router.push(url.pathname + url.search + url.hash);
        else window.location.assign(href);
      });
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, [confirm, router]);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => ExecutionService.getWorkspace(token!, signal),
    enabled: !!token,
    staleTime: 0,
    refetchInterval: busy ? false : 15_000,
    refetchOnWindowFocus: true,
    retry: (count, error) =>
      !(
        error instanceof ExecutionApiError && [401, 403].includes(error.status)
      ) && count < 2,
  });
  useEffect(() => {
    if (!user?.organizationId || typeof BroadcastChannel === "undefined")
      return;
    const channels = [
      "gemba-performance-planning",
      "gemba-performance-execution",
    ].map((name) => {
      const channel = new BroadcastChannel(name);
      channel.onmessage = (event) => {
        if (event.data?.organizationId === user.organizationId && !isOwnMonitoringChange(event.data))
          void queryClient.invalidateQueries({ queryKey: key, exact: true });
      };
      return channel;
    });
    return () => channels.forEach((channel) => channel.close());
  }, [key, queryClient, user?.organizationId]);

  async function run(
    action: ExecutionCommand["action"],
    payload: Record<string, unknown>,
    revision?: number,
  ) {
    if (!token || !query.data || saving.current)
      throw new Error("Wait for the current request to finish.");
    saving.current = true;
    setBusy(true);
    try {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      const result = await ExecutionService.command(token, {
        action,
        payload,
        expectedRevision: revision ?? query.data.revision,
      });
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      queryClient.setQueryData(key, result);
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("gemba-performance-execution");
        channel.postMessage({
          type: "workspace-changed",
          organizationId: user?.organizationId,
        });
        channel.close();
      }
      return result;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  if (query.isPending)
    return (
      <div
        role="status"
        className="flex min-h-64 items-center justify-center gap-3 text-muted-foreground"
      >
        <Loader2 size={20} className="animate-spin" />
        Loading your approved work…
      </div>
    );
  const denied =
    query.error instanceof ExecutionApiError &&
    [401, 403].includes(query.error.status);
  if (!query.data || denied)
    return (
      <section className={card}>
        <h1 className="text-xl font-semibold">Performance execution</h1>
        <p role="alert" className="my-4 whitespace-pre-line text-danger">
          {query.error?.message || "Your workspace could not be loaded."}
        </p>
        <Button onClick={() => void query.refetch()} variant="outline">
          <RefreshCw size={16} />
          Try again
        </Button>
      </section>
    );
  return (
    <Context.Provider
      key={key.join(":")}
      value={{
        data: query.data,
        busy,
        run,
        refresh: async () => (await query.refetch()).data,
        setUnsaved: (value) => {
          unsaved.current = value;
        },
        confirmNavigation,
      }}
    >
      {query.isError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-warning/30 bg-warning-subtle p-3 text-sm text-warning"
        >
          Could not refresh the workspace. Your entries are still here.{" "}
          <UiButton variant="ghost" className="underline h-auto whitespace-normal" onClick={() => void query.refetch()}>
            Retry
          </UiButton>
        </p>
      )}
      {children}
    </Context.Provider>
  );
}
