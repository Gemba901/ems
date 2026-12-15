"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { TenantImage } from "@/components/files/TenantImage";
import { SectionCard } from "@/components/patterns/SectionCard";
import { FormField } from "@/components/patterns/FormField";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { EmsIdentityService, type IdentityRecord } from "@/services/ems-identity.service";
import { uploadIdentityDocument, uploadImage } from "@/services/uploads.service";
import {
  changedIdentityFields, conditionalDocuments, documentFlagLabel, identityFields, identityProofTypes, showDocumentDetails,
  documentSections, type CorrectionStart, type DocumentField, type DocumentFlag, type DocumentSection,
} from "./identity-fields";
import { IdentityComparison } from "./IdentityComparison";

type DocumentProps = { record: IdentityRecord; correction: boolean };

function DocumentInputs({ fields, record, correction }: DocumentProps & { fields: readonly DocumentField[] }) {
  return fields.map(({ key, label, type }) => {
    const input = <Input name={key} type={type} defaultValue={record[key] ?? ""} maxLength={100}
      aria-label={correction ? `New ${label}` : undefined} spellCheck={false} />;
    return correction
      ? <IdentityComparison key={key} field={key} before={record}>{input}</IdentityComparison>
      : <FormField key={key} label={label}>{input}</FormField>;
  });
}

function ConditionalDocumentInputs({ flag, label, description, record, correction }: DocumentProps & {
  flag: DocumentFlag; label: string; description?: string;
}) {
  const [choice, setChoice] = useState(record[flag] == null ? "" : record[flag] ? "yes" : "no");
  const showDetails = showDocumentDetails(record, flag, choice === "" ? null : choice === "yes");
  const select = (
    <NativeSelect name={flag} value={choice} className="w-full" aria-label={correction ? label : undefined}
      onChange={event => setChoice(event.target.value)}>
      <option value="">{documentFlagLabel(flag, null)}</option>
      <option value="yes">{documentFlagLabel(flag, true)}</option>
      <option value="no">{documentFlagLabel(flag, false)}</option>
    </NativeSelect>
  );
  return <>
    {correction
      ? <IdentityComparison field={flag} before={record}>{select}</IdentityComparison>
      : <FormField label={label} description={description}>{select}</FormField>}
    {flag !== "policeClearanceSubmitted" && choice === "no" && record[flag] !== false && (
      <p className="text-caption text-muted-foreground">
        Any saved details will be kept. This document will no longer count towards missing details or expiry alerts.
      </p>
    )}
    {flag !== "policeClearanceSubmitted" && choice === "yes" && record[flag] === false && (
      <p className="text-caption text-muted-foreground">
        {correction ? "After HR approval" : "After saving"}, any earlier details will reappear unless you replace them here.
      </p>
    )}
    <fieldset hidden={!showDetails} disabled={!showDetails} className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className={correction ? "space-y-4" : "grid gap-4 sm:grid-cols-2"}>
        <DocumentInputs fields={conditionalDocuments[flag]} record={record} correction={correction} />
      </div>
    </fieldset>
  </>;
}

const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const maxFileSize = 5 * 1024 * 1024;

function PhotoCorrection({ record }: { record: IdentityRecord }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return <IdentityComparison field="avatarUrl" before={record}>
    {preview && <TenantImage src={preview} alt="New profile photo" className="mb-2 size-16 rounded object-cover" />}
    <Input name="photo" type="file" accept={photoTypes.join(",")} aria-label="New profile photo"
      onChange={event => {
        const file = event.target.files?.[0];
        setPreview(file && photoTypes.includes(file.type) && file.size <= maxFileSize ? URL.createObjectURL(file) : null);
      }} />
    <p className="mt-1 text-caption text-muted-foreground">JPG, PNG or WebP up to 5 MB.</p>
  </IdentityComparison>;
}

type EditorProps = { record: IdentityRecord; token: string; onClose: () => void } & (
  { mode: "correction"; start?: CorrectionStart | null; onSubmitted: () => void } | { mode: "edit"; onSaved: (maskedRecord: IdentityRecord) => void }
);

