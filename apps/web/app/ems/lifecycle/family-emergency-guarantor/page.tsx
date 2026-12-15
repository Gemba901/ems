import { Suspense } from "react";
import { RecordModuleLanding } from "@/components/ems/RecordModule";

/**
 * Module 3, Family & Emergency Contacts: HR sees everyone's scores; HODs also get their department's next of kin and emergency
 * contacts; everyone sees their own details.
 */
export default function FamilyEmergencyPage() {
  // Suspense: the HR list reads its filters from the address (Next.js asks for one around that).
  return <Suspense><RecordModuleLanding slug="family-emergency-guarantor" /></Suspense>;
}
