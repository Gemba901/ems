"use client";
import { useEmsRegistration } from '@/hooks/useEmsRegistration';
import RegistrationProgressPanel from '@/components/ems/RegistrationProgressPanel';
import { personFullName } from '@/components/ems/person-name';
import { FIVE_S_LOCATION_LABELS, normaliseFiveSLocation } from "@/components/ems/five-s-location";
import { canRegisterOnboarding, registrationAccess } from '@/components/ems/onboarding-access';
import ImportedExtraFields from "@/components/ems/ImportedExtraFields";
import { REPORTING_BODIES, isReportingBody, reportingBodyLabel } from '@/components/ems/reporting-bodies';

import OnboardingHierarchyChart from '@/components/ems/OnboardingHierarchyChart';
import OnboardingWorkField from '@/components/ems/OnboardingWorkField';
import { onboardingNameIssue } from '@/components/ems/onboarding-name-rule';
import OnboardingPageControls from '@/components/ems/OnboardingPageControls';
import OnboardingStickyProgress from '@/components/ems/OnboardingStickyProgress';
import OnboardingChainNotice from '@/components/ems/OnboardingChainNotice';
import {DUPLICATE_FILTERS, duplicateFilterState, chainRegistrationNotice, type DuplicateFilter} from '@/components/ems/onboarding-editor-controls';
import OnboardingBatchProgress from '@/components/ems/OnboardingBatchProgress';
import OnboardingValueFixes from '@/components/ems/OnboardingValueFixes';
import { EmsAccessService } from '@/services/ems-access.service';
import { VALUE_FIX_FIELD_LABELS, valueKey, type ValueFixField, type ValueFixGroup, type ValueFixRequest } from '@/components/ems/onboarding-value-fixes';
import { ISSUE_GROUPS, findingInGroup, issueFilterFromParam, type IssueFilter } from '@/components/ems/onboarding-issue-groups';
import { isChainFinding, waitingOnChain, needsDuplicateReview, summarizeBatchProgress } from '@/components/ems/onboarding-batch-progress';
import { DepartmentHodEditor, PersonLinkPicker, PersonSuggestions, PersonSummary, RelieverEditor } from '@/components/ems/OnboardingPeopleLinks';

import { use, useState, useEffect, useCallback, useLayoutEffect, useRef, useMemo, Fragment, type ChangeEvent, type FocusEvent, type ReactNode } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import OnboardingDuplicateReview from "@/components/ems/OnboardingDuplicateReview";
import ExcludeRemainingDialog from "@/components/ems/ExcludeRemainingDialog";
import OnboardingMoreActions from "@/components/ems/OnboardingMoreActions";
import ImportedColumnsDialog from "@/components/ems/ImportedColumnsDialog";
import InvitationDialog from "@/components/ems/InvitationDialog";
import CloseRecordDialog from "@/components/ems/CloseRecordDialog";
import HodBulkConfirmDialog from "@/components/ems/HodBulkConfirmDialog";
import { suggestedHodConfirmations } from "@/components/ems/onboarding-hod-bulk";
import ConfirmDialog from "@/components/ems/ConfirmDialog";
import { OnboardingEdgeProgress } from "@/components/ems/OnboardingStickyProgress";
import { pageWindow, recordPage } from "@/components/ems/onboarding-pagination";
import { safeReviewReturn, reviewRecordHref } from "@/components/ems/onboarding-review-navigation";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { Role } from "@/types/role";
import { useAuthStore } from "@/store/auth.store";
import {
  EmsService, OnboardingRecord, OnboardingRecordStatus, OnboardingBatchDetail, RECORD_STATUS_LABELS,
  UpdateOnboardingRecordPayload, PersonSuggestion, ReportingOption, ReportingResolution, REPORTING_STATE_LABELS,
  EMPLOYMENT_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS,
} from "@/services/ems.service";
import { requiredFields } from "../column-map";
import {
  ArrowLeft, Loader2, AlertCircle, ChevronDown, ChevronRight, CheckCircle2, Ban, Undo2, UserPlus, X, SlidersHorizontal,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getCountries } from "libphonenumber-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table } from "@/components/ui/table";

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const PHONE_COUNTRIES = getCountries().map((code) => ({ code, name: countryNames.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name));

const EDITABLE_FIELDS: { key: Exclude<keyof UpdateOnboardingRecordPayload, "extraFields">; label: string }[] = [
  { key: "companyCode",            label: "Company code" },
  { key: "employeeCode",           label: "Employee code" },
  { key: "firstName",              label: "First name" },
  { key: "middleName",             label: "Middle name" },
  { key: "lastName",               label: "Last name" },
  { key: "gender",                 label: "Gender" },
  { key: "nationality",            label: "Nationality" },
  { key: "mobileNumber",           label: "Personal mobile number (login)" },
  { key: "whatsappNumber",         label: "WhatsApp number" },
  { key: "workEmail",              label: "Email" },
  { key: "plantBranchCode",        label: "Plant / branch" },
  { key: "currentDepartment",      label: "Department" },
  { key: "jobDesignation",         label: "Job title" },
  { key: "workArea",               label: "Work area" },
  { key: "fiveSLocationCategory",    label: "5S location category" },
  { key: "subSection",             label: "Sub-section" },
  { key: "shift",                  label: "Shift" },
  { key: "employmentStatus",       label: "Employment status" },
  { key: "employmentType",         label: "Employment type" },
  { key: "beesAccessLevel",        label: "Suggested access" },
  { key: "hodName",                label: "HOD name" },
  { key: "hodDesignation",         label: "HOD job title" },
  { key: "reportingToName",        label: "Reporting to" },
  { key: "reportingToDesignation", label: "Reporting to job title" },
  { key: "reliever1Name",          label: "1st reliever" },
  { key: "reliever1Designation",   label: "1st reliever job title" },
  { key: "reliever2Name",          label: "2nd reliever" },
  { key: "reliever2Designation",   label: "2nd reliever job title" },
];

/** A finding's field as HR reads it: "Reporting to", not "reportingToName". */
function findingFieldLabel(field: string): string {
  return EDITABLE_FIELDS.find(f => f.key === field)?.label
    ?? field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase());
}

// These choices and aliases follow the supplied onboarding API's accepted values.
// Displaying a recognised alias never rewrites the imported draft by itself.
const EDITOR_CHOICES: Partial<Record<keyof UpdateOnboardingRecordPayload, Record<string, string>>> = {
  fiveSLocationCategory: FIVE_S_LOCATION_LABELS,
  gender: {MALE: 'Male', FEMALE: 'Female', OTHER: 'Other'},
  employmentStatus: EMPLOYMENT_STATUS_LABELS,
  employmentType: EMPLOYMENT_TYPE_LABELS,
  beesAccessLevel: {EMPLOYEE: 'Employee', SUPERVISOR: 'Supervisor', MANAGEMENT: 'Executive', HOD: 'Head of department', HR: 'HR', ADMIN: 'Admin'},
};
const editorValueKey = (value?: string | null) => (value ?? '').replace(/[\n\r]+/g, ' ').replace(/\([^)]*\)/g, '')
  .replace(/\s*\/\s*/g, ' ').replace(/[^a-zA-Z0-9]+/g, '').toLowerCase();
function editorBlank(value?: string | null) {
  const key = editorValueKey(value);
  return !value?.trim() || (!key && !/[\p{L}\p{N}]/u.test(value))
    || (['nil', 'none', 'null', 'noinformationavailable', 'noinfo'].includes(key) && !/[^\x00-\x7F]/.test(value));
}
const editorNA = (value?: string | null) => ['na', 'notapplicable'].includes(editorValueKey(value));
function editorChoice(key: keyof UpdateOnboardingRecordPayload, value?: string | null) {
  if (key === 'fiveSLocationCategory') {
    const category = normaliseFiveSLocation(value);
    return category === undefined ? '__imported__' : category ?? '';
  }
  if (editorBlank(value)) return '';
  if (key !== 'beesAccessLevel' && editorNA(value)) return 'N/A';
  const normalised = editorValueKey(value);
  if (key === 'gender' && ['m', 'f'].includes(normalised)) return normalised === 'm' ? 'MALE' : 'FEMALE';
  if (key === 'beesAccessLevel') {
    const aliases: Record<string, string> = {management: 'MANAGEMENT', executive: 'MANAGEMENT', exec: 'MANAGEMENT', seniormanagement: 'MANAGEMENT', director: 'MANAGEMENT', managingdirector: 'MANAGEMENT', md: 'MANAGEMENT', ceo: 'MANAGEMENT', headofdepartment: 'HOD', humanresources: 'HR', administrator: 'ADMIN', systemadministrator: 'ADMIN'};
    if (aliases[normalised]) return aliases[normalised];
  }
  return Object.keys(EDITOR_CHOICES[key] ?? {}).find(choice => editorValueKey(choice) === normalised) ?? '__imported__';
}
/** `warning`: shown but doesn't block registration (an unusable optional value). */
type EditorFinding = {message: string; stale: boolean; warning?: boolean};
function editorFindings(record: OnboardingRecord, draft: UpdateOnboardingRecordPayload,
  required: Set<Exclude<keyof UpdateOnboardingRecordPayload, "extraFields">>, savedDraft: UpdateOnboardingRecordPayload, resolution?: ReportingResolution) {
  const result = new Map<string, EditorFinding[]>();
  const sameValue = (key: keyof UpdateOnboardingRecordPayload) => {
    if (key === "extraFields") return JSON.stringify(draft.extraFields ?? []) === JSON.stringify(savedDraft.extraFields ?? []);
    const original = savedDraft[key];
    return EDITOR_CHOICES[key] ? editorChoice(key, draft[key]) === editorChoice(key, original) && (editorChoice(key, original) !== '__imported__' || draft[key] === original)
      : (editorBlank(draft[key]) ? '' : draft[key]?.trim()) === (editorBlank(original) ? '' : original?.trim());
  };
  const reportingChanged = (draft.reportingTarget ?? '') !== (savedDraft.reportingTarget ?? '')
    || !sameValue('reportingToName') || !sameValue('reportingToDesignation');
  const add = (key: string, message: string, stale: boolean, warning?: boolean) => {
    const findings = result.get(key) ?? [];
    if (!findings.some(finding => finding.message === message && finding.stale === stale)) result.set(key, [...findings, {message, stale, ...(warning ? {warning} : {})}]);
  };
  for (const finding of record.validationErrors ?? []) {
    if (isChainFinding(finding.field, resolution)) continue;
    // Choosing a different reliever answers that slot's last finding: drop it rather than wait for validation.
    const slot = /^reliever([12])(?:Name|Designation)$/.exec(finding.field)?.[1];
    if (slot && (draft[`reliever${slot}Target` as keyof typeof draft] ?? '') !== (savedDraft[`reliever${slot}Target` as keyof typeof savedDraft] ?? '')) continue;
    const reporting = ['reportingToName', 'reportingToDesignation', 'reportingTarget'].includes(finding.field);
    const key = reporting && (draft.reportingTarget || finding.message === resolution?.error) ? 'reportingTarget' : finding.field;
    add(key, finding.message, reporting ? reportingChanged : key === 'duplicateReview'
      ? (['firstName', 'middleName', 'lastName', 'employeeCode', 'mobileNumber', 'currentDepartment', 'jobDesignation', 'plantBranchCode'] as const).some(field => !sameValue(field))
      : !sameValue(finding.field as keyof UpdateOnboardingRecordPayload), finding.severity === 'warning');
  }
  if (resolution?.error && resolution.errorScope !== 'UPSTREAM') add('reportingTarget', resolution.error, reportingChanged);
  if (record.status !== 'REGISTERED') {
    const local = (key: string, message: string) => { if (!(result.get(key) ?? []).some(f => !f.stale)) add(key, message, false); };
    for (const key of required) {
      if (draft.reportingTarget && ['reportingToName', 'reportingToDesignation'].includes(key)) continue;
      if (editorNA(draft[key])) local(key, 'This field is required; N/A is not accepted.');
      else if (editorBlank(draft[key]) && !(key === 'reportingToName' && ['board', 'boardofdirectors'].includes(editorValueKey(draft.reportingToDesignation)))) local(key, 'Required');
    }
    for (const key of ['firstName', 'lastName'] as const) {
      const message = onboardingNameIssue(editorBlank(draft[key]) ? null : draft[key]);
      if (message && !editorNA(draft[key])) local(key, message);
    }
    for (const key of Object.keys(EDITOR_CHOICES) as Exclude<keyof UpdateOnboardingRecordPayload, "extraFields">[]) {
      if (editorChoice(key, draft[key]) !== '__imported__') continue;
      // Suggested access is optional: an odd value only means no suggestion (they register as Employee).
      if (key === 'beesAccessLevel') add(key, 'Not a recognised access level. They will register as Employee with no suggestion.', false, true);
      else local(key, 'Choose one of the listed values.');
    }
  }
  return result;
}

type RecordSort = 'import' | 'fewest' | 'most' | 'name' | 'recent';
type RecordFilters = { search: string; department: string; status: '' | OnboardingRecordStatus | 'WAITING' | 'NEEDS_REVIEW';
  duplicate: DuplicateFilter; issue: IssueFilter; sort: RecordSort; reportingTarget: string; reportingLabel: string; scope: 'BRANCH' | 'DIRECT';
  /** "Show" in Values to sort out: only the waiting records with this odd value (not kept in the address). */
  value?: { field: ValueFixField; key: string; label: string } };
const EMPTY_FILTERS: RecordFilters = {search: '', department: '', status: '', duplicate: '', issue: '', sort: 'import', reportingTarget: '', reportingLabel: '', scope: 'BRANCH'};
const RECORD_SORTS: {value: RecordSort; label: string}[] = [
  {value: 'import', label: 'Reporting order'}, {value: 'fewest', label: 'Fewest issues first'}, {value: 'most', label: 'Most issues first'},
  {value: 'name', label: 'Name A–Z'}, {value: 'recent', label: 'Recently changed'},
];
/** Issues that stop registration (warnings don't count). */
const blockingCount = (record: OnboardingRecord) => (record.validationErrors ?? []).filter(finding => finding.severity !== 'warning').length;
const fullName = (record: OnboardingRecord) => personFullName(record);
/**
 * Order the shown records. While searching, the best name matches come first (name starts with the text,
 * then a later word does, then the employee code, then anything containing it); the chosen sort orders within that.
 */
