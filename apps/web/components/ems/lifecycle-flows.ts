/**
 * Where each employee life-cycle module gets its information, and where it shares it: the "Data flow" under
 * each life-cycle card. Plain data, so it can be tested and corrected in one place.
 *   live: BEES does this today
 *   recommended: should be built for data integrity (other modules rely on it)
 *   planned: comes with the module or a later round
 */
export type FlowStatus = "live" | "recommended" | "planned";
export interface FlowLink { label: string; status: FlowStatus }
export interface ModuleFlow { from: FlowLink[]; to: FlowLink[] }

const live = (label: string): FlowLink => ({ label, status: "live" });
const rec = (label: string): FlowLink => ({ label, status: "recommended" });
const plan = (label: string): FlowLink => ({ label, status: "planned" });

export const MODULE_FLOWS: Record<string, ModuleFlow> = {
  "onboarding": {
    from: [live("HR imports and edits")],
    to: [
      live("Every profile"), live("Org chart, departments and HODs"), live("BEES logins and invitations"),
      live("Team Workspace teams (reporting line)"), live("Leave approvals (department, HOD)"),
      plan("LEX organisation framework"), rec("RTM task assignment and relievers"), rec("5S location category"),
      rec("Work anniversaries on the calendar (date joined)"),
    ],
  },
  "recruitment-joining": {
    from: [plan("HOD requisition"), plan("HR selection and background checks")],
    to: [plan("Onboarding (a hire becomes a record)"), plan("Probation and confirmation (Module 4)"),
      plan("Induction (Modules 7 and 8)"), plan("Probation end on the calendar")],
  },
  "personal-contact-address": {
    from: [live("HR (this module's page, every change logged)"), live("Onboarding import (names, mobile, email, gender, nationality)"),
      plan("Employee self-service, with a code for login details"), plan("Import of the new details")],
    to: [live("Preferred name on the org chart and My team"), plan("Preferred name in the greeting and top bar"),
      live("Notification channel (WhatsApp, email)"), plan("Contacts on the org chart and directory, per company settings"),
      rec("Nationality → work permit need (Module 5)"), plan("Birthdays on the calendar")],
  },
  "family-emergency-guarantor": {
    from: [live("HR (this module's page, every change logged)"), live("HR guarantor checks (HR only)"),
      live("Onboarding import (emergency contact)"), plan("Employee self-service")],
    to: [live("HODs: their department's next of kin and emergency contacts"), rec("Emergency contact for incidents (Module 7)"),
      plan("Dependants for benefits (Module 13)")],
  },
  "employment-organisation-job": {
    from: [live("HR"), plan("HOD (job description, grade)")],
    to: [live("Org chart and reporting lines"), live("Leave approvals"), rec("RTM approvals and assignment"),
      rec("Team Workspace shifts"), plan("LEX roles and levels"), plan("Payroll reference (Module 13)"), plan("EPMS"),
      plan("Contract end reminders on the calendar")],
  },
  "identity-statutory-licences": {
    from: [plan("Employee"), live("HR (national ID)"), plan("Safety (licences)")],
    to: [rec("Expiry alerts (ID, permits, licences)"), plan("Documents (Module 12)"), plan("Statutory numbers for payroll (Module 13)"),
      rec("Licence-restricted tasks in RTM (e.g. forklift)"), plan("Expiry dates on the calendar")],
  },
  "education-skills": {
    from: [plan("Employee"), live("HR (skill level)"), plan("Manager assessments")],
    to: [rec("RTM task assignment by skill"), plan("Training needs (Module 8)"), plan("SGA and Kaizen team building"),
      plan("Production skills matrix")],
  },
  "health-safety": {
    from: [plan("Authorised HR or medical"), plan("Safety"), plan("Manager")],
    to: [rec("Work restrictions → RTM assignment and shifts"), plan("PPE issue"), plan("5S and safety audits, incident follow-up"),
      plan("Medical and refresher due dates on the calendar")],
  },
  "training-development": {
    from: [plan("Manager and HR"), plan("Skill gaps (Module 6)"), plan("Mandatory training")],
    to: [plan("Skills (Module 6)"), plan("Promotion → Module 4"), plan("Performance (Module 10)"), plan("Succession for critical roles (LEX)"),
      plan("Training dates on the calendar")],
  },
  "attendance-leave": {
    from: [live("Leave"), live("Team Workspace clock-ins")],
    to: [live("Short-staffing alerts"), live("Leave calendar"), plan("Performance (Module 10)"), plan("Payroll reference (Module 13)"),
      plan("Attendance-related discipline (Module 11)")],
  },
  "performance-engagement": {
    from: [plan("EPMS and LEX KPIs"), plan("Kaizen and SGA ideas submitted and implemented"), plan("Engagement checks")],
    to: [plan("Recognition (Module 11)"), plan("Development (Module 8)"), plan("Promotion (Module 4)"), plan("Review dates on the calendar")],
  },
  "recognition-grievance-discipline": {
    from: [plan("Managers"), plan("Authorised HR"), plan("Performance (Module 10)"), plan("Attendance (Module 9)")],
    to: [plan("Performance record (Module 10)"), plan("Exit, where it applies (Module 14)")],
  },
  "documents-policies-access": {
    from: [plan("HR, IT and Stores"), plan("Certificates from Modules 5 and 6")],
    to: [rec("BEES login and system access status"), plan("Exit clearance (Module 14)")],
  },
  "payroll-benefits": {
    from: [plan("HR and payroll"), plan("Modules 4, 5 and 9")],
    to: [plan("Final settlement at exit (Module 14); reference only, never payroll transactions")],
  },
  "exit-separation": {
    from: [plan("HR and manager"), plan("Assets (Module 12)"), plan("Payroll (Module 13)")],
    to: [live("Inactive status takes the person off the org chart and pickers"), rec("Ends BEES login and module access"),
      rec("HOD and reliever reassignment"), plan("Rehire flag"), plan("Last working day on the calendar")],
  },
};

export const FLOW_STATUS_LABELS: Record<FlowStatus, string> = {
  live: "In BEES today",
  recommended: "Recommended",
  planned: "Planned",
};

/** Who sees data flows: anyone who manages people (they're about how BEES works, not about any person). */
export const canSeeFlows = (role: string | null | undefined) =>
  !!role && ["SUPER_ADMIN", "ADMIN", "HR", "MANAGEMENT", "HOD"].includes(role);