export function IdentityEditor(props: EditorProps) {
  const { record, token, onClose } = props;
  const correction = props.mode === "correction";
  const [section, setSection] = useState<DocumentSection>((props.mode === "correction" && props.start?.section) || "identity");
  const visible = (key: DocumentSection) => !correction || section === key;
  const [original] = useState(record);
  const documentProps = { record: original, correction };
  const fieldLayout = correction ? "space-y-4" : "grid gap-4 sm:grid-cols-2";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const uploadedPhoto = useRef<{ file: File; url: string } | null>(null);
  const uploadedProof = useRef<{ file: File; id: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const patch = changedIdentityFields(original, data);
    const photo = data.get("photo");
    const proof = data.get("proof");
    setError("");
    setSaving(true);
    try {
      if (correction && (!(proof instanceof File) || !proof.size || proof.size > maxFileSize || !identityProofTypes.includes(proof.type))) {
        throw new Error("Attach a PDF, JPG, PNG, WebP or GIF up to 5 MB as supporting proof.");
      }
      if (photo instanceof File && photo.name) {
        if (!photoTypes.includes(photo.type) || photo.size > maxFileSize || !photo.size) {
          throw new Error("Choose a JPG, PNG or WebP image up to 5 MB.");
        }
        if (uploadedPhoto.current?.file !== photo) {
          const { fileUrl } = correction ? await uploadIdentityDocument(photo, "photo", token) : await uploadImage(photo, "avatars", token);
          uploadedPhoto.current = { file: photo, url: fileUrl };
        }
        patch.avatarUrl = uploadedPhoto.current.url;
      }
      if (Object.keys(patch).length === 0) {
        if (correction) throw new Error("Change at least one detail before sending your request.");
        onClose();
        return;
      }
      if (props.mode === "correction" && proof instanceof File) {
        if (uploadedProof.current?.file !== proof) {
          const { id } = await uploadIdentityDocument(proof, "proof", token);
          uploadedProof.current = { file: proof, id };
        }
        const changeReason = data.get("changeReason")?.toString().trim();
        await EmsIdentityService.submitCorrection(token, patch, uploadedProof.current.id, changeReason || undefined);
        props.onSubmitted();
      } else if (props.mode === "edit") {
        props.onSaved(await EmsIdentityService.update(original.employeeId, token, patch));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save these details. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title={correction ? "Request a correction" : "Edit identity and statutory details"}
      description={correction ? "Edit the new values you want HR to update. HR will review your proof before your record changes." : original.employeeName}>
      <form onSubmit={save} autoComplete="off" className="space-y-section">
        {props.mode === "correction" && props.start?.section === section && props.start.reason && <div className="rounded-lg bg-muted p-card">
          <h3 className="font-medium">Reason for return</h3><p className="whitespace-pre-wrap">{props.start.reason}</p>
        </div>}
        {correction && <FormField label="Document to correct">
          <NativeSelect value={section} disabled={saving} onChange={event => { setSection(event.target.value as DocumentSection); setError(""); }}>
            {Object.entries(documentSections).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </NativeSelect>
        </FormField>}
        {(visible("identity") || visible("photo")) &&
        <fieldset disabled={saving} className={`min-w-0 ${fieldLayout}`}>
          <legend className="sr-only">Identity and statutory details</legend>
          {visible("identity") && <DocumentInputs fields={identityFields} {...documentProps} />}
          {visible("photo") && (correction ? <PhotoCorrection record={original} /> :
            <FormField label="Profile photo" description="Choose a JPG, PNG or WebP up to 5 MB.">
              <Input name="photo" type="file" accept={photoTypes.join(",")} />
            </FormField>)}
        </fieldset>}
        {(visible("passport") || visible("permit")) && <fieldset disabled={saving} className="min-w-0 space-y-4">
          <legend className={correction ? "sr-only" : "text-section-title"}>Passport &amp; work permit</legend>
          {visible("passport") && <ConditionalDocumentInputs {...documentProps} flag="passportRequired" label="Passport required?" />}
          {visible("permit") && <ConditionalDocumentInputs {...documentProps} flag="workPermitRequired" label="Work permit required?"
            description="Does this employee need government authorisation to work in their country of employment?" />}
        </fieldset>}
        {visible("clearance") && <fieldset disabled={saving} className="min-w-0 space-y-4">
          <legend className={correction ? "sr-only" : "text-section-title"}>Police clearance</legend>
          <ConditionalDocumentInputs {...documentProps} flag="policeClearanceSubmitted" label="Police clearance submitted?" />
        </fieldset>}
        {visible("driving") && <fieldset disabled={saving} className="min-w-0 space-y-4">
          <legend className={correction ? "sr-only" : "text-section-title"}>Driving licence</legend>
          <ConditionalDocumentInputs {...documentProps} flag="drivingLicenceRequired" label="Driving licence required?" />
        </fieldset>}
        {visible("occupation") && <fieldset disabled={saving} className="min-w-0 space-y-4">
          <legend className={correction ? "sr-only" : "text-section-title"}>Occupational licence or certificate</legend>
          <ConditionalDocumentInputs {...documentProps} flag="occupationalLicenceRequired" label="Occupational licence or certificate required?" />
        </fieldset>}
        {props.mode === "correction" && <FormField label="Reason for change (optional)">
          <Textarea key={section} name="changeReason" maxLength={500} disabled={saving}
            defaultValue={props.start?.section === section ? props.start.changeReason ?? "" : ""}
            placeholder="Tell HR which detail needs attention and why." />
        </FormField>}
        {correction && <FormField label="Supporting proof" required description="Attach a PDF or image, up to 5 MB. You and HR can view this file.">
          <Input key={section} name="proof" type="file" disabled={saving} required accept={identityProofTypes.join(",")} />
        </FormField>}
        {error && <p role="alert" className="text-body text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-control">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{correction
            ? saving ? "Sending…" : "Send to HR" : saving ? "Saving…" : "Save changes"}</Button>
        </div>
      </form>
    </SectionCard>
  );
}
