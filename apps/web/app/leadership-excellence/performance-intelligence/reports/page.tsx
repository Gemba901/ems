import { Suspense } from "react";
import { IntelligenceDashboard } from "@/components/leadership-excellence/performance-intelligence/IntelligenceDashboard";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Loading performance reports…</p>}>
      <IntelligenceDashboard report />
    </Suspense>
  );
}