function orderRecords(list: OnboardingRecord[], filters: RecordFilters): OnboardingRecord[] {
  const term = normaliseFilter(filters.search);
  const tier = (record: OnboardingRecord) => {
    if (!term) return 0;
    const name = normaliseFilter(fullName(record));
    if (name.startsWith(term)) return 0;
    if (name.split(' ').some(word => word.startsWith(term))) return 1;
    if (normaliseFilter(record.employeeCode).startsWith(term)) return 2;
    return 3;
  };
  // Records with no issues go last when sorting by issues: "fewest" means closest to Ready.
  const issues = (record: OnboardingRecord) => blockingCount(record) || Number.POSITIVE_INFINITY;
  const by: Record<RecordSort, (a: OnboardingRecord, b: OnboardingRecord) => number> = {
    import: () => 0,
    fewest: (a, b) => issues(a) - issues(b),
    most: (a, b) => (blockingCount(b) - blockingCount(a)),
    name: (a, b) => fullName(a).localeCompare(fullName(b)),
    recent: (a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  };
  return list.map((record, index) => ({record, index, tier: tier(record)}))
    .sort((a, b) => a.tier - b.tier || (by[filters.sort](a.record, b.record) || 0) || a.index - b.index)
    .map(entry => entry.record);
}
// Filters kept in the page address, so a reload or a shared link shows the same records.
const FILTER_PARAMS = {search: 'q', department: 'dept', status: 'status', duplicate: 'dup', issue: 'issue', sort: 'sort'} as const;
function filtersFromUrl(search: string): Partial<RecordFilters> {
  const params = new URLSearchParams(search), found: Partial<RecordFilters> = {};
  const q = params.get(FILTER_PARAMS.search); if (q) found.search = q.slice(0, 200);
  const department = params.get(FILTER_PARAMS.department); if (department) found.department = department;
  const status = params.get(FILTER_PARAMS.status);
  if (status && ['DRAFT', 'READY', 'NEEDS_FIXING', 'REGISTERED', 'EXCLUDED', 'WAITING', 'NEEDS_REVIEW'].includes(status)) found.status = status as RecordFilters['status'];
  const duplicate = params.get(FILTER_PARAMS.duplicate); if (duplicate && DUPLICATE_FILTERS.some(option => option.value === duplicate)) found.duplicate = duplicate as DuplicateFilter;
  const issue = issueFilterFromParam(params.get(FILTER_PARAMS.issue)); if (issue) found.issue = issue;
  const sort = params.get(FILTER_PARAMS.sort); if (sort && RECORD_SORTS.some(option => option.value === sort)) found.sort = sort as RecordSort;
  return found;
}
const normaliseFilter = (value: string | null | undefined) => (value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();
const departmentKey = (value: string | null) => normaliseFilter(value) ? `department:${normaliseFilter(value)}` : 'MISSING';
const hasFilters = (filters: RecordFilters) => !!(filters.search.trim() || filters.department || filters.status || filters.duplicate || filters.issue || filters.reportingTarget || filters.value);

// Use person IDs and known reporting edges. Never infer a link from matching names.
function reportingFilterModel(batch?: OnboardingBatchDetail) {
  const records = batch?.records ?? [];
  const aliases = new Map(records.filter(r => r.status === 'REGISTERED' && r.employeeId)
    .map(r => [`record:${r.id}`, `employee:${r.employeeId}`]));
  const canonical = (target: string) => aliases.get(target) ?? target;
  const parents = new Map<string, string>();
  const people = new Map<string, {target: string; name: string; label: string}>();
  const addPerson = (target: string, name: string, details: (string | null | undefined)[]) => {
    const key = canonical(target);
    if (!isReportingBody(key) && !people.has(key)) people.set(key, {target: key, name,
      label: [name || 'Unnamed person', ...details.filter(Boolean)].join(' · ')});
  };
  for (const record of records) addPerson(`record:${record.id}`, personFullName(record),
    [record.jobDesignation, record.employeeCode || (record.rowNumber != null ? `Row ${record.rowNumber}` : ''), record.currentDepartment]);
  const options = new Map((batch?.hierarchy.options ?? []).map(option => [canonical(option.target), option]));
  for (const record of records) {
    const resolution = batch?.hierarchy.byRecord[record.id];
    for (const [index, person] of (resolution?.chain ?? []).entries()) {
      const option = options.get(canonical(person.target));
      addPerson(person.target, option?.name || person.name, [option?.designation || person.designation,
        option?.employeeCode || person.employeeCode, option?.department, person.employeeId && !person.recordId ? 'Existing employee' : '']);
      const previous = resolution?.chain?.[index - 1];
      if (previous && !parents.has(canonical(previous.target))) parents.set(canonical(previous.target), canonical(person.target));
    }
    if (resolution?.target) {
      const option = options.get(canonical(resolution.target));
      addPerson(resolution.target, option?.name || resolution.managerName || record.reportingToName || 'Unavailable manager',
        [option?.designation || record.reportingToDesignation, option?.employeeCode, option?.department]);
    }
  }
  // The immediate assignment on each import row is authoritative, including broken links.
  for (const record of records) {
    const target = batch?.hierarchy.byRecord[record.id]?.target;
    const self = canonical(`record:${record.id}`);
    if (target) parents.set(self, canonical(target)); else parents.delete(self);
  }
  const children = new Map<string, Set<string>>();
  for (const [child, parent] of parents) {
    if (!children.has(parent)) children.set(parent, new Set());
    children.get(parent)!.add(child);
  }
  return {canonical, children, people: [...people.values()].sort((a, b) => a.label.localeCompare(b.label))};
}
function matchingRecordIds(batch: OnboardingBatchDetail | undefined, filters: RecordFilters,
  model = reportingFilterModel(batch)) {
  const selected = model.canonical(filters.reportingTarget);
  const branch = new Set<string>();
  if (selected) {
    if (filters.scope === 'DIRECT') for (const child of model.children.get(selected) ?? []) {
      if (child !== selected) branch.add(child);
    } else {
      branch.add(selected);
      const pending = [selected];
      for (let i = 0; i < pending.length; i++) for (const child of model.children.get(pending[i]) ?? []) {
        if (!branch.has(child)) { branch.add(child); pending.push(child); }
      }
    }
  }
  const terms = normaliseFilter(filters.search).split(' ').filter(Boolean);
  return new Set((batch?.records ?? []).filter(record => {
    const nameAndCode = normaliseFilter([record.firstName, record.middleName, record.lastName, record.employeeCode].filter(Boolean).join(' '));
    const status = needsDuplicateReview(record, batch?.hierarchy.byRecord[record.id]) ? 'NEEDS_REVIEW' : waitingOnChain(record, batch?.hierarchy.byRecord[record.id]) ? 'WAITING' : record.status;
    return terms.every(term => nameAndCode.includes(term))
      && (!filters.department || filters.department === departmentKey(record.currentDepartment))
      && (!filters.status || filters.status === status)
      && (!filters.duplicate || duplicateFilterState(record) === filters.duplicate)
      && (!filters.issue || (record.validationErrors ?? []).some(finding => findingInGroup(finding, filters.issue)))
      && (!filters.value || (!['REGISTERED', 'EXCLUDED'].includes(record.status) && valueKey(record[filters.value.field]) === filters.value.key))
      && (!selected || branch.has(model.canonical(`record:${record.id}`)));
  }).map(record => record.id));
}

function RecordStatusPill({ status, waiting = false, review = false }: { status: OnboardingRecordStatus; waiting?: boolean; review?: boolean }) {
  const colour =
    waiting || review ? "bg-warning-subtle text-warning" :
    status === "REGISTERED"   ? "bg-success-subtle text-success" :
    status === "READY"        ? "bg-info-subtle text-info" :
    status === "NEEDS_FIXING" ? "bg-danger-subtle text-danger" :
    status === "EXCLUDED"     ? "bg-muted text-muted-foreground" :
                                "bg-muted text-muted-foreground";
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${colour}`}>
      {review ? "Needs review" : waiting ? "Waiting on reporting chain" : RECORD_STATUS_LABELS[status]}
    </span>
  );
}

function reportingTarget(record: OnboardingRecord, resolution?: ReportingResolution) {
  return resolution?.target ?? (isReportingBody(record.reportingToBody) ? record.reportingToBody : record.reportingToBoard ? 'BOARD'
    : record.reportingToRecordId ? `record:${record.reportingToRecordId}`
    : record.reportingToEmployeeId ? `employee:${record.reportingToEmployeeId}` : '');
}
const reportingText = (value?: string | null) => (value ?? '').trim().replace(/\s+/g, ' ');
const importedReportingLabel = (value: UpdateOnboardingRecordPayload | OnboardingRecord) =>
  [reportingText(value.reportingToName), reportingText(value.reportingToDesignation)].filter(Boolean).join(' · ') || 'No name or job title';

// Compare identities, not display names. A record becoming an employee is still the same person.
function reportingIdentities(batches: OnboardingBatchDetail[]) {
  const aliases = new Map<string, string>();
  for (const batch of batches) for (const record of batch.records) {
    if (record.employeeId) aliases.set(`record:${record.id}`, `employee:${record.employeeId}`);
  }
  const canonical = (target: string) => aliases.get(target) ?? target;
  type Person = {name: string; designation: string; code: string; department: string; source: string};
  const people = new Map<string, Person>();
  const add = (target: string, person: Partial<Person>) => {
    if (isReportingBody(target)) return;
    const key = canonical(target), previous = people.get(key);
    people.set(key, {name: person.name || previous?.name || '', designation: person.designation || previous?.designation || '',
      code: person.code || previous?.code || '', department: person.department || previous?.department || '',
      source: person.source || previous?.source || ''});
  };
  for (const batch of batches) {
    for (const resolution of Object.values(batch.hierarchy.byRecord)) for (const person of resolution.chain ?? []) {
      add(person.target, {name: person.name, designation: person.designation, code: person.employeeCode});
    }
    for (const option of batch.hierarchy.options) add(option.target, {name: option.name, designation: option.designation,
      code: option.employeeCode, department: option.department, source: option.target.startsWith('employee:') ? 'Existing employee' : ''});
    for (const record of batch.records) add(`record:${record.id}`, {name: personFullName(record),
      designation: record.jobDesignation ?? '', code: record.employeeCode ?? '', department: record.currentDepartment ?? '',
      source: record.rowNumber != null ? `Import row ${record.rowNumber}` : 'This import'});
  }
  const label = (target: string, fallback = 'Unavailable person') => {
    if (isReportingBody(target)) return reportingBodyLabel(target)!;
    const person = people.get(canonical(target));
    if (!person?.name) return fallback;
    const sameName = [...people.values()].filter(p => normaliseFilter(p.name) === normaliseFilter(person.name));
    if (sameName.length < 2) return person.name;
    const choices: (keyof Person)[][] = [['code'], ['designation'], ['designation', 'code'], ['designation', 'code', 'department', 'source']];
    const details = (p: Person, keys: (keyof Person)[]) => keys.map(key => p[key]).filter(Boolean).join(' · ');
    const keys = choices.find(keys => details(person, keys) && sameName.filter(p => details(p, keys) === details(person, keys)).length === 1) ?? choices[3];
    return [person.name, details(person, keys)].filter(Boolean).join(' · ');
  };
  return {canonical, label};
}
type ReportingFeedback = {title: string; before?: string; after?: string; note?: string; otherCount?: number};
function reportingFeedback(previous: OnboardingBatchDetail | undefined, updated: OnboardingBatchDetail,
  recordId: string, moved: boolean): ReportingFeedback | undefined {
  const beforeRecord = previous?.records.find(r => r.id === recordId), afterRecord = updated.records.find(r => r.id === recordId);
  if (!previous || !beforeRecord || !afterRecord) return;
  const identities = reportingIdentities([previous, updated]);
  const before = previous.hierarchy.byRecord[recordId], after = updated.hierarchy.byRecord[recordId];
  const oldTarget = reportingTarget(beforeRecord, before), newTarget = reportingTarget(afterRecord, after);
  const chainKey = (resolution?: ReportingResolution) => JSON.stringify([
    (resolution?.chain ?? []).slice(1).map(p => identities.canonical(p.target)), resolution?.chainEnd ?? '',
  ]);
  const changed = (oldRecord: OnboardingRecord, newRecord: OnboardingRecord) => {
    const a = previous.hierarchy.byRecord[oldRecord.id], b = updated.hierarchy.byRecord[newRecord.id];
    return identities.canonical(reportingTarget(oldRecord, a)) !== identities.canonical(reportingTarget(newRecord, b)) || chainKey(a) !== chainKey(b);
  };
  const oldRecords = new Map(previous.records.map(record => [record.id, record]));
  const otherCount = updated.records.filter(record => record.id !== recordId && oldRecords.has(record.id)
    && changed(oldRecords.get(record.id)!, record)).length;
  let result: ReportingFeedback | undefined;
  if (identities.canonical(oldTarget) !== identities.canonical(newTarget)) {
    result = {title: !oldTarget ? 'Reporting resolved' : !newTarget ? 'Reporting unresolved' : 'Reporting changed',
      before: oldTarget ? identities.label(oldTarget, importedReportingLabel(beforeRecord)) : `Unresolved: ${importedReportingLabel(beforeRecord)}`,
      after: newTarget ? identities.label(newTarget, importedReportingLabel(afterRecord)) : `Unresolved: ${importedReportingLabel(afterRecord)}`};
  } else if (chainKey(before) !== chainKey(after)) {
    const oldChain = (before?.chain ?? []).slice(1), newChain = (after?.chain ?? []).slice(1);
    let changedAt = 0;
    while (changedAt < oldChain.length && changedAt < newChain.length
      && identities.canonical(oldChain[changedAt].target) === identities.canonical(newChain[changedAt].target)) changedAt++;
    const ending = (resolution?: ReportingResolution) => resolution?.chainEnd === 'UNKNOWN' ? 'Not recorded'
      : resolution?.chainEnd === 'LIMIT' ? 'Further levels not shown'
      : resolution?.chainEnd === 'CYCLE' ? 'Circular link' : 'Unresolved';
    const commonPerson = newChain[changedAt - 1] ?? oldChain[changedAt - 1];
    result = {title: 'Wider reporting chain updated', note: oldTarget
      ? `Direct reporting remains ${identities.label(newTarget, importedReportingLabel(afterRecord))}.`
      : 'The direct manager is still unresolved.',
      ...(commonPerson ? {
        before: `${identities.label(commonPerson.target)} → ${oldChain[changedAt] ? identities.label(oldChain[changedAt].target) : ending(before)}`,
        after: `${identities.label(commonPerson.target)} → ${newChain[changedAt] ? identities.label(newChain[changedAt].target) : ending(after)}`,
      } : {})};
  } else if (!newTarget && importedReportingLabel(beforeRecord) !== importedReportingLabel(afterRecord)) {
    result = {title: 'Reporting details saved', note: 'The manager is still unresolved.'};
  } else if (moved || otherCount) result = {title: 'Reporting unchanged'};
  return result ? {...result, otherCount} : undefined;
}

function ReportingChain({ resolution, currentId, onVisit, disabled }: {
  resolution?: ReportingResolution; currentId: string; disabled: boolean;
  onVisit: (targetId: string, fromId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const chain = resolution?.chain;
  if (!resolution || !chain?.length) return null;
  const shown = expanded ? chain : chain.slice(0, 3);
  const ending = resolution.error && resolution.target === chain[0]?.target ? 'Self-reporting — choose another manager'
    : resolution.chainEnd === 'CYCLE' ? 'Circular chain'
    : resolution.chainEnd === 'UNRESOLVED' ? 'Reporting link needs correction'
    : resolution.chainEnd === 'UNKNOWN' ? 'Further reporting not recorded'
    : resolution.chainEnd === 'LIMIT' ? 'More levels — open the last manager to continue' : null;
  return <div className="mt-2 text-xs text-muted-foreground">
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1" aria-label="Reporting chain">
      {shown.map((person, index) => <Fragment key={`${person.target}-${index}`}>
        {index > 0 && <span aria-hidden="true">→</span>}
        <span className="inline-flex items-center gap-1" title={[person.name, person.designation, person.employeeCode,
          person.status === 'PENDING' ? 'Not registered' : person.status === 'NEEDS_ATTENTION' ? 'Reporting needs correction' : person.status === 'REGISTERED' ? 'Registered' : ''].filter(Boolean).join(' · ')}>
          {person.recordId && person.recordId !== currentId
            ? <Button variant="ghost" type="button" disabled={disabled} className="text-info underline disabled:opacity-50 h-auto whitespace-normal" onClick={event => { event.stopPropagation(); onVisit(person.recordId!, currentId); }}>{person.label}</Button>
            : person.employeeId && !person.recordId
              ? <a className="text-info underline" onClick={event => event.stopPropagation()} href={`/ems/employees/${encodeURIComponent(person.employeeId)}#reporting-manager`} target="_blank" rel="noopener noreferrer" title="Open employee profile in a new tab; this batch stays open">{person.label} ↗</a>
              : <span>{person.label}</span>}
          {index > 0 && person.status === 'PENDING' && <span className="text-warning" aria-label="Not registered">•</span>}
          {person.status === 'NEEDS_ATTENTION' && <span className="text-danger" aria-label="Needs correction">!</span>}
        </span>
      </Fragment>)}
      {chain.length > 3 && <Button variant="ghost" type="button" className="ml-1 text-info underline h-auto whitespace-normal" onClick={event => { event.stopPropagation(); setExpanded(v => !v); }}>{expanded ? 'Less' : `+${chain.length - 3} more`}</Button>}
    </div>
    {ending && <p className={resolution.errorScope === 'UPSTREAM' || resolution.chainEnd === 'UNKNOWN' ? 'text-warning' : 'text-danger'}>{ending}</p>}
  </div>;
}

type ScrollSnapshot = { element: HTMLElement | null; top: number; left: number };
function scrollSnapshot(element: HTMLElement | null): ScrollSnapshot {
  let parent = element?.parentElement ?? null;
  while (parent) {
    if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) {
      return { element: parent, top: parent.scrollTop, left: parent.scrollLeft };
    }
    parent = parent.parentElement;
  }
  return { element: null, top: window.scrollY, left: window.scrollX };
}
function restoreScroll(snapshot: ScrollSnapshot) {
  if (snapshot.element) snapshot.element.scrollTo({ top: snapshot.top, left: snapshot.left, behavior: 'instant' });
  else window.scrollTo({ top: snapshot.top, left: snapshot.left, behavior: 'instant' });
}

type SaveNotice = { id?: string; name?: string; action: string; status?: string; summary?: string;
  reporting?: ReportingFeedback; moved: boolean; ready: boolean; showView: boolean; sequence: number;
  /** After registering: how many were registered, offering to invite them. */
  invite?: number };
type ViewportSnapshot = { scroll: ScrollSnapshot; anchor?: string; offset?: number; recordId?: string; keepVisible?: boolean };
type ReturnPoint = { destination: string; name?: string; reviewOrigin?: boolean; openId: string | null; openStatus?: OnboardingRecordStatus;
  page: number; pageSize: number; lastId: string | null; viewport: ViewportSnapshot; filters: RecordFilters; revealedId: string | null };
type ViewportAction = { kind: 'context'; snapshot: ViewportSnapshot; focus?: boolean }
  | { kind: 'reveal'; id: string; editor: boolean };

// Measure top bars at navigation time, so desktop/mobile heights and stacked
// sticky navigation do not need a hard-coded application-shell offset.
function unobscuredTop(snapshot: ScrollSnapshot, edge: number, ignoreBatchBar = false) {
  const content = document.querySelector<HTMLElement>('[data-onboarding-page]')?.getBoundingClientRect();
  const left = Math.max(0, content?.left ?? 0), right = Math.min(window.innerWidth, content?.right ?? window.innerWidth);
  const x = right > left ? (left + right) / 2 : window.innerWidth / 2;
  const landmarks = Array.from(document.querySelectorAll<HTMLElement>('header, nav, [role="banner"], [role="navigation"]'));
  let top = edge;
  // Hit-testing also finds non-semantic top bars. Ancestors catch a header whose
  // positioning belongs to its wrapper. Limit work to landmarks and top-edge hits.
  for (let pass = 0; pass < 3; pass++) {
    const candidates = new Set<HTMLElement>();
    const hits = [1, 16].flatMap(gap => document.elementsFromPoint?.(x, Math.min(top + gap, window.innerHeight - 1)) ?? []);
    for (const node of [...landmarks, ...hits]) {
      for (let element: Element | null = node; element; element = element.parentElement) {
        if (element instanceof HTMLElement) candidates.add(element);
      }
    }
    const previous = top;
    for (const element of candidates) {
      if (ignoreBatchBar && element.closest('[data-batch-toolbar]')) continue;
      const style = getComputedStyle(element), inset = Number.parseFloat(style.top);
      if (!['fixed', 'sticky'].includes(style.position) || !Number.isFinite(inset)
        || style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
      const rect = element.getBoundingClientRect();
      // Ignore sidebars, full-height app wrappers, and bars outside this content.
      if (rect.height <= 0 || rect.height > window.innerHeight / 2 || rect.left > x || rect.right < x) continue;
      const origin = style.position === 'sticky' && snapshot.element?.contains(element) ? edge : 0;
      if (rect.top <= Math.max(top, origin + Math.max(0, inset)) + 1 && rect.bottom > top) top = rect.bottom;
    }
    if (top === previous) break;
  }
  return top;
}

function viewportBounds(snapshot: ScrollSnapshot) {
  const host = snapshot.element?.getBoundingClientRect();
  const feedback = document.querySelector<HTMLElement>('[data-onboarding-feedback]')?.getBoundingClientRect();
  // The editor's dock (sticky at the bottom) also covers the page: what's behind it isn't "visible".
  const dock = document.querySelector<HTMLElement>('[data-editor-action-buttons]')?.getBoundingClientRect();
  const covered = [feedback, dock].filter((rect): rect is DOMRect => !!rect && rect.height > 0 && rect.top < window.innerHeight).map(rect => rect.top);
  const visibleBottom = covered.length ? Math.min(...covered) - 16 : window.innerHeight;
  return {
    top: unobscuredTop(snapshot, Math.max(0, host ? host.top + snapshot.element!.clientTop : 0)) + 32,
    bottom: Math.min(visibleBottom, host ? host.top + snapshot.element!.clientTop + snapshot.element!.clientHeight : window.innerHeight) - 32,
  };
}
// Store the visible record/field, not only a pixel offset that becomes stale after reordering.
function captureViewport(root: HTMLElement | null): ViewportSnapshot {
  const scroll = scrollSnapshot(root), bounds = viewportBounds(scroll);
  // The editor's action bar sticks to the bottom of the screen, so it never marks a place in the page.
  const anchors = Array.from(root?.querySelectorAll<HTMLElement>('[data-viewport-anchor]') ?? [])
    .filter(el => !el.dataset.viewportAnchor?.startsWith('actions:'));
  const visible = anchors.filter(element => {
    const rect = element.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom;
  });
  const element = visible.find(el => el.getBoundingClientRect().top >= bounds.top) ?? visible[0];
  return { scroll, anchor: element?.dataset.viewportAnchor, recordId: element?.dataset.recordId,
    offset: element ? element.getBoundingClientRect().top - bounds.top : undefined };
}
// A record that stays open after an action: keep its editor where it was on screen, even if the record moved
// in the list (e.g. after Put back, or a reporting change). Uses the record's own row and fields, never the
// sticky action bar. Null when none of the record is on screen.
function captureEditorViewport(root: HTMLElement | null, recordId: string): ViewportSnapshot | null {
  const scroll = scrollSnapshot(root), bounds = viewportBounds(scroll);
  const own = Array.from(root?.querySelectorAll<HTMLElement>('[data-viewport-anchor]') ?? [])
    .filter(el => el.dataset.recordId === recordId && !el.dataset.viewportAnchor?.startsWith('actions:'));
  const visible = own.filter(el => {
    const rect = el.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom;
  });
  const element = visible.find(el => el.getBoundingClientRect().top >= bounds.top) ?? visible[0];
  if (!element) return null;
  return { scroll, anchor: element.dataset.viewportAnchor, recordId, offset: element.getBoundingClientRect().top - bounds.top };
}
// A moved editor can remove or relocate most of a screenful of content. Preserve a
// surrounding row, not that editor's old pixel offset or a member of its moved branch.
function captureSurroundingViewport(root: HTMLElement | null, recordId: string,
  previous: OnboardingBatchDetail | undefined, updated: OnboardingBatchDetail): ViewportSnapshot {
  const scroll = scrollSnapshot(root), bounds = viewportBounds(scroll);
  const reports = new Map<string, Set<string>>();
  for (const batch of [previous, updated]) {
    for (const [id, resolution] of Object.entries(batch?.hierarchy.byRecord ?? {})) {
      const manager = resolution.target?.startsWith('record:') ? resolution.target.slice(7) : undefined;
      if (manager) {
        if (!reports.has(manager)) reports.set(manager, new Set());
        reports.get(manager)!.add(id);
      }
    }
  }
  const movingBranch = new Set([recordId]), pending = [recordId];
  for (let i = 0; i < pending.length; i++) {
    for (const report of reports.get(pending[i]) ?? []) {
      if (!movingBranch.has(report)) { movingBranch.add(report); pending.push(report); }
    }
  }
  const remaining = new Set(updated.records.map(record => record.id));
  const anchors = Array.from(root?.querySelectorAll<HTMLElement>('[data-viewport-anchor]') ?? [])
    .filter(el => !el.dataset.recordId || (!movingBranch.has(el.dataset.recordId) && remaining.has(el.dataset.recordId)));
  const visible = anchors.filter(el => {
    const rect = el.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom;
  });
  let element: HTMLElement | undefined = visible.find(el => el.getBoundingClientRect().top >= bounds.top) ?? visible[0];
  let offset = element ? element.getBoundingClientRect().top - bounds.top : 0;
  if (!element) {
    // When only the disappearing/moving editor is visible, use its nearest
    // surrounding row at the top of the viewport instead of jumping to the list's end.
    const rows = anchors.filter(el => el.dataset.viewportAnchor?.startsWith('row:'));
    const distance = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      return Math.max(bounds.top - rect.bottom, rect.top - bounds.bottom, 0);
    };
    element = rows.reduce<HTMLElement | undefined>((nearest, el) => !nearest || distance(el) < distance(nearest) ? el : nearest, undefined)
      ?? anchors.find(el => el.dataset.viewportAnchor === 'batch-heading');
    offset = 0;
  }
  return { scroll, anchor: element?.dataset.viewportAnchor, recordId: element?.dataset.recordId, offset, keepVisible: true };
}
function restoreViewport(root: HTMLElement | null, snapshot: ViewportSnapshot, focus = false) {
  const anchor = Array.from(root?.querySelectorAll<HTMLElement>('[data-viewport-anchor]') ?? [])
    .find(el => el.dataset.viewportAnchor === snapshot.anchor);
  if (anchor && snapshot.offset !== undefined) {
    const scroll = scrollSnapshot(anchor), bounds = viewportBounds(scroll);
    const rect = anchor.getBoundingClientRect();
    const offset = snapshot.keepVisible ? Math.max(0, Math.min(snapshot.offset, bounds.bottom - bounds.top - rect.height)) : snapshot.offset;
    restoreScroll({ ...scroll, top: scroll.top + rect.top - bounds.top - offset });
    if (focus) (snapshot.anchor?.startsWith('row:') ? anchor : anchor.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)') ?? anchor).focus({preventScroll: true});
    return;
  }
  restoreScroll(snapshot.scroll);
  // The editor may have closed after validation; use its record header as the fallback.
  if (snapshot.recordId) {
    const row = Array.from(root?.querySelectorAll<HTMLTableRowElement>('tr[data-viewport-anchor]') ?? [])
      .find(el => el.dataset.recordId === snapshot.recordId);
    revealSavedRow(row);
  }
}

