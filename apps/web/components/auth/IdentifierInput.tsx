"use client";

import { useId, useState } from "react";
import { Hash, Mail, Phone } from "lucide-react";
import { COUNTRY_CODES } from "@/lib/countries";
import {
  buildPhoneIdentifier,
  resolveIdentifier,
  type IdentifierMode,
  type ResolvedIdentifier,
} from "@/lib/auth/identifier";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const DEFAULT_COUNTRY_CODE = "254";

const MODE_COPY: Record<IdentifierMode, { label: string; placeholder: string }> = {
  code: { label: "Employee code", placeholder: "e.g. EMP-0412" },
  phone: { label: "Phone number", placeholder: "e.g. 712 345 678" },
  email: { label: "Email address", placeholder: "e.g. jane@company.com" },
};

interface IdentifierInputProps {
  /**
   * Called whenever the method, the country code or the text changes. Until the
   * first call, treat the value as an empty employee code.
   */
  onChange: (result: ResolvedIdentifier) => void;
  /** Shows the error border. The parent renders the message itself. */
  invalid?: boolean;
  /** Id of the parent's error message, linked to the input for screen readers. */
  describedBy?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

/**
 * Sign-in method tabs plus one input: employee code, phone number (with a
 * country code) or email. Reports the value the API expects; it makes no
 * requests itself.
 */
export function IdentifierInput({
  onChange,
  invalid = false,
  describedBy,
  autoFocus,
  disabled,
}: IdentifierInputProps) {
  const inputId = useId();
  const [mode, setMode] = useState<IdentifierMode>("code");
  const [raw, setRaw] = useState("");
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);

  const report = (nextMode: IdentifierMode, nextRaw: string, nextCode: string) =>
    onChange(resolveIdentifier(nextMode, nextRaw, nextCode));

  const switchMode = (next: IdentifierMode) => {
    setMode(next);
    setRaw("");
    report(next, "", countryCode);
  };

  const copy = MODE_COPY[mode];

  return (
    <div className="space-y-4">
      <Tabs value={mode} onValueChange={(value) => switchMode(value as IdentifierMode)}>
        <TabsList aria-label="Sign in with" className="w-full border border-border bg-muted p-1 group-data-horizontal/tabs:h-11">
          <TabsTrigger value="code" disabled={disabled} className="px-2.5 data-active:text-primary">
            <Hash className="size-3.5" aria-hidden="true" />
            Employee code
          </TabsTrigger>
          <TabsTrigger value="phone" disabled={disabled} className="px-2.5 data-active:text-primary">
            <Phone className="size-3.5" aria-hidden="true" />
            Phone
          </TabsTrigger>
          <TabsTrigger value="email" disabled={disabled} className="px-2.5 data-active:text-primary">
            <Mail className="size-3.5" aria-hidden="true" />
            Email
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-1.5">
        <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
          {copy.label}
        </label>

        {/* One border and one 1px focus ring for the whole field, country code included. */}
        <div
          className={`flex h-11 rounded-lg border bg-card transition-colors focus-within:ring-1 ${
            invalid
              ? "border-danger/50 focus-within:border-danger focus-within:ring-danger/30"
              : "border-border focus-within:border-ring focus-within:ring-ring/30"
          }`}
        >
          {mode === "phone" && (
            <NativeSelect
              aria-label="Country code"
              value={countryCode}
              disabled={disabled}
              onChange={(e) => {
                setCountryCode(e.target.value);
                report(mode, raw, e.target.value);
              }}
              className="h-full shrink-0 rounded-none rounded-l-[calc(var(--radius-lg)-1px)] border-0 border-r border-border bg-muted px-2 text-sm focus-visible:ring-0"
            >
              {COUNTRY_CODES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.flag} +{country.code}
                </option>
              ))}
            </NativeSelect>
          )}

          <Input
            id={inputId}
            autoFocus={autoFocus}
            disabled={disabled}
            type={mode === "email" ? "email" : mode === "phone" ? "tel" : "text"}
            inputMode={mode === "phone" ? "tel" : undefined}
            autoComplete={mode === "email" ? "email" : mode === "phone" ? "tel" : "username"}
            autoCapitalize="none"
            spellCheck={false}
            value={raw}
            placeholder={copy.placeholder}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(e) => {
              setRaw(e.target.value);
              report(mode, e.target.value, countryCode);
            }}
            className="h-full flex-1 rounded-lg border-0 bg-transparent px-3 text-sm shadow-none focus-visible:border-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent"
          />
        </div>

        {mode === "phone" && raw.trim().length > 0 && (
          <p className="pl-1 text-xs text-muted-foreground">
            Signs in as <span className="font-medium">{buildPhoneIdentifier(raw, countryCode)}</span>
          </p>
        )}
      </div>
    </div>
  );
}
