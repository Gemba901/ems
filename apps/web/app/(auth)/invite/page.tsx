"use client";

import AccountLinkInvitation from "@/components/auth/AccountLinkInvitation";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, AlertCircle, CheckCircle2, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewPasswordForm } from "@/components/auth/NewPasswordForm";

type Lookup = { valid: true; organizationName: string; name: string; employeeCode: string | null } | { valid: false; message: string };

/** Calls the public invitation routes on this company address (the web proxy adds the company context). */
async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/ems/invitations/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(Array.isArray(data?.message) ? data.message.join(" ") : data?.message || "Something went wrong. Try again.");
  return data as T;
}

/** Accept an account invitation: confirm it's you (name, code, company), then create a password. */
function InviteForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { alreadyHadPassword: boolean }>(null);

  useEffect(() => {
    if (!token) { setLookup({ valid: false, message: "This invitation link is missing or incomplete." }); return; }
    post<Lookup>("lookup", { token }).then(setLookup).catch(e => setLookupError(e.message));
  }, [token]);

  const submit = async (password: string) => {
    if (loading) return;
    setLoading(true); setError(null);
    try { setDone(await post<{ alreadyHadPassword: boolean }>("accept", { token, newPassword: password })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not create your password."); }
    finally { setLoading(false); }
  };

  const card = "w-full sm:w-105 mx-auto p-8 bg-card rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-border";
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-8 sm:p-6 font-sans bg-auth-backdrop">
      <div className={card}>
        {done ? (
          <div className="flex flex-col items-center text-center">
            <div className="h-12 w-12 bg-success-subtle text-success rounded-full flex items-center justify-center mb-6"><CheckCircle2 className="h-6 w-6" /></div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground mb-2">{done.alreadyHadPassword ? "You already have a password" : "Password created"}</h1>
            <p className="text-sm text-muted-foreground leading-relaxed mb-8">{done.alreadyHadPassword
              ? "Your account already had a password, so it wasn't changed. Sign in with it, or use Forgot password."
              : "You can now sign in with your phone number, email or employee code and this password."}</p>
            <Button variant="default" onClick={() => router.push("/login")} className="w-full py-3.5 rounded-lg text-sm font-medium h-auto whitespace-normal">Continue to sign in</Button>
          </div>
        ) : lookupError ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-danger"><AlertCircle className="h-4 w-4" /> {lookupError}</p>
        ) : !lookup ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking your invitation…</p>
        ) : !lookup.valid ? (
          <div className="flex flex-col items-center text-center">
            <div className="h-12 w-12 bg-danger-subtle text-danger rounded-full flex items-center justify-center mb-6"><AlertCircle className="h-6 w-6" /></div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground mb-2">Link not valid</h1>
            <p className="text-sm text-muted-foreground leading-relaxed">{lookup.message}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center mb-6 text-center">
              <div className="h-12 w-12 bg-primary rounded-xl flex items-center justify-center mb-5"><UserCheck className="h-5 w-5 text-warning" /></div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Set up your account</h1>
              <p className="mt-1 text-sm text-muted-foreground">{lookup.organizationName}</p>
            </div>
            {/* Confirm it's really you before creating a password. */}
            <dl className="mb-6 grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted p-3 text-sm">
              <div><dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Name</dt><dd className="font-medium text-foreground">{lookup.name}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Employee code</dt><dd className="font-mono font-medium text-foreground">{lookup.employeeCode ?? "—"}</dd></div>
            </dl>
            <p className="mb-5 text-xs text-muted-foreground">Not you? Don't continue: tell your HR team this link reached the wrong person.</p>
            <NewPasswordForm onSubmit={submit} submitLabel="Create password" submitting={loading}
              error={error} onEdit={() => setError(null)} />
          </>
        )}
      </div>
    </main>
  );
}

function InvitationEntry() {
  const [accountToken, setAccountToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("account-link");
    if (token) {
      setAccountToken(token);
      // Keep the secret in memory, out of referrers and subsequent browser history entries.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setReady(true);
  }, []);
  if (!ready) return <p role="status">Loading invitation…</p>;
  return accountToken ? <AccountLinkInvitation token={accountToken} /> : <InviteForm />;
}

export default function InvitePage() {
  return <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-primary text-sm text-muted-foreground">Loading…</div>}><InvitationEntry /></Suspense>;
}
