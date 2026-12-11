/**
 * The employee life cycle as set out in the GPMS EMS workbook ("EMS - List of all the Modules"):
 * Onboarding, then Modules 1 to 14, in the workbook's order. Plain data, no React, so it can be tested.
 */

export type LifecycleStatus = "available" | "coming";

export interface LifecycleSection {
  /** As numbered in the workbook, e.g. "1.1". */
  code: string;
  title: string;
  /** Who acts on this section, from the workbook's "Action Owner". */
  owners: string[];
}

export interface LifecycleModule {
  slug: string;
  /** 0 for Onboarding, then the workbook's module numbers 1 to 14. */
  number: number;
  title: string;
  /** Short name for cards and breadcrumbs. */
  shortTitle: string;
  purpose: string;
  /** Kept from the workbook for the profile's sections; not shown as a spec page. */
  sections: LifecycleSection[];
  /** Where the module opens, once it exists. */
  href?: string;
  /** The module is only "in use" when the company has at least one of these BEES modules. */
  requiresAnyModule?: string[];
  /** Only Admin, HR and Super Admin use it (e.g. imports). */
  managersOnly?: boolean;
  status: LifecycleStatus;
}

const section = (code: string, title: string, owners: string): LifecycleSection => ({
  code, title, owners: owners.split("/").map((owner) => owner.trim()).filter(Boolean),
});

export const LIFECYCLE_MODULES: readonly LifecycleModule[] = [
  {
    slug: "onboarding", number: 0, title: "Employee onboarding information", shortTitle: "Onboarding",
    purpose: "The minimum company and employee information needed to register each employee on BEES.",
    sections: [
      section("1.1", "Company & employee identity", "Company HR"),
      section("1.2", "Current work assignment", "Company HR"),
      section("1.3", "Reporting & employment", "Company HR"),
    ],
    // HR sees the onboarding picture and imports; everyone else sees where their own record came from.
    href: "/ems/lifecycle/onboarding", status: "available",
  },
  {
    slug: "recruitment-joining", number: 1, title: "Manpower requisition, recruitment, background & joining",
    shortTitle: "Recruitment & joining",
    purpose: "Record how the employee was sourced, selected, checked, inducted and confirmed.",
    sections: [
      section("1.1", "Manpower requisition & requirement", "HOD / HR"),
      section("1.2", "Recruitment source & selection", "HR / HOD"),
      section("1.3", "Background & previous employment", "HR"),
      section("1.4", "Joining, induction & confirmation", "HR / Manager"),
    ],
    status: "coming",
  },
  {
    slug: "personal-contact-address", number: 2, title: "Personal, contact & address", shortTitle: "Personal & contact",
    purpose: "Maintain necessary personal identity, communication and address information.",
    sections: [
      section("2.1", "Personal information", "Employee / HR"),
      section("2.2", "Contact information", "Employee"),
      section("2.3", "Address information", "Employee"),
    ],
    // HR sees everyone's scores and opens each person; everyone else sees their own details.
    href: "/ems/lifecycle/personal-contact-address", status: "available",
  },
  {
    slug: "family-emergency-guarantor", number: 3, title: "Family, emergency & guarantor", shortTitle: "Family & emergency",
    purpose: "Maintain family, next-of-kin, emergency and employee guarantor information.",
    sections: [
      section("3.1", "Family & dependants", "Employee"),
      section("3.2", "Next of kin & emergency", "Employee / HR"),
      section("3.3", "Guarantor", "Employee / HR"),
    ],
    // HR sees everyone's scores and opens each person; HODs also get their department's contacts; staff their own.
    href: "/ems/lifecycle/family-emergency-guarantor", status: "available",
  },
  {
    slug: "employment-organisation-job", number: 4, title: "Employment, organisation & job control", shortTitle: "Employment & job",
    purpose: "Control employment terms, organisation placement, authority, job description and work pattern.",
    sections: [
      section("4.1", "Employment & contract", "HR"),
      section("4.2", "Organisation & reporting", "HR / HOD"),
      section("4.3", "Role, level, grade & job description", "HR / HOD"),
    ],
    status: "coming",
  },
  {
    slug: "identity-statutory-licences", number: 5, title: "Identity, statutory, passport & licences", shortTitle: "Identity & licences",
    purpose: "Control legal identity, statutory registration, police clearance, permits and renewable licences.",
    sections: [
      section("5.1", "Identity & statutory", "Employee / HR"),
      section("5.2", "Passport & work permit", "Employee / HR"),
      section("5.3", "Police clearance & licences", "Employee / HR / Safety"),
    ],
    status: "coming",
  },
  {
    slug: "education-skills", number: 6, title: "Education, skills & capability", shortTitle: "Education & skills",
    purpose: "Record verified qualifications, essential skills and current capability.",
    sections: [
      section("6.1", "Education & professional qualification", "Employee / HR"),
      section("6.2", "Skills & assessment", "Employee / Manager"),
    ],
    status: "coming",
  },
  {
    slug: "health-safety", number: 7, title: "Health, safety & well-being", shortTitle: "Health & safety",
    purpose: "Maintain only the necessary fitness, safety, PPE and workplace restriction controls.",
    sections: [
      section("7.1", "Fitness for work", "Authorised HR / Medical"),
      section("7.2", "Safety, PPE & incident follow-up", "Safety / Manager"),
    ],
    status: "coming",
  },
  {
    slug: "training-development", number: 8, title: "Training, development & succession", shortTitle: "Training & development",
    purpose: "Track mandatory learning, development plans, career movement and succession readiness.",
    sections: [
      section("8.1", "Training", "Manager / HR"),
      section("8.2", "Development & succession", "Employee / Manager / HR"),
    ],
    status: "coming",
  },
  {
    slug: "attendance-leave", number: 9, title: "Attendance, leave & working time", shortTitle: "Attendance & leave",
    purpose: "Summarise attendance, working-time concerns and each employee's leave position.",
    sections: [
      section("9.1", "Attendance & working time", "HR / Manager"),
      section("9.2", "Leave", "HR / Manager"),
    ],
    href: "/ems/lifecycle/attendance-leave", requiresAnyModule: ["LEAVE", "WORK"], status: "available",
  },
  {
    slug: "performance-engagement", number: 10, title: "Performance, improvement & engagement", shortTitle: "Performance & engagement",
    purpose: "Show performance results, improvement contribution and development actions.",
    sections: [
      section("10.1", "Performance", "Manager / HR"),
      section("10.2", "Improvement & engagement", "Employee / Manager"),
    ],
    status: "coming",
  },
  {
    slug: "recognition-grievance-discipline", number: 11, title: "Recognition, grievance & discipline", shortTitle: "Recognition & discipline",
    purpose: "Record recognition and restricted employee-relations actions fairly and accurately.",
    sections: [
      section("11.1", "Recognition", "Manager / HR"),
      section("11.2", "Grievance", "Authorised HR"),
      section("11.3", "Warning & discipline", "Authorised HR"),
    ],
    status: "coming",
  },
  {
    slug: "documents-policies-access", number: 12, title: "Documents, policies, assets & access", shortTitle: "Documents & access",
    purpose: "Control employee documents, acknowledgements, company property and system access.",
    sections: [
      section("12.1", "Document control", "Employee / HR"),
      section("12.2", "Policy acknowledgements", "Employee / HR"),
      section("12.3", "Assets & access", "HR / IT / Stores"),
    ],
    status: "coming",
  },
  {
    slug: "payroll-benefits", number: 13, title: "Payroll, benefits & insurance reference", shortTitle: "Payroll & benefits",
    purpose: "Keep essential payroll and benefit references without duplicating detailed payroll transactions.",
    sections: [
      section("13.1", "Payroll reference", "Restricted HR / Payroll"),
      section("13.2", "Benefits & insurance", "Restricted HR / Payroll"),
    ],
    status: "coming",
  },
  {
    slug: "exit-separation", number: 14, title: "Exit, clearance & separation", shortTitle: "Exit & separation",
    purpose: "Control notice, exit interview, clearance, final settlement, access removal and closure.",
    sections: [
      section("14.1", "Separation", "HR / Manager"),
      section("14.2", "Exit interview & clearance", "HR / Manager"),
    ],
    status: "coming",
  },
];

