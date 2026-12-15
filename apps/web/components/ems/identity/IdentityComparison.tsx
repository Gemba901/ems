import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { TenantImage } from "@/components/files/TenantImage";
import type { CorrectionField, IdentityPatch } from "@/services/ems-identity.service";
import { documentFlagLabel, identityFieldLabel, isDocumentFlag } from "./identity-fields";

const dateOnly = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function IdentityValue({ field, data }: { field: CorrectionField; data: IdentityPatch }) {
  if (isDocumentFlag(field)) return documentFlagLabel(field, data[field]);
  const value = data[field];
  if (value == null || value === "") return <span className="text-muted-foreground">Not recorded</span>;
  if (field === "avatarUrl") return <TenantImage src={value} alt="Profile photo" className="size-16 rounded object-cover" />;
  return field.endsWith("Date") ? dateOnly.format(new Date(value)) : value;
}

export function IdentityComparison({ field, before, children, reviewing = false }: {
  field: CorrectionField; before: IdentityPatch; children: ReactNode; reviewing?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <h4 className="text-body font-medium">{identityFieldLabel(field)}</h4>
      <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-4">
        <div className="min-w-0">
          <p className="mb-1 text-caption text-muted-foreground">{reviewing ? "At submission" : "Current"}</p>
          <div className="min-h-8 rounded-lg bg-muted px-3 py-1.5 text-body [overflow-wrap:anywhere]">
            <IdentityValue field={field} data={before} />
          </div>
        </div>
        <ArrowRight aria-hidden="true" className="mt-5 hidden size-4 text-muted-foreground sm:block" />
        <div className="min-w-0">
          <p className="mb-1 text-caption text-muted-foreground">{reviewing ? "Requested" : "New value"}</p>
          <div className="min-h-8 min-w-0 text-body [overflow-wrap:anywhere]">
            {reviewing ? <div className="py-1.5 font-medium">{children}</div> : children}
          </div>
        </div>
      </div>
    </div>
  );
}