// Reveal the entire collapsed row with breathing room, without moving an already visible row.
function revealSavedRow(element: HTMLTableRowElement | undefined, editor = false) {
  if (!element) return;
  const snapshot = scrollSnapshot(element);
  const rect = element.getBoundingClientRect();
  const {top, bottom} = viewportBounds(snapshot);
  const available = Math.max(0, bottom - top);
  if (editor || rect.top < top || rect.bottom > bottom) {
    const desiredTop = editor || rect.height > available ? top : top + (available - rect.height) / 2;
    restoreScroll({ ...snapshot, top: snapshot.top + rect.top - desiredTop });
  }
  element.focus({preventScroll: true});
}

function revealEditorField(root: HTMLElement | null, key: string, message?: string) {
  const section = Array.from(root?.querySelectorAll<HTMLElement>('[data-editor-field]') ?? []).find(el => el.dataset.editorField === key);
  if (!section) return;
  // Additional-information findings name their Excel column, e.g. "Date of birth (column AG): …": go to that value.
  if (section.tagName === 'DETAILS') (section as HTMLDetailsElement).open = true;
  const column = key === 'extraFields' ? /\(column ([A-Z]{1,3})\)/.exec(message ?? '')?.[1] : undefined;
  const field = (column && section.querySelector<HTMLElement>(`[data-extra-column="${column}"]`)) || section;
  // Reveal hidden controls before measuring/focusing a requested field.
  let parent = field.parentElement;
  while (parent) { if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true; parent = parent.parentElement; }
  if (key === 'reportingTarget' || key === 'duplicateReview') { const details=field.querySelector<HTMLDetailsElement>(key === 'reportingTarget' ? '[data-reporting-chooser]' : 'details'); if(details) details.open=true; }
  const scroll = scrollSnapshot(field), bounds = viewportBounds(scroll);
  const toolbar = root?.closest('[data-onboarding-page]')?.querySelector<HTMLElement>('[data-editor-toolbar]')?.getBoundingClientRect();
  const bottom = toolbar && toolbar.top > bounds.top && toolbar.top < bounds.bottom ? toolbar.top - 16 : bounds.bottom;
  const rect = field.getBoundingClientRect();
  const desired = bounds.top + Math.max(0, Math.min(48, (bottom - bounds.top - rect.height) / 2));
  restoreScroll({...scroll, top: scroll.top + rect.top - desired});
  (field.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') ?? field).focus({preventScroll: true});
}

const FEEDBACK_LINK = 'rounded px-1 font-medium underline underline-offset-2 text-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50';

/** True on phone-width screens (below Tailwind's sm breakpoint), where bottom bars combine into one dock. */
function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 639.98px)');
    const update = () => setPhone(query.matches);
    update(); query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

function SaveFeedback({ notice, hasReturn, disabled, onView, onDismiss, onInvite, compact = false, extra, closeable = false }: {
  notice: SaveNotice; hasReturn: boolean; disabled: boolean; onView: () => void; onDismiss: () => void;
  /** Compact form with no record open: a ✕ on the line (there's no Close record button then). In the dock: Dismiss under More. */
  closeable?: boolean;
  /** Compact form: Return / View links, shown under "More" so they never widen the line. */
  extra?: ReactNode;
  /** Opens the invitation dialog for this import's registered employees. */
  onInvite?: () => void;
  /** One line with More / ✕, for the phone's bottom dock. */
  compact?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const remaining = useRef(7000);
  const automatic = notice.ready && !notice.showView && !hasReturn && !notice.invite;
  useEffect(() => {
    if (!automatic || hovered || focused) return;
    const started = Date.now();
    const timer = window.setTimeout(onDismiss, remaining.current);
    return () => { window.clearTimeout(timer); remaining.current = Math.max(0, remaining.current - (Date.now() - started)); };
  }, [automatic, hovered, focused, onDismiss]);
  const line = notice.id ? `${notice.name} · ${notice.action}${notice.status ? ` · ${notice.status}` : ''}${notice.moved ? ' · Position changed' : ''}` : notice.summary;
  const invite = !!notice.invite && onInvite && <Button variant="ghost" type="button" disabled={disabled} onClick={onInvite} data-invite-offer
    className={`h-auto whitespace-normal ${compact ? 'shrink-0 ' : 'mr-3 '}${FEEDBACK_LINK}`}>Invite them</Button>;
  const view = notice.id && notice.showView && <Button variant="ghost" type="button" disabled={disabled} onClick={onView} className={`h-auto whitespace-normal mr-3 ${FEEDBACK_LINK}`}>View {notice.name}</Button>;
  const reporting = notice.reporting && <details className="mt-1 space-y-1 break-words text-xs" data-reporting-feedback>
      <summary className="cursor-pointer font-semibold">{notice.reporting.title}</summary>
      {notice.reporting.before && <p>From: {notice.reporting.before}<br />To: {notice.reporting.after}</p>}
      {notice.reporting.note && <p>{notice.reporting.note}</p>}
      {!!notice.reporting.otherCount && <p>{notice.reporting.otherCount} other {notice.reporting.otherCount === 1 ? 'record has an updated reporting chain' : 'records have updated reporting chains'}.</p>}
    </details>;
  const handlers = { onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false),
    onFocusCapture: () => setFocused(true),
    onBlurCapture: (event: FocusEvent<HTMLDivElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); } };
  if (compact) {
    // Phones: the outcome first ("Saved · Needs fixing · Name…"), so a cut-short line still says what happened.
    const shortLine = notice.id ? `${notice.action}${notice.status ? ` · ${notice.status}` : ''}${notice.moved ? ' · Moved' : ''} · ${notice.name}` : notice.summary;
    return <div className="min-w-0 text-[11px] text-foreground" {...handlers}>
      <div className={`flex gap-2 ${expanded ? 'items-start' : 'items-center'}`}>
        <p className={`min-w-0 flex-1 ${expanded ? 'break-words' : 'truncate'}`} title={expanded ? undefined : shortLine}>{shortLine}</p>
        {invite}
        <Button variant="ghost" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)} className="shrink-0 font-semibold text-muted-foreground underline h-auto whitespace-normal">{expanded ? 'Less' : 'More'}</Button>
        {closeable && <Button variant="ghost" type="button" onClick={onDismiss} aria-label="Dismiss message" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted h-auto whitespace-normal"><X className="h-3.5 w-3.5" /></Button>}
      </div>
      {expanded && <div className="break-words pb-1 [&_a]:block [&_button]:block [&_button]:text-left">
        {notice.id && notice.summary && <p className="text-muted-foreground">{notice.summary}</p>}
        {reporting}
        {view}
        {extra}
        {!closeable && <Button variant="ghost" type="button" onClick={onDismiss} className="py-0.5 text-muted-foreground underline h-auto whitespace-normal">Dismiss</Button>}
      </div>}
    </div>;
  }
  return <div className="p-2 text-xs text-foreground" {...handlers}>
    {notice.summary && <p>{notice.summary}</p>}
    {notice.id && <p>{line}</p>}
    {reporting}
    {view}
    {invite}
    <Button variant="ghost" type="button" onClick={onDismiss} className="text-muted-foreground underline h-auto whitespace-normal" aria-label="Dismiss save notification">Dismiss</Button>
  </div>;
}