/** Modules with a page of their own for each person's details (HR opens /ems/employees/<id>/modules/<slug>). */
export const RECORD_MODULE_SLUGS: readonly string[] = ["personal-contact-address", "family-emergency-guarantor"];

/** Modules with sections a HOD sees for their department (Module 3: next of kin and emergency contact). */
export const HOD_CONTACT_SLUGS: readonly string[] = ["family-emergency-guarantor"];

/** Where HR opens one person's module, or nothing when the module has no page yet. */
export const employeeModuleHref = (employeeId: string, slug: string) =>
  RECORD_MODULE_SLUGS.includes(slug) ? `/ems/employees/${encodeURIComponent(employeeId)}/modules/${slug}` : undefined;

export const lifecycleModule = (slug: string | undefined) =>
  LIFECYCLE_MODULES.find((stage) => stage.slug === slug);

export const moduleLabel = (stage: Pick<LifecycleModule, "number">) =>
  stage.number === 0 ? "Onboarding" : `Module ${stage.number}`;

/** Every distinct action owner across a module's sections, in first-seen order. */
export const moduleOwners = (stage: Pick<LifecycleModule, "sections">) =>
  [...new Set(stage.sections.flatMap((section) => section.owners))];

/**
 * How a module appears to this viewer: in use (and openable) when it exists, the company has the BEES module it
 * reads from, and the viewer's role uses it. Everything else is "coming" and doesn't open.
 */
export function moduleAvailability(stage: LifecycleModule, hasModule: (key: string) => boolean, manager: boolean) {
  const open = stage.status === "available" && !!stage.href
    && (!stage.requiresAnyModule || stage.requiresAnyModule.some(hasModule))
    && (!stage.managersOnly || manager);
  return open ? { status: "available" as const, href: stage.href } : { status: "coming" as const, href: undefined };
}

export const STATUS_LABELS: Record<LifecycleStatus, string> = {
  available: "In use",
  coming: "Coming",
};

export interface ImportLike { status: string; statusCounts?: Partial<Record<string, number>> }

/** The Onboarding card's numbers: imports still open, and their records needing fixes or ready to register. */
export function onboardingNumbers(batches: readonly ImportLike[]) {
  const open = batches.filter((batch) => !["REGISTERED", "CANCELLED"].includes(batch.status));
  const sum = (status: string) => open.reduce((total, batch) => total + (batch.statusCounts?.[status] ?? 0), 0);
  return { openImports: open.length, needsFixing: sum("NEEDS_FIXING"), ready: sum("READY") };
}
