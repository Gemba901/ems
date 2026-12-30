import { Suspense } from "react";
import { RecordModuleLanding } from "@/components/ems/RecordModule";

/** Module 2, Bio-data & Contacts: HR sees everyone's scores; everyone else sees their own details. */
export default function PersonalContactPage() {
  // Suspense: the HR list reads ?gap= and ?department= from the address (Next.js asks for one around that).
  return <Suspense><RecordModuleLanding slug="personal-contact-address" /></Suspense>;
}