function RecordEditor({
  record, batch, actorRole, required, toolbarHost, onSave, onSaved, onSaveHod, onHodSaved, onConfirmDuplicate, onUndoDuplicate, reviewReturnTo, onVisit, onRefreshDuplicates, onExclude, onInclude, onManageColumns, saving, exclusionError, inclusionError, reportingOptions, reportingResolution, reportingSuggestions = [], onDirtyChange, reviewSequence = 0, onClose, phoneNotice = null, phoneReturn = null,
}: {
  record: OnboardingRecord;
  batch: OnboardingBatchDetail;
  actorRole?: string;
  toolbarHost: HTMLDivElement | null;
  reportingOptions: ReportingOption[];
  reportingSuggestions?: PersonSuggestion[];
  onDirtyChange: (dirty: boolean) => void;
  reviewSequence?: number;
  reportingResolution?: ReportingResolution;
  onSave: (data: UpdateOnboardingRecordPayload) => Promise<OnboardingBatchDetail>;
  onSaved: (updated: OnboardingBatchDetail) => void;
  onSaveHod: (target: string, expectedVersion: string) => Promise<OnboardingBatchDetail>;
  onHodSaved: (updated: OnboardingBatchDetail) => void;
  onConfirmDuplicate: (token: string) => Promise<void>;
  onUndoDuplicate: (token: string) => Promise<void>;
  reviewReturnTo: string | null;
  onVisit: (id: string) => void;
  onRefreshDuplicates: () => void;
  onExclude: (reason: string) => void;
  onInclude: () => void;
  /** Opens the import-wide column destinations. */
  onManageColumns?: () => void;
  saving: boolean;
  exclusionError?: string;
  inclusionError?: string;
  required: Set<Exclude<keyof UpdateOnboardingRecordPayload, "extraFields">>;
  /** Close this record; `force` skips the page's unsaved-changes question (already answered here). */
  onClose: (options?: { force?: boolean }) => void;
  /** Phones: the last save message, shown in the dock's status line instead of "Editing …". */
  phoneNotice?: ReactNode;
  /** Phones, no message showing: a short "Return" link at the end of "Editing Name". */
  phoneReturn?: ReactNode;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [highlightReview, setHighlightReview] = useState(false);
  const [reviewRequest, setReviewRequest] = useState(0);
  function makeDraft(source: OnboardingRecord, options: ReportingOption[], resolution?: ReportingResolution, people = batch.peopleLinks?.byRecord[source.id]): UpdateOnboardingRecordPayload {
    const initial: UpdateOnboardingRecordPayload = {};
    for (const { key } of EDITABLE_FIELDS) {
      initial[key] = (source[key as keyof OnboardingRecord] as string | null) ?? "";
    }
    for (const slot of [1, 2] as const) {
      const employeeId = source[`reliever${slot}EmployeeId`], recordId = source[`reliever${slot}RecordId`];
      initial[`reliever${slot}Target`] = employeeId || recordId
        ? (slot === 1 ? people?.first.target : people?.second.target) ?? (employeeId ? `employee:${employeeId}` : `record:${recordId}`) : '';
    }
    initial.extraFields = source.extraFields ?? [];
    initial.reportingTarget = reportingTarget(source, resolution);
    const selected = options.find(o => o.target === initial.reportingTarget);
    if (isReportingBody(initial.reportingTarget)) {
      initial.reportingToName = '';
      initial.reportingToDesignation = reportingBodyLabel(initial.reportingTarget)!;
    } else if (selected) {
      initial.reportingToName = selected.name;
      initial.reportingToDesignation = selected.designation;
    }
    return initial;
  }
  const [baseline, setBaseline] = useState(() => makeDraft(record, reportingOptions, reportingResolution));
  const [draft, setDraft] = useState<UpdateOnboardingRecordPayload>(() => baseline);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [hodDirty, setHodDirty] = useState(false);
  const dirty = Object.keys(draft).some(key => JSON.stringify(draft[key as keyof UpdateOnboardingRecordPayload]) !== JSON.stringify(baseline[key as keyof UpdateOnboardingRecordPayload]));
  useEffect(() => { onDirtyChange(dirty || hodDirty); }, [dirty, hodDirty, onDirtyChange]);
  // A background refresh may update saved findings; never overwrite an unsaved draft.
  useEffect(() => {
    if (dirty) return;
    const next = makeDraft(record, reportingOptions, reportingResolution);
    setBaseline(next); setDraft(next);
  }, [record, reportingOptions, reportingResolution]);
  function choosePerson(target: string) {
    setHighlightReview(false);
    const person = reportingOptions.find(o => o.target === target);
    setFeedback(null);
    const chooser = editorRef.current?.querySelector<HTMLDetailsElement>('[data-reporting-chooser]');
    if (chooser && target) { chooser.open = false; chooser.querySelector('summary')?.focus({preventScroll:true}); }
    setDraft(d => ({ ...d, reportingTarget: target,
      reportingToName: isReportingBody(target) ? '' : person?.name ?? d.reportingToName,
      reportingToDesignation: isReportingBody(target) ? reportingBodyLabel(target)! : person?.designation ?? d.reportingToDesignation,
    }));
  }
  async function saveDraft(): Promise<boolean> {
    if (hodDirty) { setFeedback('Save or discard the department HOD change first.'); return false; }
    setFeedback(null);
    try {
      const updated = await onSave({ ...draft });
      const saved = updated.records.find(r => r.id === record.id);
      if (!saved) throw new Error('Saved record was not returned. Refresh before continuing.');
      const next = makeDraft(saved, updated.hierarchy.options, updated.hierarchy.byRecord[saved.id], updated.peopleLinks?.byRecord[saved.id]);
      setBaseline(next); setDraft(next); onDirtyChange(false);
      // The action notice already confirms success; adding another banner here shifts the fields after scrolling was restored.
      setFeedback(null);
      // Commit the new batch and viewport together with the clean draft.
      onSaved(updated);
      return true;
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not save. Your edits are still here.');
      return false;
    }
  }
  // Closing: straight away when nothing is unsaved; otherwise ask Save & close / Discard / Keep editing.
  const [closeAsk, setCloseAsk] = useState(false);
  // Discard from the dock asks first, like Close does.
  const [discardAsk, setDiscardAsk] = useState(false);
  function requestClose() {
    if (saving) return;
    if (dirty || hodDirty) setCloseAsk(true); else onClose();
  }
  async function saveAndClose() {
    const saved = await saveDraft();
    setCloseAsk(false);
    if (saved) onClose({ force: true });
  }
  function discardAndClose() {
    setCloseAsk(false); setDraft(baseline); onClose({ force: true });
  }
  // Escape closes the record (PC), unless a dialog or menu is open or focus is elsewhere on the page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || closeAsk) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      const active = document.activeElement;
      if (active && active !== document.body && !editorRef.current?.contains(active) && !active.closest('[data-editor-toolbar]')) return;
      event.preventDefault();
      requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  const [reason, setReason] = useState("");

  const currentReporting = makeDraft(record, reportingOptions, reportingResolution);
  const findings = editorFindings(record, draft, required, currentReporting, reportingResolution);
  const issueOrder = ['reportingTarget', ...EDITABLE_FIELDS.map(field => field.key),
    ...[...findings.keys()].filter(key => key !== 'reportingTarget' && !EDITABLE_FIELDS.some(field => field.key === key))];
  // Blocking issues in field order. Changed ones stay in the list (marked) so the count doesn't jump while you fix.
  const issueList = issueOrder.flatMap(key => (findings.get(key) ?? [])
    .filter(finding => !finding.warning).map(finding => ({key, message: finding.message, stale: finding.stale})));
  const currentIssues = issueList.filter(issue => !issue.stale);
  const warningIssues = issueOrder.flatMap(key => (findings.get(key) ?? [])
    .filter(finding => finding.warning && !finding.stale).map(finding => ({key, message: finding.message})));
  const staleCount = issueList.length - currentIssues.length;
  const hasReview = issueList.length > 0 || warningIssues.length > 0;
  // "Review issues" shows the list once per save; after that the same button steps through the issues.
  const [stepping, setStepping] = useState(false);
  const [position, setPosition] = useState(-1);
  const goToIssue = (index: number) => {
    const issue = issueList[index];
    if (!issue) return;
    setHighlightReview(false); setStepping(true); setPosition(index);
    revealEditorField(editorRef.current, issue.key, issue.message);
  };
  function nextIssue() {
    for (let step = 1; step <= issueList.length; step++) {
      const index = (position + step + issueList.length) % issueList.length;
      if (!issueList[index].stale) { goToIssue(index); return; }
    }
  }
  // Each completed action can draw attention once; editing never restarts the highlight.
  useEffect(() => {
    setHighlightReview(!!reviewSequence && record.status === 'NEEDS_FIXING' && currentIssues.length > 0);
    setStepping(false); setPosition(-1);
    const timer = window.setTimeout(() => setHighlightReview(false), 6000);
    return () => window.clearTimeout(timer);
  }, [reviewSequence]);
  function reviewIssues() {
    setHighlightReview(false);
    setReviewRequest(request => request + 1);
    setStepping(true); setPosition(-1);
  }
  useLayoutEffect(() => {
    if (!reviewRequest || !summaryRef.current) return;
    // Reveal after the summary is mounted, including when Review is clicked again.
    const row = editorRef.current?.closest('tr')?.previousElementSibling;
    if (row instanceof HTMLTableRowElement) revealSavedRow(row, true);
    summaryRef.current.focus({preventScroll: true});
  }, [reviewRequest]);
  const issueLabel = (key: string) => key === 'reportingTarget' ? 'Reporting person or top-level body'
    : key === 'extraFields' ? 'Additional imported information' : key === 'duplicateReview' ? 'Duplicate-person review' : EDITABLE_FIELDS.find(field => field.key === key)?.label ?? (key === 'registration' ? 'Registration' : 'Record');
  const fieldMessages = (key: string) => findings.get(key)?.length ? <ul id={`issues-${record.id}-${key}`} className="mt-1 space-y-1 text-xs" data-field-findings={key}>
    {findings.get(key)!.map((finding, index) => <li key={index} className={finding.stale ? 'text-muted-foreground' : finding.warning ? 'text-warning' : 'text-danger'}>{finding.stale && 'Last saved check: '}{finding.message}</li>)}
  </ul> : null;
  // Excluded records are read-only until put back in; registered ones are final.
  const excluded = record.status === "EXCLUDED";
  const locked = record.status === "REGISTERED" || excluded;
  const selectablePeople = reportingOptions.filter(o => o.target !== `record:${record.id}` && o.target !== `employee:${record.employeeId}`);
  const invalidSelection = !!draft.reportingTarget && !isReportingBody(draft.reportingTarget) && !selectablePeople.some(o => o.target === draft.reportingTarget);
  const selfSelected = draft.reportingTarget === `record:${record.id}` || (!!record.employeeId && draft.reportingTarget === `employee:${record.employeeId}`);
  const peopleLinks = batch.peopleLinks?.byRecord[record.id];
  const fieldOptions = batch.fieldOptions;
  const workOptions = useMemo(() => ({
    currentDepartment: fieldOptions?.departments.map(option => ({ value: option.name, disabled: !option.usable,
      detail: option.usable ? undefined : 'Ambiguous department — resolve in department setup' })) ?? [],
    jobDesignation: fieldOptions?.designations.map(option => ({ value: option.value,
      preferred: option.departments.some(department => editorValueKey(department) === editorValueKey(draft.currentDepartment)),
      detail: option.existing ? 'Used by registered employees' : 'From this import · not confirmed' })) ?? [],
  }), [fieldOptions, draft.currentDepartment]);
  const peopleOptions = batch.peopleLinks?.options ?? reportingOptions;
  const relieverOptions = peopleOptions.filter(p => p.target !== `record:${record.id}` && p.target !== `employee:${record.employeeId}`);
  function chooseReliever(slot: 1 | 2, target: string) {
    const person = peopleOptions.find(p => p.target === target);
    setDraft(d => ({...d, [`reliever${slot}Target`]: target,
      ...(target === 'NONE' ? {[`reliever${slot}Name`]: '', [`reliever${slot}Designation`]: ''}
        : person ? {[`reliever${slot}Name`]: person.name, [`reliever${slot}Designation`]: person.designation} : {})}));
    setFeedback(null);
  }
  const identities = reportingIdentities([batch]);
  const reportingEdited = identities.canonical(draft.reportingTarget ?? '') !== identities.canonical(currentReporting.reportingTarget ?? '')
    || (!draft.reportingTarget && (reportingText(draft.reportingToName) !== reportingText(currentReporting.reportingToName)
      || reportingText(draft.reportingToDesignation) !== reportingText(currentReporting.reportingToDesignation)));
  const currentReportingLabel = currentReporting.reportingTarget
    ? identities.label(currentReporting.reportingTarget, importedReportingLabel(record)) : `Unresolved: ${importedReportingLabel(record)}`;
  const proposedReportingLabel = draft.reportingTarget
    ? identities.label(draft.reportingTarget, importedReportingLabel(draft)) : `Resolve on save: ${importedReportingLabel(draft)}`;

  const actions = <div data-editor-toolbar data-viewport-anchor={`actions:${record.id}`} data-record-id={record.id}
        role="region" aria-label="Current record actions"
        className="pointer-events-none flex min-w-0 flex-wrap items-end justify-between gap-2">
        <span data-editor-identity title={[draft.firstName, draft.lastName, draft.employeeCode].filter(Boolean).join(' · ')}
          className="pointer-events-auto max-sm:hidden flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-sm sm:max-w-[40%]"><span className="truncate">Editing {[draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'record'}{draft.employeeCode ? ` · ${draft.employeeCode}` : ''}</span>{(dirty || hodDirty) && <span className="shrink-0 font-semibold text-warning"> · Unsaved</span>}</span>
        <div data-editor-action-buttons className="pointer-events-auto ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-md max-sm:w-max max-sm:max-w-[min(16rem,calc(100vw-1.5rem))] max-sm:flex-col max-sm:flex-nowrap max-sm:items-stretch">
        {/* Phones: the box is as wide as its widest line, at most 16rem; longer text is cut short (More shows it). */}
        <div data-editor-phone-status className="sm:hidden min-w-0 px-1 text-[11px] text-muted-foreground">
          {dirty || hodDirty
            ? <p className="flex min-w-0 items-center gap-1"><span className="min-w-0 truncate">Editing {[draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'record'}</span>
                <span aria-label="unsaved changes" className="shrink-0 font-bold text-warning">•</span>
                {dirty && <><span aria-hidden="true">·</span><Button variant="ghost" type="button" disabled={saving} onClick={() => setDiscardAsk(true)} className="shrink-0 font-semibold text-foreground underline h-auto whitespace-normal">Discard</Button></>}</p>
            : phoneNotice ?? <p className="flex min-w-0 items-center gap-1"><span className="min-w-0 truncate">Editing {[draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'record'}{draft.employeeCode ? ` · ${draft.employeeCode}` : ''}</span>
                {phoneReturn && <><span aria-hidden="true">·</span>{phoneReturn}</>}</p>}
        </div>
        <div className="flex items-center justify-end gap-1.5">
        {!locked && hasReview && <Button variant="ghost" type="button" disabled={saving || (stepping && currentIssues.length === 0 && issueList.length > 0)}
          onClick={stepping ? nextIssue : reviewIssues} data-review-button={stepping ? 'next' : 'review'}
          aria-expanded={!stepping ? reviewRequest > 0 : undefined} aria-controls={reviewRequest > 0 ? `review-summary-${record.id}` : undefined}
          data-review-highlighted={highlightReview || undefined}
          className={`h-auto whitespace-normal rounded-lg border-2 px-3 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 ${highlightReview
            ? 'border-primary bg-primary/10 text-primary shadow-[0_0_0_3px_rgba(126,34,206,0.18)]'
            : 'border-border text-foreground hover:bg-muted'}`}>
          {!stepping ? <>Review issues{currentIssues.length > 0 && ` · ${currentIssues.length}`}</>
            : currentIssues.length === 0 && issueList.length > 0 ? 'All changed · Save to check'
            : <>Next issue{position >= 0 ? ` · ${position + 1}/${issueList.length}` : ' ›'}</>}
        </Button>}
        {!locked && <Button variant="default" type="button" onClick={() => void saveDraft()} disabled={saving || hodDirty} data-editor-save
          className={`h-auto whitespace-normal inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 ${dirty ? '' : 'max-sm:hidden'}`}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          <span className="max-sm:hidden">Save &amp; re-validate</span><span className="sm:hidden">Save</span>
        </Button>}
        <Button variant="ghost" type="button" onClick={requestClose} disabled={saving} aria-label="Close record" title="Close record (Esc)" data-editor-close
          className={`whitespace-normal inline-flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40 max-sm:px-2.5 ${dirty && !locked ? 'max-sm:hidden' : ''}`}>
          <X aria-hidden="true" className="h-3.5 w-3.5" /><span className="max-sm:hidden">Close</span>
        </Button>
        </div>
        </div>
      </div>;

  return (
    <div ref={editorRef} data-record-editor={record.id} className="max-sm:max-w-[calc(100vw-3rem)] bg-info-subtle/40 border-b-2 border-border px-3 sm:px-5 py-4 space-y-4">
      {excluded && <div data-excluded-banner className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm">
        <div className="min-w-0">
          <p className="font-semibold text-foreground">Excluded · read-only</p>
          {record.exclusionReason && <p className="mt-0.5 text-xs text-muted-foreground break-words">Reason: {record.exclusionReason}</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">Put this record back in to edit, validate or register it.</p>
          {inclusionError && <p role="alert" className="mt-1 text-xs text-danger">{inclusionError}</p>}
        </div>
        <Button variant="ghost" type="button" onClick={onInclude} disabled={saving}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted disabled:opacity-50 h-auto whitespace-normal">
          <Undo2 className="h-3.5 w-3.5" /> Put back in
        </Button>
      </div>}
      {hodDirty && <p role="status" className="rounded-lg border border-primary/50 bg-primary/10 p-3 text-sm text-primary">Save or discard the department HOD change before editing this record.</p>}
      {dirty && <p data-record-unsaved role="status" className="text-xs text-warning">Unsaved edits. Save &amp; re-validate this record before using batch actions. Status and findings reflect the last save.</p>}
      {feedback && <p role="alert" className="rounded-lg border border-danger/30 p-3 text-sm text-danger">{feedback}</p>}
      {hasReview && reviewRequest > 0 && <div ref={summaryRef} id={`review-summary-${record.id}`} data-review-summary tabIndex={-1} aria-labelledby={`review-title-${record.id}`}
        className={`rounded-lg border bg-card p-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${currentIssues.length ? 'border-danger/30' : 'border-warning/30'}`}>
        <h3 id={`review-title-${record.id}`} className="font-semibold text-foreground">
          {currentIssues.length ? `${currentIssues.length} ${currentIssues.length === 1 ? 'issue' : 'issues'} to review` : issueList.length ? 'Edits awaiting validation' : 'No blocking issues'}
        </h3>
        {issueList.length > 0 && <>
          <p className="mt-1 text-xs text-muted-foreground">Select an issue to go to its field; then use Next issue.</p>
          <ul className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2">
            {issueList.map((issue, index) => <li key={`${issue.key}:${index}`} data-issue-changed={issue.stale || undefined}
              className={`min-w-0 text-xs break-words ${issue.stale ? 'text-muted-foreground' : 'text-danger'}`}>
              {issue.stale && <span aria-label="changed">✓ </span>}
              {issue.key === 'extraFields' || issue.key === 'reportingTarget' || issue.key === 'duplicateReview' || EDITABLE_FIELDS.some(field => field.key === issue.key)
                ? <Button variant="ghost" type="button" disabled={saving} className={`h-auto whitespace-normal text-left font-semibold underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 ${issue.stale ? '' : 'hover:text-danger'}`}
                    onClick={() => goToIssue(index)}>
                    {issueLabel(issue.key)}: {issue.message}
                  </Button>
                : <span><strong>{issueLabel(issue.key)}:</strong> {issue.message}</span>}
            </li>)}
          </ul>
        </>}
        {warningIssues.length > 0 && <div className="mt-3" data-review-warnings>
          <h4 className="text-xs font-semibold text-warning">{warningIssues.length} {warningIssues.length === 1 ? 'warning' : 'warnings'}: don’t block registration</h4>
          <ul className="mt-1 space-y-1">
            {warningIssues.map((issue, index) => <li key={`${issue.key}:w${index}`} className="min-w-0 text-xs text-warning break-words">
              <Button variant="ghost" type="button" disabled={saving} className="text-left underline underline-offset-2 disabled:opacity-50 h-auto whitespace-normal"
                onClick={() => revealEditorField(editorRef.current, issue.key, issue.message)}>{issueLabel(issue.key)}: {issue.message}</Button>
            </li>)}
          </ul>
        </div>}
        {!!staleCount && <p className="mt-2 text-xs text-muted-foreground">Edited fields still need validation. Save &amp; re-validate to refresh their findings.</p>}
      </div>}
      {record.status !== 'REGISTERED' && record.status !== 'EXCLUDED' && <OnboardingDuplicateReview
        review={record.duplicateReview} batchId={batch.id} recordId={record.id} returnTo={reviewReturnTo} dirty={dirty || hodDirty} disabled={saving}
        onConfirm={onConfirmDuplicate} onUndo={onUndoDuplicate} onVisit={onVisit} onRefresh={onRefreshDuplicates} />}
      <div className="space-y-2" data-viewport-anchor={`manager:${record.id}`} data-record-id={record.id} data-editor-field="reportingTarget" tabIndex={-1}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-foreground">Reporting to</h3>{reportingEdited && <span className="text-xs text-warning">Unsaved change</span>}</div>
        {isReportingBody(draft.reportingTarget) ? <p className="text-sm font-semibold text-foreground">{reportingBodyLabel(draft.reportingTarget)}</p> : selectablePeople.find(person=>person.target===draft.reportingTarget)
          ? <PersonSummary person={selectablePeople.find(person=>person.target===draft.reportingTarget)!} returnTo={reviewRecordHref(batch.id, record.id, reviewReturnTo)} />
          : <p className="text-sm text-foreground">{draft.reportingToName ? `Imported: ${draft.reportingToName} · ${draft.reportingToDesignation || 'Job title missing'}` : 'Choose a reporting person or top-level body.'}</p>}
        {!locked && <details data-reporting-chooser className="text-xs text-foreground">
          <summary className="cursor-pointer font-semibold text-primary underline underline-offset-2">{draft.reportingTarget ? 'Change reporting person' : 'Choose or correct reporting person'}</summary>
          <div className="mt-2 space-y-2 rounded-lg border border-border bg-card p-3">
        <PersonLinkPicker id={`manager-${record.id}`} label="Reporting person or top-level body" value={draft.reportingTarget ?? ''}
          options={selectablePeople} allowImported allowBoard invalid={invalidSelection || findings.get('reportingTarget')?.some(f => !f.stale)} describedBy={findings.get('reportingTarget')?.length ? `issues-${record.id}-reportingTarget` : undefined} disabled={locked || saving || hodDirty} onChange={choosePerson} />
        {!draft.reportingTarget && <div className="grid gap-2 sm:grid-cols-2">{(['reportingToName','reportingToDesignation'] as const).map(key=><div key={key} data-editor-field={key} tabIndex={-1}>
          <label htmlFor={`field-${record.id}-${key}`} className="block text-xs font-semibold">{key === 'reportingToName' ? 'Imported reporting name' : 'Imported reporting job title'}</label>
          <Input id={`field-${record.id}-${key}`} value={draft[key] ?? ''} disabled={locked || saving || hodDirty} aria-invalid={findings.get(key)?.some(f=>!f.stale) || undefined}
            aria-required={required.has(key) && !(key === 'reportingToName' && ['board','boardofdirectors'].includes(editorValueKey(draft.reportingToDesignation))) || undefined}
            aria-describedby={findings.has(key) ? `issues-${record.id}-${key}` : undefined}
            onChange={e=>{setHighlightReview(false);setFeedback(null);setDraft(d=>({...d,[key]:e.target.value}));}}
            className="mt-1 w-full rounded border border-border px-3 py-2 text-sm" />{fieldMessages(key)}
        </div>)}</div>}
        <p className="text-xs text-muted-foreground">Save &amp; re-validate the record to apply this choice.</p>
        </div></details>}

        {invalidSelection && <p className="text-xs text-danger">{selfSelected ? 'Invalid: a person cannot report to themselves.' : 'Previously selected person is unavailable; choose again.'}</p>}
        {fieldMessages('reportingTarget')}
        {!draft.reportingTarget && (['reportingToName','reportingToDesignation'] as const).some(key=>findings.get(key)?.some(f=>!f.stale)) && <p className="text-xs text-danger">Imported reporting details need correction. Choose or correct the reporting person above.</p>}
        {!locked && reportingEdited && <div className="rounded-lg border border-warning/30 bg-card p-3 text-xs text-foreground space-y-1 break-words"
          role="status" aria-live="polite" data-reporting-preview>
          <p className="font-semibold text-warning">Reporting change · Unsaved</p>
          <p>Current: {currentReportingLabel}</p>
          <p>Proposed: {proposedReportingLabel}</p>
          <p className="text-muted-foreground">The reporting relationship will be checked when you save.</p>
        </div>}
        {!locked && !dirty && !draft.reportingTarget && <PersonSuggestions label="reporting person" candidates={reportingSuggestions}
          importedName={record.reportingToName} importedDesignation={record.reportingToDesignation} disabled={saving || hodDirty}
          onChoose={choosePerson} />}
        {reportingResolution?.errorScope === 'UPSTREAM' && reportingResolution.error && <details className="text-xs text-warning"><summary className="cursor-pointer">{dirty && 'Last saved check: '}Manager selected · wider reporting chain needs attention</summary><p className="mt-1">{reportingResolution.error}</p></details>}
        {!reportingResolution?.error && reportingResolution?.warning && <details className="text-xs text-warning"><summary className="cursor-pointer">{dirty && 'Last saved check: '}Reporting details</summary><p>{reportingResolution.warning}</p></details>}
        {locked && record.employeeId && <Link className="inline-block text-sm text-info underline" href={`/ems/employees/${record.employeeId}#reporting-manager`}>View or correct reporting assignment on employee profile</Link>}
      </div>
      {peopleLinks && <>
        <DepartmentHodEditor recordId={record.id} returnTo={reviewRecordHref(batch.id, record.id, reviewReturnTo)} hod={peopleLinks.hod} options={peopleOptions} directory={batch.peopleLinks?.hodDirectory} evidence={batch.peopleLinks?.hodEvidence?.[peopleLinks.hod.evidenceKey ?? '']}
          importedName={record.hodName} importedDesignation={record.hodDesignation}
          disabled={locked || record.status === 'EXCLUDED' || saving} recordDirty={dirty}
          onDirtyChange={setHodDirty} onSave={onSaveHod} onSaved={updated => {setHodDirty(false); onHodSaved(updated);}} />
      </>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {EDITABLE_FIELDS.filter(field => !['reportingToName','reportingToDesignation'].includes(field.key) && (!peopleLinks || !["hodName", "hodDesignation", "reliever1Name", "reliever1Designation", "reliever2Name", "reliever2Designation"].includes(field.key))).map(({ key, label }) => {
          const choices = EDITOR_CHOICES[key];
          const selected = choices ? editorChoice(key, draft[key]) : '';
          const reporting = key === 'reportingToName' || key === 'reportingToDesignation';
          const requiredHere = required.has(key) && !(reporting && draft.reportingTarget)
            && !(key === 'reportingToName' && ['board', 'boardofdirectors'].includes(editorValueKey(draft.reportingToDesignation)));
          const props = {
            id: `field-${record.id}-${key}`,
            disabled: locked || saving || hodDirty || (!!draft.reportingTarget && reporting) || (/^reliever[12](Name|Designation)$/.test(key) && !!draft[`reliever${key.includes("1") ? 1 : 2}Target`]),
            'aria-required': requiredHere || undefined,
            'aria-invalid': findings.get(key)?.some(finding => !finding.stale) || undefined,
            'aria-describedby': [findings.has(key) ? `issues-${record.id}-${key}` : '', ['companyCode', 'firstName', 'lastName', 'currentDepartment', 'jobDesignation', 'beesAccessLevel'].includes(key) ? `help-${record.id}-${key}` : ''].filter(Boolean).join(' ') || undefined,
            className: `mt-1 w-full min-w-0 px-3 py-2 rounded-lg border text-sm bg-card disabled:bg-muted focus:outline-none focus:ring-2 focus:ring-ring/30 ${findings.get(key)?.some(finding => !finding.stale) ? 'border-danger/50' : 'border-border'}`,
            onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setHighlightReview(false); setFeedback(null); setDraft(d => ({...d, [key]: event.target.value})); },
          };
          const groupTitle = key === 'companyCode' ? 'Identity' : key === 'mobileNumber' ? 'Contact details'
            : key === 'plantBranchCode' ? 'Work and access' : key === 'hodName' ? 'HOD and relievers' : null;
          return <Fragment key={key}>
          {groupTitle && <h3 className="col-span-full border-b border-border pb-2 pt-2 text-sm font-semibold text-foreground">{groupTitle}</h3>}
          <div className="min-w-0" data-viewport-anchor={`field:${record.id}:${key}`} data-record-id={record.id} data-editor-field={key} tabIndex={-1}>
            <label htmlFor={props.id} className="text-xs font-semibold text-foreground">
              {label}
            </label>
            {requiredHere && <span aria-hidden="true" className="text-[11px] font-semibold text-danger"> *</span>}
            {choices ? <NativeSelect {...props} value={selected}>
              <option value="">{key === 'beesAccessLevel' ? 'No suggestion (Employee)' : key === 'employmentStatus' ? 'Choose a status' : 'Not provided'}</option>
              {selected === '__imported__' && <option value="__imported__" disabled>Imported: {draft[key]} — not recognised</option>}
              {Object.entries(choices).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              {!['beesAccessLevel', 'fiveSLocationCategory', 'employmentStatus'].includes(key) && <option value="N/A">Not applicable (N/A)</option>}
            </NativeSelect> : (key === 'currentDepartment' || key === 'jobDesignation') ? <OnboardingWorkField {...props}
              value={draft[key] ?? ''} label={label} options={workOptions[key]}
              onChangeValue={value => { setHighlightReview(false); setFeedback(null); setDraft(d => ({...d, [key]: value})); }} />
              : <Input {...props} type="text" value={draft[key] ?? ''} />}
            {key === 'beesAccessLevel' && <p id={`help-${record.id}-${key}`} className="mt-1 text-xs text-muted-foreground">
              Everyone registers as Employee. Anything higher is a suggestion an Admin approves after registration.
              Account access is separate from job title and HOD assignment.
            </p>}
            {(key === 'firstName' || key === 'lastName') && <p id={`help-${record.id}-${key}`} className="mt-1 text-xs text-muted-foreground">At least 2 letters; spaces and punctuation do not count.</p>}
            {(key === 'currentDepartment' || key === 'jobDesignation') && <p id={`help-${record.id}-${key}`} className="mt-1 text-xs text-muted-foreground">
              {!fieldOptions ? 'Choices are unavailable. You can keep editing; save to validate.' : key === 'currentDepartment'
                ? 'Choose an existing organisation department. Changing it may require HOD review after saving.'
                : 'Choose a suggestion or type a new job title. Suggestions from this department appear first.'}
            </p>}
            {!(peopleLinks && /^reliever[12]Name$/.test(key)) && fieldMessages(key)}
            {key === 'fiveSLocationCategory' && <p className="mt-1 text-xs text-muted-foreground">Optional. Classifies the employee’s work location for 5S.</p>}
            {key === "companyCode" && (
              <p id={`help-${record.id}-${key}`} className="mt-1 text-xs font-normal normal-case tracking-normal text-muted-foreground">
                Optional. Enter the company code used in your existing records, if applicable.
              </p>
            )}
          </div></Fragment>;
        })}
      </div>

      <ImportedExtraFields fields={draft.extraFields ?? []} disabled={locked || saving || hodDirty}
        onManageColumns={locked || dirty ? undefined : onManageColumns}
        issues={(findings.get('extraFields') ?? []).filter(f => !f.stale && !f.warning).map(f => f.message)}
        warnings={(findings.get('extraFields') ?? []).filter(f => !f.stale && f.warning).map(f => f.message)}
        onChange={locked ? undefined : fields => { setFeedback(null); setHighlightReview(false); setDraft(d => ({...d, extraFields: fields})); }}
        registered={record.status === 'REGISTERED'} />

      {peopleLinks && <section aria-label="Relievers" className="space-y-3"><h3 className="text-sm font-semibold text-foreground">Relievers</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {([1, 2] as const).map(slot => <div key={slot} data-editor-field={`reliever${slot}Name`} tabIndex={-1} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <RelieverEditor returnTo={reviewRecordHref(batch.id, record.id, reviewReturnTo)} id={`reliever-${slot}-${record.id}`} label={slot === 1 ? 'First reliever' : 'Second reliever'}
              value={draft[`reliever${slot}Target`] ?? ''} options={relieverOptions} link={slot === 1 ? peopleLinks.first : peopleLinks.second}
              suggestionsCurrent={(draft[`reliever${slot}Name`] ?? '') === (record[`reliever${slot}Name`] ?? '') && (draft[`reliever${slot}Designation`] ?? '') === (record[`reliever${slot}Designation`] ?? '')}
              name={draft[`reliever${slot}Name`] ?? ''} designation={draft[`reliever${slot}Designation`] ?? ''} department={draft.currentDepartment}
              disabled={locked || saving || hodDirty} onChange={target => chooseReliever(slot, target)}
              onTextChange={(field, value) => {setHighlightReview(false);setFeedback(null);setDraft(d => ({...d, [`reliever${slot}${field}`]: value}));}} />
            {fieldMessages(`reliever${slot}Name`)}
            <div data-editor-field={`reliever${slot}Designation`} tabIndex={-1}>{fieldMessages(`reliever${slot}Designation`)}</div>
          </div>)}
        </div>
      </section>}

      {!locked && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border">
          {(
            <div className="flex flex-wrap items-center gap-2 ml-auto max-w-full">
              <div className="w-56 max-w-full">
                <Input
                  type="text"
                  disabled={saving}
                  aria-label="Reason for excluding"
                  aria-invalid={!!exclusionError}
                  aria-describedby={
                    exclusionError ? `exclude-error-${record.id}` : undefined
                  }
                  placeholder="Reason for excluding…"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-ring/20 ${
                    exclusionError ? "border-danger/50" : "border-border"
                  }`}
                />
                {exclusionError && (
                  <p
                    id={`exclude-error-${record.id}`}
                    role="alert"
                    className="mt-1 text-xs text-danger"
                  >
                    {exclusionError}
                  </p>
                )}
              </div>
              <Button variant="ghost"
                onClick={() => onExclude(reason)}
                disabled={saving || dirty || hodDirty}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-danger/30 text-danger hover:bg-danger-subtle disabled:opacity-50 h-auto whitespace-normal"
              >
                <Ban className="h-3.5 w-3.5" /> Exclude
              </Button>
            </div>
          )}
        </div>
      )}
      {toolbarHost ? createPortal(actions, toolbarHost) : actions}
      <ConfirmDialog open={discardAsk} title="Discard your unsaved edits?" message="The record goes back to how it was last saved."
        confirmLabel="Discard" keepLabel="Keep editing" tone="danger"
        onConfirm={() => { setDiscardAsk(false); setDraft(baseline); }} onClose={() => setDiscardAsk(false)} />
      <CloseRecordDialog open={closeAsk} name={[draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'this record'}
        saving={saving} canSave={!hodDirty} onSaveAndClose={() => void saveAndClose()} onDiscard={discardAndClose} onKeepEditing={() => setCloseAsk(false)} />
    </div>
  );
}

export default function EmsOnboardingBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { accessToken, user } = useAuthStore();
  const queryClient = useQueryClient();
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [progressOpen, setProgressOpen] = useState(false);
  const [editorToolbarHost, setEditorToolbarHost] = useState<HTMLDivElement | null>(null);
  const [lastRow, setLastRow] = useState<string | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const onDirtyChange = useCallback((dirty: boolean) => setEditorDirty(dirty), []);
  const [filters, setFilters] = useState<RecordFilters>(EMPTY_FILTERS);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  // Department, status, duplicate and reporting filters sit behind one "Filters" button next to the search.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [countryExpanded, setCountryExpanded] = useState(false);
  const countryToggleRef = useRef<HTMLButtonElement>(null);
  const focusCountryToggle = useRef(false);

  const pageRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const [viewportAction, setViewportAction] = useState<ViewportAction | null>(null);
  const [returnPoints, setReturnPoints] = useState<ReturnPoint[]>([]);
  const [externalReturn, setExternalReturn] = useState<string | null>(null);
  const focusedReviewLink = useRef<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<SaveNotice | null>(null);
  const [actionError, setActionError] = useState<{kind: string; message: string; recordId?: string} | null>(null);
  const noticeSequence = useRef(0);
  const saveBaseline = useRef<OnboardingBatchDetail | undefined>(undefined);
  const dismissNotice = useCallback(() => setSaveNotice(null), []);
  const mayLeaveEditor = () => !editorDirty || window.confirm('Discard the unsaved changes in the open record?');
  const returnPoint = (destination: string, name?: string): ReturnPoint => ({
    destination, name, openId: openRow, openStatus: batch?.records.find(r => r.id === openRow)?.status,
    page: pageNumber, pageSize, lastId: lastRow, viewport: captureViewport(pageRef.current), filters: {...filters}, revealedId,
  });
  /** Close the open record; `force` when the editor already asked about unsaved edits. Lands on its row. */
  const closeRow = (recordId: string, force = false) => {
    if (busy || openRow !== recordId || (!force && !mayLeaveEditor())) return;
    setEditorDirty(false); setOpenRow(null); setLastRow(recordId); setRevealedId(recordId);
    setViewportAction({kind: 'reveal', id: recordId, editor: false});
  };
  const toggleRow = (recordId: string) => {
    if (foregroundBusy || !mayLeaveEditor()) return;
    const nextOpen = openRow === recordId ? null : recordId;
    // Opening a different record yourself starts a new task: earlier "Return to …" points no longer apply.
    if (nextOpen && returnPoints.length && returnPoints[returnPoints.length - 1]?.openId !== nextOpen) setReturnPoints([]);
    setEditorDirty(false); setOpenRow(nextOpen); setLastRow(recordId); setRevealedId(recordId);
    setViewportAction({kind: 'reveal', id: recordId, editor: !!nextOpen});
  };
  const visitRow = (targetId: string, fromId?: string, reviewOrigin = false) => {
    if (foregroundBusy || !batch?.records.some(r => r.id === targetId) || !mayLeaveEditor()) return;
    if (fromId && fromId !== targetId) {
      const record = batch?.records.find(r => r.id === fromId);
      const point = returnPoint(`manager:${targetId}`, batch?.hierarchy.byRecord[fromId]?.chain?.[0]?.label || personFullName(record) || 'record');
      point.reviewOrigin = reviewOrigin;
      point.lastId = fromId;
      // Return to the clicked person even if another row was the nearest viewport anchor.
      if (reviewOrigin) {
        const rect = rowRefs.current.get(fromId)?.getBoundingClientRect();
        point.viewport = {...point.viewport, anchor: `row:${fromId}`, recordId: fromId,
          offset: rect ? Math.max(0, rect.top - viewportBounds(point.viewport.scroll).top) : 0};
      }
      setReturnPoints(points => [...points, point]);
    }
    setEditorDirty(false); setOpenRow(targetId); setLastRow(targetId); setRevealedId(targetId);
    setViewportAction({kind: 'reveal', id: targetId, editor: true});
  };
  const visitChartRecord = (recordId: string) => {
    if (foregroundBusy || !batch?.records.some(record => record.id === recordId) || !mayLeaveEditor()) return;
    const point = returnPoint('chart', 'hierarchy chart');
    point.viewport = {scroll: scrollSnapshot(pageRef.current), anchor: 'batch-hierarchy', offset: 0};
    setReturnPoints(points => [...points, point]);
    setEditorDirty(false); setOpenRow(recordId); setLastRow(recordId); setRevealedId(recordId);
    setViewportAction({kind: 'reveal', id: recordId, editor: true});
  };
  const viewSavedRow = () => {
    const record = batch?.records.find(r => r.id === saveNotice?.id);
    if (foregroundBusy || !saveNotice || !record || !mayLeaveEditor()) return;
    // Read the current status: a later validation may have changed the original notice's result.
    const nextOpen = record.status === 'NEEDS_FIXING' || record.status === 'DRAFT' ? record.id : null;
    const point = returnPoint(`notice:${saveNotice.sequence}`);
    if (returnPoints[returnPoints.length - 1]?.destination !== point.destination || openRow !== nextOpen || lastRow !== record.id) {
      setReturnPoints(points => [...points, point]);
    }
    setEditorDirty(false); setOpenRow(nextOpen); setLastRow(record.id); setRevealedId(record.id);
    setViewportAction({kind: 'reveal', id: record.id, editor: !!nextOpen});
  };
  const returnToRecord = (index = returnPoints.length - 1) => {
    const point = returnPoints[index];
    if (foregroundBusy || !point || !mayLeaveEditor()) return;
    const record = batch?.records.find(r => r.id === point.openId);
    const becameClosed = record && record.status !== point.openStatus && ['READY', 'EXCLUDED', 'REGISTERED'].includes(record.status);
    setEditorDirty(false);
    setOpenRow(record && !becameClosed ? record.id : null);
    setLastRow(point.lastId);
    const origin = point.viewport.recordId;
    const returnMatches = matchingRecordIds(batch, point.filters);
    setPageSize(point.pageSize);
    const returnRows = (batch?.records ?? []).filter(r => returnMatches.has(r.id) || r.id === origin || r.id === point.openId || r.id === point.revealedId);
    setPageNumber(recordPage(returnRows, origin ?? point.openId ?? undefined, point.pageSize) ?? point.page);
    setFilters(point.filters); setRevealedId(origin && !returnMatches.has(origin) ? origin : point.revealedId);
    setReturnPoints(points => points.slice(0, index));
    setViewportAction({kind: 'context', snapshot: point.viewport, focus: true});
  };

  const [countryDraft, setCountryDraft] = useState<string | null>(null);

  const queryKey = ["ems-onboarding-batch", id];

  const { data: batch, isLoading: loading, error: queryError } = useQuery({
    queryKey,
    queryFn: () => EmsService.getOnboardingBatch(id, accessToken!),
    enabled: !!accessToken,
  });

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    setExternalReturn(safeReviewReturn(search.get('returnTo')));
    if (!batch || batch.id !== id) return;
    const target = search.get('record');
    const key = `${id}:${target ?? ''}`;
    if (!target || focusedReviewLink.current === key) return;
    focusedReviewLink.current = key;
    const record = batch.records.find(r => r.id === target);
    if (!record) {
      setActionError({kind: 'review-link', message: 'The linked record is not available in this import.'});
      return;
    }
    const open = !['REGISTERED', 'EXCLUDED'].includes(record.status);
    setEditorDirty(false); setOpenRow(open ? record.id : null); setLastRow(record.id); setRevealedId(record.id);
    setViewportAction({kind: 'reveal', id: record.id, editor: open});
  }, [id, batch]);

  const { data: channelData, isPending: channelLoading, error: channelError, isFetching: channelFetching, refetch: refetchChannel } = useQuery({
    queryKey: ["ems-communication-channel"],
    queryFn: () => EmsService.getCommunicationChannel(accessToken!),
    enabled: !!accessToken,
  });
  const filterModel = useMemo(() => reportingFilterModel(batch), [batch]);
  const matchingIds = useMemo(() => matchingRecordIds(batch, filters, filterModel), [batch, filters, filterModel]);
  const filterActive = hasFilters(filters);
  // Read the filters from the page address once, then keep the address in step with them.
  const filtersRead = useRef(false);
  useEffect(() => {
    if (filtersRead.current) return;
    filtersRead.current = true;
    const found = filtersFromUrl(window.location.search);
    if (Object.keys(found).length) setFilters(current => ({...current, ...found}));
  }, []);
  useEffect(() => {
    if (!filtersRead.current) return;
    const params = new URLSearchParams(window.location.search);
    for (const [key, param] of Object.entries(FILTER_PARAMS) as [keyof typeof FILTER_PARAMS, string][]) {
      const value = String(filters[key] ?? '');
      if (value && value !== String(EMPTY_FILTERS[key])) params.set(param, value); else params.delete(param);
    }
    const next = `${window.location.pathname}${params.size ? `?${params}` : ''}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', next);
  }, [filters]);
  const changeFilters = (next: RecordFilters) => {
    if (foregroundBusy) return;
    // Preserve the open draft. If it falls outside the filters, show it explicitly as an extra row.
    setFilters(next); setRevealedId(null); setPageNumber(1);
  };
  // Values to sort out → Show: the list switches to that value's records and scrolls to it; Hide puts the earlier view back.
  const [valueShow, setValueShow] = useState<{ previous: RecordFilters } | null>(null);
  const scrollTo = (selector: string) => requestAnimationFrame(() =>
    document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const showValue = (group: ValueFixGroup) => {
    if (foregroundBusy) return;
    const previous = valueShow?.previous ?? filters;
    setValueShow({ previous });
    changeFilters({ ...EMPTY_FILTERS, value: { field: group.field, key: group.key, label: group.value } });
    scrollTo('[data-viewport-anchor="batch-filters"]');
  };
  const hideValue = (scroll = true) => {
    if (!valueShow || foregroundBusy) return;
    changeFilters(valueShow.previous); setValueShow(null);
    if (scroll) scrollTo('[data-value-fixes]');
  };
  // Another filter replaced the value view: forget the saved view.
  useEffect(() => { if (!filters.value && valueShow) setValueShow(null); }, [filters.value, valueShow]);
  const hideExtraRecords = () => {
    if (busy) return;
    if (openRow && !matchingIds.has(openRow)) {
      if (!mayLeaveEditor()) return;
      setEditorDirty(false); setOpenRow(null);
    }
    setRevealedId(null);
    setViewportAction({kind: 'context', snapshot: {scroll: scrollSnapshot(pageRef.current), anchor: 'batch-filters', offset: 0}});
  };
  useLayoutEffect(() => {
    const root = pageRef.current;
    const toolbar = root?.querySelector<HTMLElement>('[data-editor-toolbar]');
    const update = () => {
      const rect = toolbar?.getBoundingClientRect();
      root?.style.setProperty('--ems-editor-clearance', `${rect && rect.height > 0 ? Math.ceil(rect.height) + 28 : 0}px`);
      const visible = rect && rect.top < window.innerHeight && rect.bottom > window.innerHeight / 2;
      root?.style.setProperty('--ems-feedback-bottom', `${visible ? Math.max(16, window.innerHeight - rect.top + 12) : 16}px`);
    };
    update();
    window.addEventListener('scroll', update, true); window.addEventListener('resize', update);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : undefined;
    if (toolbar) observer?.observe(toolbar);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); observer?.disconnect(); };
  }, [openRow, batch, saveNotice, filters, revealedId]);
  useLayoutEffect(() => {
    if (!viewportAction) return;
    // Mount the destination page before reading its row geometry.
    if (viewportAction.kind === 'reveal') {
      const targetPage = recordPage(displayedRecords, viewportAction.id, pageSize);
      if (targetPage !== null && targetPage !== pagination.page) { setPageNumber(targetPage); return; }
    }
    if (viewportAction.kind === 'context') restoreViewport(pageRef.current, viewportAction.snapshot, viewportAction.focus);
    else revealSavedRow(rowRefs.current.get(viewportAction.id), viewportAction.editor);
    setViewportAction(null);
  }, [viewportAction, batch, openRow, filters, revealedId, pageNumber, pageSize]);

  const required = requiredFields(channelData?.communicationChannel ?? null);
  const beginAction = () => { setActionError(null); setSaveNotice(null); };
  const failedAction = (kind: string, error: Error, recordId?: string) => setActionError({kind, recordId, message: error.message || 'Could not complete this action. Please try again.'});
  const recordName = (updated: OnboardingBatchDetail, record: OnboardingRecord) =>
    updated.hierarchy.byRecord[record.id]?.chain?.[0]?.label || personFullName(record);
  const positionChanged = (updated: OnboardingBatchDetail, recordId: string) => {
    const previous = queryClient.getQueryData<OnboardingBatchDetail>(queryKey);
    const before = previous?.records.findIndex(r => r.id === recordId) ?? -1;
    const after = updated.records.findIndex(r => r.id === recordId);
    return before >= 0 && after >= 0 && before !== after;
  };
  const statusText = (record: OnboardingRecord, updated: OnboardingBatchDetail, still = false) =>
    needsDuplicateReview(record, updated.hierarchy.byRecord[record.id]) ? 'Needs review'
      : waitingOnChain(record, updated.hierarchy.byRecord[record.id]) ? 'Waiting on reporting chain'
      : record.status === 'NEEDS_FIXING' && still ? 'Still needs fixing' : RECORD_STATUS_LABELS[record.status];
  const finishRecordAction = (updated: OnboardingBatchDetail, recordId: string, action: 'Saved' | 'Reviewed' | 'Confirmation undone' | 'Excluded' | 'Put back') => {
    const record = updated.records.find(r => r.id === recordId);
    const moved = positionChanged(updated, recordId);
    const updatedMatches = matchingRecordIds(updated, filters);
    const outsideFilters = !!record && !updatedMatches.has(recordId);
    const beforeVisible = (batch?.records ?? []).filter(r => matchingIds.has(r.id) || r.id === openRow || r.id === revealedId);
    const afterVisible = updated.records.filter(r => updatedMatches.has(r.id) || r.id === recordId);
    const visibleMoved = moved && beforeVisible.findIndex(r => r.id === recordId) !== afterVisible.findIndex(r => r.id === recordId);
    const closes = record && ['READY', 'EXCLUDED', 'REGISTERED'].includes(record.status);
    // Still open (e.g. still needs fixing): follow the record, so its editor stays where it was on screen.
    // Closing: keep the rows around you (the notice offers "View" if the record moved).
    const followed = !closes && record && openRow === recordId ? captureEditorViewport(pageRef.current, recordId) : null;
    const snapshot = followed ?? (visibleMoved
      ? captureSurroundingViewport(pageRef.current, recordId, queryClient.getQueryData<OnboardingBatchDetail>(queryKey), updated)
      : captureViewport(pageRef.current));
    setEditorDirty(false);
    setRevealedId(recordId);
    if (closes) { setOpenRow(null); setLastRow(recordId); }
    setViewportAction(followed || visibleMoved ? {kind: 'context', snapshot}
      : closes ? {kind: 'reveal', id: recordId, editor: false} : {kind: 'context', snapshot});
    setSaveNotice(record ? {id: recordId, name: recordName(updated, record), action,
      status: action === 'Excluded' ? undefined : statusText(record, updated, action === 'Saved' && !moved),
      reporting: action === 'Saved' ? reportingFeedback(saveBaseline.current, updated, recordId, moved) : undefined,
      moved, ready: record.status === 'READY', showView: moved || outsideFilters, sequence: ++noticeSequence.current} : null);
    queryClient.setQueryData(queryKey, updated);
    queryClient.invalidateQueries({ queryKey: ["ems-onboarding-batches"] });
  };
  const finishBatchAction = (updated: OnboardingBatchDetail, action: string) => {
    const snapshot = captureViewport(pageRef.current);
    const record = updated.records.find(r => r.id === openRow);
    const moved = record ? positionChanged(updated, record.id) : false;
    if (record) setRevealedId(record.id);
    if (record && ['READY', 'EXCLUDED', 'REGISTERED'].includes(record.status)) {
      setEditorDirty(false); setOpenRow(null); setLastRow(record.id);
    }
    const {ready, needsFixing: fixing, needsReview: reviews, waiting, excluded} = summarizeBatchProgress(updated).counts;
    setSaveNotice({id: record?.id, name: record ? recordName(updated, record) : undefined, action: 'Validated',
      status: record ? statusText(record, updated) : undefined,
      reporting: record ? reportingFeedback(queryClient.getQueryData<OnboardingBatchDetail>(queryKey), updated, record.id, moved) : undefined,
      summary: `${action} · ${ready} ready · ${fixing} need fixing${reviews ? ` · ${reviews} need review` : ''} · ${waiting} waiting · ${excluded} excluded`,
      moved, ready: false, showView: !!record, sequence: ++noticeSequence.current});
    setViewportAction({kind: 'context', snapshot});
    queryClient.setQueryData(queryKey, updated);
    queryClient.invalidateQueries({ queryKey: ["ems-onboarding-batches"] });
  };

  const updateCountry = useMutation({
    onMutate: beginAction,
    mutationFn: (country: string) => EmsService.updateOnboardingBatchCountry(id, country, accessToken!),
    onSuccess: (updated) => {
      finishBatchAction(updated, 'Country updated and batch validated');
      queryClient.invalidateQueries({ queryKey: ["ems-onboarding-batches"] });
      setCountryDraft(null);
    },
    onError: (error: Error) => failedAction('country', error),
  });

  const validate = useMutation({
    onMutate: beginAction,
    mutationFn: () => EmsService.validateOnboardingBatch(id, accessToken!),
    onSuccess: (updated) => finishBatchAction(updated, 'Validation complete'),
    onError: (error: Error) => failedAction('validate', error),
  });

  const save = useMutation({
    onMutate: () => { saveBaseline.current = queryClient.getQueryData<OnboardingBatchDetail>(queryKey); beginAction(); },
    mutationFn: (vars: { recordId: string; data: UpdateOnboardingRecordPayload }) =>
      EmsService.updateOnboardingRecord(vars.recordId, vars.data, accessToken!),
  });

  const saveHod = useMutation({
    onMutate: beginAction,
    mutationFn: (vars: {recordId: string; target: string; expectedVersion: string}) =>
      EmsService.updateOnboardingDepartmentHod(id, vars, accessToken!),
  });

  const confirmDuplicate = useMutation({
    onMutate: beginAction,
    mutationFn: (vars: { recordId: string; token: string }) =>
      EmsService.confirmOnboardingDifferentPerson(vars.recordId, vars.token, accessToken!),
    onSuccess: (updated, vars) => {
      finishRecordAction(updated, vars.recordId, 'Reviewed');
      queryClient.invalidateQueries({queryKey: ['ems-onboarding-batches']});
    },
  });

  const undoDuplicate = useMutation({
    onMutate: beginAction,
    mutationFn: (vars: { recordId: string; token: string }) =>
      EmsService.undoOnboardingDifferentPerson(vars.recordId, vars.token, accessToken!),
    onSuccess: (updated, vars) => {
      finishRecordAction(updated, vars.recordId, 'Confirmation undone');
      queryClient.invalidateQueries({queryKey: ['ems-onboarding-batches']});
    },
  });

  const exclude = useMutation({
    onMutate: beginAction,
    mutationFn: (vars: { recordId: string; reason: string }) =>
      EmsService.excludeOnboardingRecord(vars.recordId, vars.reason, accessToken!),
    onSuccess: (updated, variables) => finishRecordAction(updated, variables.recordId, 'Excluded'),
    onError: (error: Error, variables) => failedAction('exclude', error, variables.recordId),
  });

  const include = useMutation({
    onMutate: beginAction,
    mutationFn: (recordId: string) => EmsService.includeOnboardingRecord(recordId, accessToken!),
    onSuccess: (updated, recordId) => finishRecordAction(updated, recordId, 'Put back'),
    onError: (error: Error, recordId) => failedAction('include', error, recordId),
  });

  // "Treat as" / "Set blanks to Active": one value for every matching unregistered record, then the import is validated again.
  const fixValues = useMutation({
    onMutate: beginAction,
    mutationFn: (vars: {fix: ValueFixRequest; count: number; label: string}) => EmsService.replaceOnboardingValues(id, vars.fix, accessToken!),
    onSuccess: (updated, vars) => {
      finishBatchAction(updated, `${vars.label} · ${vars.count} ${vars.count === 1 ? 'record' : 'records'}`);
      // Those records no longer have the value: leave the value view.
      if (filters.value && filters.value.field === vars.fix.field && !vars.fix.blanks && valueKey(vars.fix.from) === filters.value.key && valueShow) {
        setFilters(valueShow.previous); setValueShow(null); setPageNumber(1);
      }
      if (vars.fix.remember) void queryClient.invalidateQueries({queryKey: ['ems-import-value-choices']});
    },
    onError: (error: Error) => failedAction('values', error),
  });

  // Remembered "Treat as" choices for this company, offered pre-selected in Values to sort out.
  const valueChoices = useQuery({ queryKey: ['ems-import-value-choices', user?.organizationId], queryFn: () => EmsService.importValueChoices(accessToken!),
    enabled: !!accessToken && canRegisterOnboarding(user?.roleLevel) });
  const forgetChoice = useMutation({
    mutationFn: (choice: {field: string; value: string}) => EmsService.forgetImportValueChoice(choice, accessToken!),
    onSuccess: () => queryClient.invalidateQueries({queryKey: ['ems-import-value-choices']}),
  });
  // People this import suggested for access above Employee, waiting for an Admin.
  const accessSuggestions = useQuery({ queryKey: ['ems-access-suggestions', user?.organizationId, id],
    queryFn: () => EmsAccessService.suggestions(accessToken!, id),
    enabled: !!accessToken && canRegisterOnboarding(user?.roleLevel) && (batch?.records ?? []).some(r => r.status === 'REGISTERED') });
  const suggestionsWaiting = accessSuggestions.data?.suggestions.length ?? 0;

  const registration = useEmsRegistration(id, accessToken, canRegisterOnboarding(user?.roleLevel));
  const register = registration.start;

  // "Exclude remaining records" dialog for a partially registered import.
  const [excludeRemainingOpen, setExcludeRemainingOpen] = useState(false);
  // "Imported columns" dialog: where each extra column goes, for the whole import.
  const [columnsOpen, setColumnsOpen] = useState(false);
  // Account invitations for the employees this import registered.
  const [inviteOpen, setInviteOpen] = useState(false);
  const openInvites = () => { beginAction(); setInviteOpen(true); };
  // On phones, a save notice for the open record sits in the bottom dock instead of floating over fields.
  const isPhone = useIsPhone();
  const feedbackVisible = !!(saveNotice || returnPoints.length > 0 || externalReturn);
  const feedbackInDock = isPhone && !!openRow && !!editorToolbarHost;
  // The save message: a floating box on wider screens, the status line of the editor's dock on phones.
          const feedbackLinks = (compact: boolean) => {
    const link = compact ? `block py-0.5 text-left text-[11px] ${FEEDBACK_LINK}` : '';
    return <>
      {returnPoints.length > 0 && returnPoints.length - 1 !== reviewReturnIndex && <Button variant="ghost" type="button" disabled={busy} onClick={() => returnToRecord()} className={`${compact ? link : `mx-2 mb-2 py-1 text-sm ${FEEDBACK_LINK}`} h-auto whitespace-normal`}>{(() => {
        const point = returnPoints[returnPoints.length - 1];
        return point.name ? `Return to ${point.name}` : 'Return to previous place';
      })()}</Button>}
      {reviewReturnPoint && <Button variant="ghost" type="button" disabled={busy} onClick={() => returnToRecord(reviewReturnIndex)}
        className={`${compact ? link : `mx-2 mb-2 block py-1 text-left text-sm ${FEEDBACK_LINK}`} h-auto whitespace-normal`}>Return to review: {reviewReturnPoint.name || 'record'}</Button>}
      {externalReturn && <Link href={externalReturn}
        aria-disabled={busy || undefined}
        onClick={event => { if (foregroundBusy || !mayLeavePage()) event.preventDefault(); }}
        className={compact ? link : `mx-3 my-2 block py-1 text-sm ${FEEDBACK_LINK}`}>Return to review record</Link>}
    </>;
  };
  // The one way back, for the dock's "· Return" and the small box: the latest return point, else the review link.
  const returnLink = () => {
    if (returnPoints.length > 0 && returnPoints.length - 1 !== reviewReturnIndex) {
      const point = returnPoints[returnPoints.length - 1];
      return {label: point.name ? `Return to ${point.name}` : 'Return to previous place', go: () => returnToRecord()};
    }
    if (reviewReturnPoint) return {label: `Return to review: ${reviewReturnPoint.name || 'record'}`, go: () => returnToRecord(reviewReturnIndex)};
    return null;
  };
  const dismissReturns = () => { setReturnPoints([]); setExternalReturn(null); };
  const hasFeedbackLinks = () => (returnPoints.length > 0 && returnPoints.length - 1 !== reviewReturnIndex) || !!reviewReturnPoint || !!externalReturn;
  // Wider screens: a floating box. Phones: the dock's status line, where Return/View sit under "More".
  const feedbackBody = (compact: boolean) => compact
    ? saveNotice
      ? <SaveFeedback key={saveNotice.sequence} notice={saveNotice} hasReturn={returnPoints.length > 0 || !!externalReturn} disabled={busy} onView={viewSavedRow} onDismiss={dismissNotice} onInvite={openInvites} compact extra={hasFeedbackLinks() ? feedbackLinks(true) : undefined} />
      : <div className="min-w-0">{feedbackLinks(true)}</div>
    : <>
      {saveNotice && <SaveFeedback key={saveNotice.sequence} notice={saveNotice} hasReturn={returnPoints.length > 0 || !!externalReturn} disabled={busy} onView={viewSavedRow} onDismiss={dismissNotice} onInvite={openInvites} />}
      {feedbackLinks(false)}
    </>;
  const error = queryError ? (queryError as any).message : null;
  const hierarchy = batch?.hierarchy;
  const records: OnboardingRecord[] = batch?.records ?? [];
  // Confirming several suggested HODs runs one save per department; the page stays busy until all are done.
  const [hodBulkOpen, setHodBulkOpen] = useState(false);
  const [hodBulkRunning, setHodBulkRunning] = useState(false);
  const [hodBulkProgress, setHodBulkProgress] = useState<string | undefined>();
  const [hodBulkError, setHodBulkError] = useState<string | null>(null);
  const hodSuggestions = useMemo(() => suggestedHodConfirmations(batch), [batch]);
  const foregroundBusy = saveHod.isPending || undoDuplicate.isPending || confirmDuplicate.isPending || save.isPending || exclude.isPending || include.isPending ||
    updateCountry.isPending || validate.isPending || hodBulkRunning || fixValues.isPending;
  const busy = foregroundBusy || registration.busy;
  async function confirmSuggestedHods(keys: string[]) {
    setHodBulkRunning(true); setHodBulkError(null);
    let latest = batch, done = 0;
    try {
      for (const [index, key] of keys.entries()) {
        // Re-read from the latest result: each save revalidates the import and gives new versions.
        const current = suggestedHodConfirmations(latest).ready.find(s => s.key === key);
        if (!current) continue;
        setHodBulkProgress(`${index + 1} of ${keys.length}`);
        latest = await saveHod.mutateAsync({recordId: current.recordId, target: current.target, expectedVersion: current.version});
        done++;
      }
      setHodBulkOpen(false);
    } catch (error) {
      setHodBulkError(`${done} confirmed. ${error instanceof Error ? error.message : 'Could not confirm the next HOD.'} The ones left are still listed.`);
    } finally {
      setHodBulkRunning(false); setHodBulkProgress(undefined);
      if (latest && latest !== batch) {
        finishBatchAction(latest, `${done} ${done === 1 ? 'HOD' : 'HODs'} confirmed`);
        queryClient.invalidateQueries({queryKey: ['ems-people-links']});
      }
    }
  }
  const country = countryDraft ?? batch?.defaultPhoneCountry ?? "";
  const countryUnsaved = country !== (batch?.defaultPhoneCountry ?? "");
  const closed = batch?.status === "CANCELLED" || batch?.status === "REGISTERED";
  const countryError = actionError?.kind === 'country' ? actionError.message : null;
  const countryOpen = countryExpanded || countryUnsaved || !!countryError;
  const countryLabel = PHONE_COUNTRIES.find(item => item.code === (batch?.defaultPhoneCountry ?? ''))?.name || batch?.defaultPhoneCountry || 'Not set';
  const countryFixed = closed || (!!batch?.defaultPhoneCountry && records.some(record => record.status === 'REGISTERED'));
  const mayLeavePage = () => mayLeaveEditor() && (!countryUnsaved || window.confirm('Discard the unsaved default country change?'));
  const discardCountryChange = () => {
    setCountryDraft(null); setCountryExpanded(false); updateCountry.reset();
    setActionError(current => current?.kind === 'country' ? null : current);
    focusCountryToggle.current = true;
  };
  useLayoutEffect(() => {
    if (!countryOpen && focusCountryToggle.current) {
      focusCountryToggle.current = false;
      countryToggleRef.current?.focus({preventScroll: true});
    }
  }, [countryOpen]);
  // Keep a duplicate-review origin available even after View adds a local return point.
  const reviewReturnIndex = returnPoints.reduce((last, point, index) => point.reviewOrigin ? index : last, -1);
  const reviewReturnPoint = returnPoints[reviewReturnIndex];
  const advancedFilterCount = Number(!!filters.reportingTarget);
  const activeFilterCount = Number(!!filters.department) + Number(!!filters.status) + Number(!!filters.duplicate) + Number(!!filters.issue) + advancedFilterCount;
  const mutationError = actionError && !actionError.recordId && actionError.kind !== 'country' ? actionError.message : null;

  const progress = useMemo(() => summarizeBatchProgress(batch), [batch]);
  // Never add per-run counts to a cached batch: a refresh/resume could count them twice.
  const overallRegistration = registration.run?.batchTotals ?? {
    total: progress.total, registered: progress.counts.registered, excluded: progress.counts.excluded,
  };
  // Restore the detailed status colours after the full batch catches up.
  const liveRegistrationTotals = registration.run?.batchTotals && (registration.busy
    || overallRegistration.total !== progress.total || overallRegistration.registered !== progress.counts.registered
    || overallRegistration.excluded !== progress.counts.excluded) ? overallRegistration : undefined;
  const {ready: readyCount, registered: registeredCount} = progress.counts;
  const registerableReadyCount = records.filter(record => record.status === 'READY'
    && registrationAccess(user?.roleLevel, record.beesAccessLevel) === 'ALLOWED').length;
  const adminRequiredReadyCount = records.filter(record => record.status === 'READY'
    && registrationAccess(user?.roleLevel, record.beesAccessLevel) === 'ADMIN_REQUIRED').length;
  const registrationStartDisabled = busy || registration.startBlocked || editorDirty
    || !canRegisterOnboarding(user?.roleLevel) || registerableReadyCount === 0 || closed || countryUnsaved;
  const resumeBlockedReason = editorDirty || countryUnsaved ? 'Save or discard your edits before resuming.'
    : !canRegisterOnboarding(user?.roleLevel) ? 'An authorised HR user or Admin must resume registration.'
    : closed ? 'This import is closed.'
    : !registerableReadyCount ? 'Validate or review the remaining records before resuming.'
    : 'Wait for the current action and saved status to be confirmed.';
  const displayedRecords = orderRecords(records.filter(r => matchingIds.has(r.id) || r.id === openRow || r.id === revealedId), filters);
  const extraCount = displayedRecords.length - matchingIds.size;
  const departments = [...new Map(records.map(r => [departmentKey(r.currentDepartment),
    {key: departmentKey(r.currentDepartment), label: r.currentDepartment?.trim().replace(/\s+/g, ' ') || 'Not provided'}])).values()]
    .sort((a, b) => a.label.localeCompare(b.label));
  const selectedTarget = filterModel.canonical(filters.reportingTarget);
  const pagination = pageWindow(displayedRecords, pageNumber, pageSize);
  // Keep an open draft mounted if filtering/revalidation moves it off this page.
  const pinnedRecord = openRow && !pagination.rows.some(r => r.id === openRow)
    ? records.find(r => r.id === openRow) : undefined;
  const pageRecords = pinnedRecord ? [pinnedRecord, ...pagination.rows] : pagination.rows;
  const changePage = (next: number, size = pageSize) => {
    if (foregroundBusy || !mayLeaveEditor()) return;
    setEditorDirty(false); setOpenRow(null); setRevealedId(null);
    setPageSize(size); setPageNumber(next);
    setViewportAction({kind: 'context', snapshot: {scroll: scrollSnapshot(pageRef.current), anchor: 'batch-records', offset: 0}, focus: true});
  };
  useLayoutEffect(() => {
    const root = pageRef.current;
    const update = () => {
      if (!root) return;
      const snapshot = scrollSnapshot(root), host = snapshot.element?.getBoundingClientRect();
      const edge = Math.max(0, host ? host.top + snapshot.element!.clientTop : 0);
      const top = unobscuredTop(snapshot, edge, true);
      root.style.setProperty('--ems-batch-top', `${Math.max(0, top - edge)}px`);
    };
    update(); window.addEventListener('scroll', update, true); window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, []);
  const pageControls = (location: string) => <OnboardingPageControls location={location}
    total={displayedRecords.length} page={pagination.page} pages={pagination.pages} start={pagination.start} end={pagination.end}
    pageSize={pageSize} busy={foregroundBusy} pinned={!!pinnedRecord} filtered={filterActive} onChange={changePage} />;
  const recordPositions = new Map(records.map((record, index) => [record.id, index + 1]));
  const blockerLocation = (recordId?: string) => {
    if (!recordId) return undefined;
    const page = recordPage(displayedRecords, recordId, pageSize);
    return page ? `page ${page}${filterActive ? ' in this view' : ''}` : records.some(record => record.id === recordId) ? 'outside filters' : undefined;
  };

  return (
    <ProtectedRoute allowedRoles={[Role.SUPER_ADMIN, Role.ADMIN, Role.HR]}>
      <div ref={pageRef} data-onboarding-page
        style={{overflowAnchor: 'none', paddingBottom: openRow ? 'max(4rem, var(--ems-editor-clearance, 8rem))' : '2rem'}}
        onFocusCapture={event => {
          // Keyboard focus and field review must stay above the floating actions.
          // Row/return anchors retain their existing navigation and scroll policy.
          const field = event.target;
          if (!(field instanceof HTMLElement) || !field.matches('input, select, textarea, button, a')
            || field.closest('[data-editor-toolbar], [data-onboarding-feedback]')) return;
          const rect = field.getBoundingClientRect();
          const obstacles = Array.from(pageRef.current?.querySelectorAll<HTMLElement>('[data-editor-identity], [data-editor-action-buttons]') ?? [])
            .map(element => element.getBoundingClientRect())
            .filter(box => box.height > 0 && box.top >= 0 && box.top < window.innerHeight
              && rect.right > box.left && rect.left < box.right && rect.bottom > box.top - 16 && rect.top < box.bottom);
          if (obstacles.length) {
            const top = Math.min(...obstacles.map(box => box.top));
            const scroll = scrollSnapshot(field);
            restoreScroll({...scroll, top: scroll.top + rect.bottom - top + 16});
          }
        }}>
        {feedbackVisible && isPhone && !openRow && <div data-onboarding-feedback role="status" aria-live="polite"
          className="fixed bottom-3 right-3 z-50 w-max max-w-[min(16rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-card p-1.5 shadow-md">
          {saveNotice
            ? <SaveFeedback key={saveNotice.sequence} notice={saveNotice} hasReturn={returnPoints.length > 0 || !!externalReturn} disabled={busy} onView={viewSavedRow} onDismiss={dismissNotice} onInvite={openInvites}
                compact closeable extra={hasFeedbackLinks() ? feedbackLinks(true) : undefined} />
            : <div className="flex min-w-0 items-center gap-2 px-1 text-[11px]">
                <div className="min-w-0 flex-1 truncate">{feedbackLinks(true)}</div>
                <Button variant="ghost" type="button" onClick={dismissReturns} aria-label="Dismiss" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted h-auto whitespace-normal"><X className="h-3.5 w-3.5" /></Button>
              </div>}
        </div>}
        {feedbackVisible && !feedbackInDock && !isPhone && <div data-onboarding-feedback style={{bottom: 'var(--ems-feedback-bottom, 16px)'}} className={`fixed right-3 max-sm:left-3 z-50 w-auto max-w-[min(20rem,calc(100vw-1.5rem))] max-sm:max-w-none rounded-lg border-2 ${saveNotice?.moved ? 'border-primary' : 'border-input'} bg-card shadow-lg`} role="status" aria-live="polite">
          {feedbackBody(false)}
        </div>}

        <div className="space-y-5">
        <div data-batch-toolbar role="navigation" aria-label="Batch actions" style={{top: 'var(--ems-batch-top, 0px)'}} className="sticky z-30 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-sm max-sm:flex-nowrap max-sm:gap-1.5 max-sm:px-2 max-sm:pb-2.5" data-viewport-anchor="batch-heading">
          <Link href="/ems/onboarding" aria-label="Back to imports" onClick={event => { if (foregroundBusy || !mayLeavePage()) event.preventDefault(); }} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground max-sm:p-1">
            <span className="max-sm:hidden">Back to imports</span>
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1 basis-60 max-sm:basis-0">
            {/* On phones the name is cut to one line; tapping it shows the full name with the progress details. */}
            <h1 title={batch?.label ?? "Import"} className="whitespace-normal break-words text-sm font-bold leading-5 text-foreground [overflow-wrap:anywhere] max-sm:truncate max-sm:whitespace-nowrap">
              <Button variant="ghost" type="button" aria-expanded={progressOpen} aria-controls="batch-progress-details" onClick={() => setProgressOpen(open => !open)}
                className="max-w-full text-left font-bold sm:pointer-events-none max-sm:truncate h-auto">{batch?.label ?? "Import"}</Button>
            </h1>
          </div>
          {batch && <Button variant="ghost" type="button" aria-expanded={progressOpen} aria-controls="batch-progress-details"
            aria-label={progressOpen ? 'Hide progress details' : 'Show progress details'}
            onClick={() => setProgressOpen(open => !open)}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring max-sm:px-1 whitespace-normal">
            <OnboardingStickyProgress overall={liveRegistrationTotals} progress={progress} dirty={editorDirty} updating={busy} />
            {progressOpen ? <ChevronDown aria-hidden="true" className="h-3 w-3 text-muted-foreground max-sm:hidden" /> : <ChevronRight aria-hidden="true" className="h-3 w-3 text-muted-foreground max-sm:hidden" />}
          </Button>}
          {batch && <OnboardingEdgeProgress overall={liveRegistrationTotals} progress={progress} />}
          <Button variant="default"
            onClick={() => validate.mutate()}
            disabled={busy || editorDirty || !batch || closed || countryUnsaved}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl disabled:opacity-50 max-sm:hidden h-auto whitespace-normal"
          >
            {validate.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Validate all
          </Button>

          <Button variant="default"
            onClick={() => { beginAction(); registration.stop.reset(); register.mutate(); }}
            disabled={registrationStartDisabled}
            title={adminRequiredReadyCount && !registerableReadyCount ? "An Admin must register the remaining Ready records" : readyCount === 0 ? "No records are ready to register" : undefined}
            className={`h-auto whitespace-normal inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed max-sm:px-2.5 ${registerableReadyCount === 0 && !registration.buttonLabel ? 'max-sm:hidden' : ''}`}
          >
            {registration.buttonLabel && !registration.disconnected ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
            {/* Phones: "Register 12", shown only when something is ready. */}
            {registration.buttonLabel ? <>{registration.buttonLabel}</> : adminRequiredReadyCount
              ? <>Register {registerableReadyCount}<span className="max-sm:hidden"> eligible</span></>
              : <>Register<span className="max-sm:hidden"> all</span> {registerableReadyCount}<span className="max-sm:hidden"> ready</span></>}
          </Button>

          <OnboardingMoreActions disabled={busy || editorDirty || countryUnsaved} actions={[
            // Phones keep the top bar to one line: Validate all moves into this menu.
            { key: "validate", label: "Validate all", phoneOnly: true, icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              disabled: !batch || closed, onSelect: () => validate.mutate() },
            ...(hodSuggestions.ready.length > 0 && !closed ? [{
              key: "confirm-hods", label: `Confirm suggested HODs (${hodSuggestions.ready.length})`, icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              onSelect: () => { beginAction(); setHodBulkError(null); setHodBulkOpen(true); },
            }] : []),
            ...(batch?.records.some(r => r.extraFields?.length) ? [{
              key: "imported-columns", label: "Imported columns",
              title: "Choose once where each extra column goes for this whole import",
              onSelect: () => { beginAction(); setColumnsOpen(true); },
            }] : []),
            ...(batch?.records.some(r => r.status === "REGISTERED") ? [{
              key: "invite", label: "Invite registered employees",
              title: "Send account invitations to the employees this import registered",
              onSelect: openInvites,
            }] : []),
            ...(batch?.status === "PARTIALLY_REGISTERED" ? [{
              key: "exclude-remaining", label: "Exclude remaining records", danger: true, icon: <Ban className="h-3.5 w-3.5" />,
              title: "Exclude every unregistered record in this import; registered employees are kept",
              onSelect: () => { beginAction(); setExcludeRemainingOpen(true); },
            }] : []),
          ]} />


        </div>
        {adminRequiredReadyCount > 0 && <p data-registration-access-note className="rounded-lg border border-warning/30 bg-warning-subtle px-3 py-2 text-xs text-warning">
          {adminRequiredReadyCount} Ready {adminRequiredReadyCount === 1 ? 'record requires' : 'records require'} an Admin to register the requested access.
          {registerableReadyCount > 0 && <> You can register the other {registerableReadyCount}.</>}
          {' '}Their validation status stays Ready.
        </p>}
        <RegistrationProgressPanel overall={overallRegistration} run={registration.run} disconnected={registration.disconnected}
          checking={registration.checking} onRefresh={registration.refresh} onStop={() => registration.stop.mutate()}
          stopping={registration.stop.isPending} starting={register.isPending}
          onResume={() => { if (!registrationStartDisabled) { beginAction(); registration.stop.reset(); register.mutate(); } }}
          resumeDisabled={registrationStartDisabled} resumeBlockedReason={resumeBlockedReason}
          error={registration.stop.isError ? 'Could not confirm the pause. Check saved progress before trying again.'
            : register.isError ? `The start request was not confirmed: ${register.error.message}. Check saved progress before retrying.` : undefined} />
        <div data-batch-settings className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-3 py-2">
        {batch && <div data-channel-notice aria-live="polite" className={`min-w-0 rounded-md px-2 py-1 text-xs font-medium ${channelError || (!channelLoading && !channelData?.communicationChannel) ? 'bg-warning-subtle text-warning' : 'bg-primary/10 text-primary'}`}>
          {channelLoading || (channelFetching && channelError) ? 'Checking communication channel…'
            : channelError ? <>
                Communication channel could not be confirmed.{' '}
                <Button variant="ghost" type="button" onClick={() => void refetchChannel()} disabled={channelFetching}
                  className="font-medium underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 h-auto whitespace-normal">Retry</Button>
              </>
            : channelData?.communicationChannel === 'EMAIL' ? 'Communication channel: Email · Email address required.'
            : channelData?.communicationChannel === 'WHATSAPP' ? 'Communication channel: WhatsApp · WhatsApp number required.'
            : 'Communication channel not set · Choose Email or WhatsApp before registering.'}
        </div>}

        {batch && (
          <div className={`min-w-0 flex-1 text-xs ${countryOpen ? 'basis-full' : ''}`} data-viewport-anchor="batch-country">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-medium text-foreground">Phone country: {countryLabel}{countryFixed && <span className="font-normal text-muted-foreground"> · Locked</span>}{countryUnsaved && <span className="text-warning"> · Unsaved change</span>}</p>
              <Button variant="ghost" ref={countryToggleRef} type="button" aria-expanded={countryOpen} aria-controls="batch-phone-country-settings"
                disabled={busy || countryUnsaved || !!countryError}
                onClick={() => setCountryExpanded(!countryOpen)}
                className="rounded py-1 font-semibold text-primary underline underline-offset-2 disabled:opacity-50 h-auto whitespace-normal">
                {countryOpen ? 'Hide country details' : countryFixed ? 'Country details' : batch.defaultPhoneCountry ? 'Change country' : 'Choose country'}
              </Button>
              {!batch.defaultPhoneCountry && <span className="text-warning">Local numbers need a country; + numbers keep their own code.</span>}
            </div>
            <div id="batch-phone-country-settings" hidden={!countryOpen} className="mt-2 space-y-2">
            {countryFixed && <p className="text-muted-foreground">{closed ? 'The country cannot change because this import is closed.' : 'The country is fixed because registration has started.'}</p>}
            <label htmlFor="batch-phone-country" className="block text-sm font-semibold text-foreground">
              Default country for phone numbers
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <NativeSelect id="batch-phone-country" value={country}
                onChange={(event) => { setCountryDraft(event.target.value); setCountryExpanded(true); updateCountry.reset(); setActionError(current => current?.kind === 'country' ? null : current); }}
                disabled={busy || editorDirty || closed || (!!batch.defaultPhoneCountry && registeredCount > 0)}
                aria-describedby="batch-phone-country-help"
                className="w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm sm:w-auto">
                <option value="">Choose a country</option>
                {PHONE_COUNTRIES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </NativeSelect>
              <Button variant="default" type="button" onClick={() => updateCountry.mutate(country)}
                disabled={busy || editorDirty || closed || !country || !countryUnsaved}
                className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 h-auto whitespace-normal">
                {updateCountry.isPending ? "Saving…" : "Save country & revalidate"}
              </Button>
            </div>
            <p id="batch-phone-country-help" className="text-xs text-muted-foreground">
              Used for local phone numbers in this import. Numbers beginning with + keep their country code.
              For people in other countries, enter + and their country code. Saving checks pending records again;
              it does not change registered employees or existing logins.
            </p>
            {!batch.defaultPhoneCountry && <p className="text-xs text-warning">This older import has no default country. Choose one for local numbers, or enter every number with + and its country code.</p>}
            {countryUnsaved && <p className="text-xs text-warning">Save the country before validating or registering records.</p>}
            {countryError && <p role="alert" className="text-xs text-danger">{countryError}</p>}
            {(countryUnsaved || countryError) && <Button variant="ghost" type="button" onClick={discardCountryChange} disabled={busy}
              className="rounded py-1 text-xs font-medium text-primary underline disabled:opacity-50 h-auto whitespace-normal">{countryUnsaved ? 'Discard country change' : 'Close country details'}</Button>}
            </div>
          </div>
        )}
        </div>
        <div className="space-y-2">
            {batch ? <div id="batch-progress-details" hidden={!progressOpen}>
              <p className="sm:hidden mb-2 break-words text-sm font-bold text-foreground">{batch.label ?? "Import"}</p>
              <OnboardingBatchProgress overall={liveRegistrationTotals} progress={progress} dirty={editorDirty} updating={busy} />
            </div> : <p className="text-sm text-muted-foreground">Loading…</p>}
            {register.isSuccess && (
              <p className="text-xs text-success">
                {register.data.registered} registered
                {register.data.failed > 0 && `, ${register.data.failed} failed`}
              </p>
          )}
        </div>

        {mutationError && <p role="alert" className="text-sm text-danger">{mutationError}</p>}

        {batch && !closed && canRegisterOnboarding(user?.roleLevel) && <OnboardingValueFixes records={records} role={user?.roleLevel}
          disabled={busy} dirty={editorDirty}
          onApply={(fix, count, label) => fixValues.mutate({fix, count, label})}
          shown={filters.value ? `${filters.value.field}:${filters.value.key}` : null}
          onShow={group => filters.value && filters.value.field === group.field && filters.value.key === group.key ? hideValue() : showValue(group)}
          remembered={valueChoices.data?.choices ?? []} onForget={choice => forgetChoice.mutate(choice)} />}

        {suggestionsWaiting > 0 && <p data-access-suggestions className="rounded-lg border border-warning/50 bg-warning-subtle px-3 py-2 text-sm text-warning">
          {suggestionsWaiting} {suggestionsWaiting === 1 ? 'person' : 'people'} from this import {suggestionsWaiting === 1 ? 'was' : 'were'} suggested for higher access.
          They registered as Employee. <Link href={`/ems/access?batch=${encodeURIComponent(id)}`} className="font-semibold underline">Review access</Link>
        </p>}

        {batch && <OnboardingHierarchyChart batch={batch} busy={foregroundBusy} dirty={editorDirty} onViewRecord={visitChartRecord} />}

        {batch && <section aria-label="Filter records" data-viewport-anchor="batch-filters" className="rounded-xl border border-border bg-card px-3 py-2 space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1"><label htmlFor="onboarding-filter-name" className="sr-only">Name or employee code</label>
              <Input id="onboarding-filter-name" type="search" disabled={foregroundBusy} value={filters.search} onChange={event => changeFilters({...filters, search: event.target.value})}
                placeholder="Search name or employee code" className="w-full rounded-lg border border-border px-3 py-2 text-sm font-normal text-foreground" />
            </div>
            {/* PC: with Filters open, Department and Status join the search row (the search box has room to spare). */}
            {filtersOpen && <div className="hidden shrink-0 items-center gap-2 lg:flex" data-filters-top>
            <div className="text-xs font-medium text-muted-foreground"><label htmlFor="onboarding-filter-department-top" className="sr-only">Department</label>
              <NativeSelect id="onboarding-filter-department-top" disabled={foregroundBusy} value={filters.department} onChange={event => changeFilters({...filters, department: event.target.value})}
                className="w-44 rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                <option value="">All departments</option>
                {filters.department && !departments.some(d => d.key === filters.department) && <option value={filters.department}>{filters.department === 'MISSING' ? 'Not provided' : filters.department.replace(/^department:/, '')} (no records)</option>}
                {departments.map(department => <option key={department.key} value={department.key}>{department.label}</option>)}
              </NativeSelect>
            </div>
            <div className="text-xs font-medium text-muted-foreground"><label htmlFor="onboarding-filter-status-top" className="sr-only">Status</label>
              <NativeSelect id="onboarding-filter-status-top" disabled={foregroundBusy} value={filters.status} onChange={event => changeFilters({...filters, status: event.target.value as RecordFilters['status']})}
                className="w-44 rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                <option value="">All statuses</option>
                <option value="READY">Ready</option><option value="NEEDS_FIXING">Needs fixing</option>
                <option value="NEEDS_REVIEW">Needs review</option><option value="WAITING">Waiting on reporting chain</option><option value="DRAFT">Draft</option>
                <option value="EXCLUDED">Excluded</option><option value="REGISTERED">Registered</option>
              </NativeSelect>
            </div>
            </div>}
            {/* PC: Sort is always on the search row. */}
            <div className="hidden shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground lg:flex"><label htmlFor="onboarding-filter-sort-top">Sort</label>
              <NativeSelect id="onboarding-filter-sort-top" disabled={foregroundBusy} value={filters.sort} onChange={event => changeFilters({...filters, sort: event.target.value as RecordSort})}
                className="w-44 rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                {RECORD_SORTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
            </div>
            <Button variant="ghost" type="button" disabled={foregroundBusy} aria-expanded={filtersOpen} aria-controls="onboarding-filter-panel" data-filters-button
              onClick={() => setFiltersOpen(value => !value)}
              className={`whitespace-normal inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${activeFilterCount ? 'border-info/50 bg-info-subtle text-info' : 'border-border text-foreground'}`}>
              <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
              Filters{activeFilterCount > 0 && <> · {activeFilterCount}<span className="max-sm:hidden"> applied</span></>}
            </Button>
          </div>
          <div id="onboarding-filter-panel" hidden={!filtersOpen} className="grid min-w-0 grid-cols-1 items-end gap-2 border-t border-border pt-2 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(8rem,1fr))_auto]">
            <div className="min-w-0 text-xs font-medium text-muted-foreground lg:hidden"><label htmlFor="onboarding-filter-department">Department</label>
              <NativeSelect id="onboarding-filter-department" disabled={foregroundBusy} value={filters.department} onChange={event => changeFilters({...filters, department: event.target.value})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                <option value="">All departments</option>
                {filters.department && !departments.some(d => d.key === filters.department) && <option value={filters.department}>{filters.department === 'MISSING' ? 'Not provided' : filters.department.replace(/^department:/, '')} (no records)</option>}
                {departments.map(department => <option key={department.key} value={department.key}>{department.label}</option>)}
              </NativeSelect>
            </div>
            <div className="min-w-0 text-xs font-medium text-muted-foreground lg:hidden"><label htmlFor="onboarding-filter-status">Status</label>
              <NativeSelect id="onboarding-filter-status" disabled={foregroundBusy} value={filters.status} onChange={event => changeFilters({...filters, status: event.target.value as RecordFilters['status']})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                <option value="">All statuses</option>
                <option value="READY">Ready</option><option value="NEEDS_FIXING">Needs fixing</option>
                <option value="NEEDS_REVIEW">Needs review</option><option value="WAITING">Waiting on reporting chain</option><option value="DRAFT">Draft</option>
                <option value="EXCLUDED">Excluded</option><option value="REGISTERED">Registered</option>
              </NativeSelect>
            </div>
            <div className="min-w-0 text-xs font-medium text-muted-foreground"><label htmlFor="onboarding-filter-duplicates">Duplicate check</label>
              <NativeSelect id="onboarding-filter-duplicates" disabled={foregroundBusy} value={filters.duplicate}
                onChange={event => changeFilters({...filters, duplicate: event.target.value as DuplicateFilter})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                {DUPLICATE_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
            </div>
            <div className="min-w-0 text-xs font-medium text-muted-foreground"><label htmlFor="onboarding-filter-issue">Issue type</label>
              <NativeSelect id="onboarding-filter-issue" disabled={foregroundBusy} value={filters.issue} onChange={event => changeFilters({...filters, issue: event.target.value as IssueFilter})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                {ISSUE_GROUPS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
            </div>
            <div className="min-w-0 text-xs font-medium text-muted-foreground lg:hidden"><label htmlFor="onboarding-filter-sort">Sort</label>
              <NativeSelect id="onboarding-filter-sort" disabled={foregroundBusy} value={filters.sort} onChange={event => changeFilters({...filters, sort: event.target.value as RecordSort})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                {RECORD_SORTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
            </div>
            <Button variant="ghost" type="button" disabled={foregroundBusy} aria-expanded={moreFiltersOpen} aria-controls="onboarding-more-filters"
              onClick={() => setMoreFiltersOpen(value => !value)}
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground whitespace-normal">
              {moreFiltersOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Reporting branch{advancedFilterCount > 0 && ` (${advancedFilterCount})`}
            </Button>
          </div>
          <div id="onboarding-more-filters" hidden={!filtersOpen || !moreFiltersOpen} className="space-y-2 border-t border-border pt-2">
            <fieldset disabled={foregroundBusy} className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 disabled:opacity-60">
            <div className="min-w-0 text-xs font-medium text-muted-foreground lg:col-span-1"><label htmlFor="onboarding-filter-reporting">Reporting branch</label>
              <NativeSelect id="onboarding-filter-reporting" value={selectedTarget} onChange={event => changeFilters({...filters, reportingTarget: event.target.value,
                reportingLabel: event.target.selectedOptions[0]?.text ?? ''})}
                aria-describedby="reporting-filter-help" className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground">
                <option value="">All reporting branches</option>{REPORTING_BODIES.map(body => <option key={body.value} value={body.value}>{body.label}</option>)}
                {selectedTarget && !isReportingBody(selectedTarget) && !filterModel.people.some(p => p.target === selectedTarget) && <option value={selectedTarget}>{filters.reportingLabel} (no current links)</option>}
                {filterModel.people.map(person => <option key={person.target} value={person.target}>{person.label}</option>)}
              </NativeSelect>
            </div>
            <div className="min-w-0 text-xs font-medium text-muted-foreground"><label htmlFor="onboarding-filter-scope">Branch scope</label>
              <NativeSelect id="onboarding-filter-scope" value={filters.scope} disabled={!filters.reportingTarget || busy}
                onChange={event => changeFilters({...filters, scope: event.target.value as RecordFilters['scope']})}
                className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-normal text-foreground disabled:bg-muted">
                <option value="BRANCH">Person + full branch</option><option value="DIRECT">Direct reports only</option>
              </NativeSelect>
            </div>
            </fieldset>
            <p id="reporting-filter-help" className="text-xs text-muted-foreground">Full branch includes the selected person and their known descendants. Direct reports shows the next level. Only this import's records are listed.</p>
          </div>
          {filters.value && <div className="flex min-w-0 flex-wrap gap-1.5" data-value-chip>
            <Button variant="outline" type="button" disabled={foregroundBusy} onClick={() => hideValue()} aria-label="Stop showing only this value"
              className="h-auto max-w-full whitespace-normal break-words rounded-full border border-warning/50 bg-warning-subtle px-2.5 py-1 text-left text-xs text-warning disabled:opacity-50">
              Value: “{filters.value.label}” ({VALUE_FIX_FIELD_LABELS[filters.value.field]}) <span aria-hidden="true">×</span>
            </Button>
          </div>}
          {advancedFilterCount > 0 && <div aria-label="Active additional filters" className="flex min-w-0 flex-wrap gap-1.5">
            {filters.reportingTarget && <Button variant="secondary" type="button" disabled={foregroundBusy} onClick={() => changeFilters({...filters, reportingTarget: '', reportingLabel: ''})}
              aria-label="Remove reporting branch filter" className="max-w-full break-words rounded-full border border-primary/30 px-2.5 py-1 text-left text-xs text-primary disabled:opacity-50 h-auto whitespace-normal">
              Branch: {isReportingBody(selectedTarget) ? reportingBodyLabel(selectedTarget) : filterModel.people.find(person => person.target === selectedTarget)?.label || filters.reportingLabel || 'Selected person'} · {filters.scope === 'DIRECT' ? 'Direct reports' : 'Full branch'} <span aria-hidden="true">×</span>
            </Button>}
          </div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <p role="status" aria-live="polite" className="font-medium text-foreground" data-filter-count>
              Showing {matchingIds.size} of {records.length} records{extraCount > 0 && ` · ${extraCount} extra shown outside filters`} · Page {pagination.page} of {pagination.pages}
            </p>
            <Button variant="ghost" type="button" disabled={foregroundBusy || !filterActive} onClick={() => changeFilters(EMPTY_FILTERS)}
              className="ml-auto rounded py-1 font-medium text-primary underline disabled:opacity-40 h-auto whitespace-normal">Clear filters</Button>
            {extraCount > 0 && <Button variant="ghost" type="button" disabled={foregroundBusy} onClick={hideExtraRecords}
              className="rounded py-1 text-primary underline disabled:opacity-50 h-auto whitespace-normal">Hide extra {extraCount === 1 ? 'record' : 'records'}</Button>}
          </div>
          {filters.duplicate === 'NO_MATCHES' && <p className="text-xs text-muted-foreground">No matches found by the latest check; this does not establish that a person is unique. Records without a duplicate check are not included.</p>}
          {filterActive && <p className="text-xs text-muted-foreground">Matches keep reporting order. Page numbers above describe this view; row locations show the full import. Validate all checks the whole import. Registration uses eligible Ready records across the whole import.</p>}
        </section>}

        {batch && !loading && !error && <section data-viewport-anchor="batch-records" tabIndex={-1} className="rounded-xl border border-border bg-card focus:outline-none">
          {pageControls('Top')}
          {filterActive && matchingIds.size === 0 && <p className="px-4 pb-3 text-sm font-semibold text-foreground" data-no-filter-matches>No matching records in this import.{extraCount > 0 ? ' The retained records below are outside your filters.' : ''}</p>}
          {pinnedRecord && <p className="px-4 pb-3 text-xs text-warning">The open record is kept above this page so its edits are not lost. Changing page will ask before discarding unsaved changes.</p>}
        </section>}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : error ? (
            <div className="px-5 py-4 text-sm text-danger">{error}</div>
          ) : (
            <Table className="w-full text-sm">
              <caption className="px-4 py-3 text-left text-xs text-muted-foreground">
                Reporting order: confirmed levels first, then incomplete historical chains with managers before reports. Problems follow; excluded rows are last. A valid manager assignment may remain pending after registration.
                Row numbers refer to the spreadsheet. Reporting errors must be resolved before registration.
              </caption>
              <thead>
                <tr className="bg-muted text-muted-foreground border-b border-border">
                  <th className="w-10 px-3 py-3" />
                  <th className="max-sm:hidden text-left px-4 py-3 font-semibold text-xs uppercase tracking-wide">Excel row</th>
                  <th className="max-sm:hidden text-left px-4 py-3 font-semibold text-xs uppercase tracking-wide">Code</th>
                  <th className="text-left px-4 py-3 font-semibold text-xs uppercase tracking-wide">Name</th>
                  <th className="max-sm:hidden text-left px-4 py-3 font-semibold text-xs uppercase tracking-wide">Department</th>
                  <th className="text-left px-4 py-3 font-semibold text-xs uppercase tracking-wide">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageRecords.map((rec) => {
                  const resolution = hierarchy?.byRecord[rec.id];
                  const waiting = waitingOnChain(rec, resolution);
                  const chainNotice = chainRegistrationNotice(rec, resolution);
                  const open = openRow === rec.id;
                  const recent = !open && lastRow === rec.id;
                  // The row's findings. Phones show them on a full-width line under the row, so they don't squeeze the name.
                  const shownFindings = (rec.validationErrors ?? []).filter(err => (!open || isChainFinding(err.field, resolution)) && !(chainNotice?.kind === 'blocked' && isChainFinding(err.field, resolution)));
                  const rowIssues = shownFindings.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {shownFindings.map((err, i) => (
                        <li key={i} data-finding-severity={err.severity} className={`flex items-start gap-1 text-xs ${isChainFinding(err.field, resolution) || err.field === 'duplicateReview' || err.severity === 'warning' ? 'text-warning' : 'text-danger'}`}>
                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                          {isChainFinding(err.field, resolution) ? (resolution?.error ?? err.message) : err.field === 'duplicateReview' || err.field === 'extraFields' ? err.message : `${findingFieldLabel(err.field)}: ${err.message}`}
                        </li>
                      ))}
                    </ul>
                  );
                  return (
                    <Fragment key={rec.id}>
                      <tr
                        key={rec.id}
                        ref={element => { if (element) rowRefs.current.set(rec.id, element); else rowRefs.current.delete(rec.id); }}
                        tabIndex={0}
                        aria-expanded={open}
                        aria-controls={open ? `editor-${rec.id}` : undefined}
                        data-viewport-anchor={`row:${rec.id}`} data-record-id={rec.id}
                        onClick={() => toggleRow(rec.id)}
                        onKeyDown={event => {
                          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault(); toggleRow(rec.id);
                          }
                        }}
                        className={`transition-colors cursor-pointer align-top ${open ? "bg-info-subtle" : recent ? "bg-warning-subtle" : "hover:bg-muted"}`}
                      >
                        <td className={`px-3 py-3 border-l-4 ${open ? "border-info text-info" : recent ? "border-warning text-warning" : "border-transparent text-muted-foreground"}`}>
                          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </td>
                        <td className="max-sm:hidden px-4 py-3 text-xs text-muted-foreground">{rec.rowNumber ?? "—"}</td>
                        <td className="max-sm:hidden px-4 py-3 text-xs font-mono text-muted-foreground">{rec.employeeCode ?? "—"}</td>
                        <td className="px-3 sm:px-4 py-3 min-w-0">
                          <p className="font-medium text-foreground break-words">
                            {personFullName(rec) || "—"}
                          </p>
                          <p data-record-mobile-meta className="sm:hidden mt-0.5 text-[11px] text-muted-foreground break-words">
                            Row {rec.rowNumber ?? "—"} · <span className="font-mono">{rec.employeeCode ?? "—"}</span> · {rec.currentDepartment || "No department"}
                          </p>
                          <p data-record-location className="mt-1 text-[11px] text-muted-foreground">Import position {recordPositions.get(rec.id)} · Page {Math.ceil((recordPositions.get(rec.id) ?? 1) / pageSize)}{filterActive ? ' of full import' : ''}</p>
                          {!matchingIds.has(rec.id) && <p className="mt-1 text-xs font-semibold text-warning">Retained for review · not a filter match{open ? ' · open record' : ''}</p>}
                          {(!open || resolution?.errorScope === 'UPSTREAM') && !chainNotice && hierarchy?.byRecord[rec.id]?.error && !rec.validationErrors?.some(e => e.field === 'reportingToName') && (
                            <p className={`mt-1 text-xs ${resolution?.errorScope === 'UPSTREAM' ? 'text-warning' : 'text-danger'}`}>{hierarchy.byRecord[rec.id].error} {rec.status === 'REGISTERED' ? 'Registration is preserved; correct reporting on the employee profile.' : 'Save or validate to refresh the record status.'}</p>
                          )}
                          {rowIssues && <div className="max-sm:hidden">{rowIssues}</div>}
                          {rec.status !== 'EXCLUDED' && <ReportingChain resolution={resolution} currentId={rec.id} onVisit={visitRow} disabled={busy} />}
                          {rec.exclusionReason && (
                            <p className="mt-1 text-xs text-muted-foreground italic">{rec.exclusionReason}</p>
                          )}
                          {rec.status === 'EXCLUDED' && (
                            <Button variant="ghost" type="button" data-row-put-back
                              disabled={foregroundBusy || editorDirty || countryUnsaved || (closed && batch?.status !== "REGISTERED")}
                              onClick={event => { event.stopPropagation(); include.mutate(rec.id); }}
                              onKeyDown={event => event.stopPropagation()}
                              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-info underline underline-offset-2 hover:text-info disabled:opacity-50 disabled:no-underline h-auto whitespace-normal">
                              <Undo2 className="h-3 w-3" /> Put back in
                            </Button>
                          )}
                        </td>
                        <td className="max-sm:hidden px-4 py-3 text-muted-foreground">{rec.currentDepartment ?? "—"}</td>
                        <td className="px-4 py-3">
                          <RecordStatusPill status={rec.status} waiting={waiting} review={needsDuplicateReview(rec, resolution)} />
                          {rec.status === 'READY' && registrationAccess(user?.roleLevel, rec.beesAccessLevel) === 'ADMIN_REQUIRED'
                            && <p className="mt-1 text-xs text-warning">Admin registration required</p>}
                          {rec.status !== 'EXCLUDED' && !chainNotice && hierarchy?.byRecord[rec.id] && (
                            <p className={`mt-2 text-xs ${resolution?.errorScope === 'UPSTREAM' ? 'text-warning' : hierarchy.byRecord[rec.id].error ? 'text-danger' : 'text-muted-foreground'}`}>
                              {resolution?.errorScope === 'UPSTREAM' ? 'Reporting chain needs attention' : isReportingBody(resolution?.target) ? `Reports to ${reportingBodyLabel(resolution.target)}` : REPORTING_STATE_LABELS[hierarchy.byRecord[rec.id].state]}
                            </p>
                          )}
                          {!chainNotice && !resolution?.error && resolution?.warning && <p className="mt-1 text-xs text-warning">{resolution.chain?.length
                            ? resolution.state === 'PENDING' ? `Awaiting ${resolution.managerName || 'manager'}’s registration.` : 'Further reporting details shown in chain.'
                            : resolution.warning}</p>}
                          <OnboardingChainNotice record={rec} resolution={resolution} batchId={id} returnTo={externalReturn}
                            disabled={busy} location={blockerLocation(resolution?.blocker?.recordId)} onVisit={targetId => visitRow(targetId, rec.id, true)} />
                          {rec.status === 'REGISTERED' && rec.employeeId && (
                            <Link onClick={e => e.stopPropagation()} href={`/ems/employees/${rec.employeeId}#reporting-manager`} className="mt-2 inline-block text-xs text-info underline">View reporting assignment</Link>
                          )}
                        </td>
                      </tr>
                      {rowIssues && (
                        <tr data-row-issues className={`sm:hidden !border-t-0 cursor-pointer ${open ? "bg-info-subtle" : recent ? "bg-warning-subtle" : ""}`} onClick={() => toggleRow(rec.id)}>
                          <td colSpan={6} className={`border-l-4 px-3 pb-3 pt-0 ${open ? "border-info" : recent ? "border-warning" : "border-transparent"}`}>{rowIssues}</td>
                        </tr>
                      )}
                      {open && (
                        <tr key={`${rec.id}-editor`} id={`editor-${rec.id}`}>
                          <td colSpan={6} className="p-0 border-l-4 border-info">
                            <RecordEditor
                              onClose={options => closeRow(rec.id, options?.force)}
                              phoneNotice={feedbackInDock && saveNotice ? feedbackBody(true) : null}
                              phoneReturn={feedbackInDock && !saveNotice ? (() => {
                                const link = returnLink();
                                return link ? <Button variant="ghost" type="button" disabled={busy} onClick={link.go} title={link.label} aria-label={link.label}
                                  className={`h-auto whitespace-normal shrink-0 text-[11px] ${FEEDBACK_LINK}`}>Return</Button>
                                  : externalReturn ? <Link href={externalReturn} title="Return to review record" aria-label="Return to review record"
                                    onClick={event => { if (foregroundBusy || !mayLeavePage()) event.preventDefault(); }} className={`shrink-0 text-[11px] ${FEEDBACK_LINK}`}>Return</Link> : null;
                              })() : null}
                              actorRole={user?.roleLevel}
                              toolbarHost={editorToolbarHost}
                              record={rec}
                              batch={batch!}
                              reportingOptions={hierarchy?.options ?? []}
                              reportingSuggestions={hierarchy?.suggestionsByRecord?.[rec.id] ?? []}
                              onDirtyChange={onDirtyChange}
                              reviewSequence={saveNotice?.id === rec.id ? saveNotice.sequence : 0}
                              reportingResolution={hierarchy?.byRecord[rec.id]}
                              required={required}
                              saving={busy || countryUnsaved || (closed && !(batch?.status === "REGISTERED" && rec.status === "EXCLUDED"))}
                              exclusionError={
                                actionError?.kind === 'exclude' && actionError.recordId === rec.id
                                  ? actionError.message
                                  : undefined
                              }
                              inclusionError={actionError?.kind === 'include' && actionError.recordId === rec.id ? actionError.message : undefined}
                              onSaveHod={(target, expectedVersion) => saveHod.mutateAsync({recordId: rec.id, target, expectedVersion})}
                              onHodSaved={updated => { finishRecordAction(updated, rec.id, 'Reviewed'); queryClient.invalidateQueries({queryKey: ['ems-people-links']}); queryClient.invalidateQueries({queryKey: ['ems-onboarding-batches']}); }}
                              onSave={(data) => save.mutateAsync({ recordId: rec.id, data })}
                              onSaved={updated => finishRecordAction(updated, rec.id, 'Saved')}
                              onConfirmDuplicate={async token => { await confirmDuplicate.mutateAsync({recordId: rec.id, token}); }}
                              onUndoDuplicate={async token => { await undoDuplicate.mutateAsync({recordId: rec.id, token}); }}
                              reviewReturnTo={externalReturn}
                              onVisit={targetId => visitRow(targetId, rec.id, true)}
                              onRefreshDuplicates={() => { queryClient.invalidateQueries({queryKey}); }}
                              onExclude={(reason) => exclude.mutate({ recordId: rec.id, reason })}
                              onInclude={() => include.mutate(rec.id)}
                              onManageColumns={() => { beginAction(); setColumnsOpen(true); }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {displayedRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground text-sm">
                      {records.length === 0 ? 'No records in this import.' : 'No records match these filters. Change or clear the filters above.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </Table>
          )}
        </div>
        {batch && !loading && !error && pageControls('Bottom')}
        </div>
        {/* Outside the horizontal table scroller: stick to the actual page scroll area. */}
        <div ref={setEditorToolbarHost} data-editor-toolbar-host className="pointer-events-none sticky bottom-3 z-40 flex flex-col gap-1.5" />
      </div>
      <HodBulkConfirmDialog open={hodBulkOpen} suggestions={hodSuggestions.ready} individual={hodSuggestions.individual}
        running={hodBulkRunning} progress={hodBulkProgress} error={hodBulkError}
        onConfirm={keys => void confirmSuggestedHods(keys)} onClose={() => setHodBulkOpen(false)} />
      {inviteOpen && batch && accessToken && (
        <InvitationDialog accessToken={accessToken} title={`Invite employees registered from “${batch.label ?? 'this import'}”`}
          selection={{ filters: { source: "IMPORTED", importBatchId: batch.id } }} onClose={() => setInviteOpen(false)} />
      )}
      {columnsOpen && batch && accessToken && (
        <ImportedColumnsDialog batch={batch} accessToken={accessToken}
          onClose={() => setColumnsOpen(false)}
          onDone={(updated, message) => finishBatchAction(updated, message)} />
      )}
      {excludeRemainingOpen && accessToken && (
        <ExcludeRemainingDialog
          batchId={id}
          accessToken={accessToken}
          onClose={() => setExcludeRemainingOpen(false)}
          onDone={(updated, excluded) => {
            setExcludeRemainingOpen(false);
            setEditorDirty(false); setOpenRow(null);
            finishBatchAction(updated, `Excluded ${excluded} remaining record${excluded === 1 ? '' : 's'}`);
            queryClient.invalidateQueries({ queryKey: ["ems-onboarding-batches"] });
          }}
        />
      )}
    </ProtectedRoute>
  );
}
