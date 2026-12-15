import { LifecycleHub } from "@/components/ems/LifecycleHub";

/** The life cycle opened on Record completeness (linked from the EMS Dashboard). Staff get the modules as usual. */
export default function LifecycleCompletenessPage() {
  return <LifecycleHub initialTab="completeness" />;
}
