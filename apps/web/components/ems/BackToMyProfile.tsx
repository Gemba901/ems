"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

const noSubscribe = () => () => {};
/** True when the page was opened from My profile's Records tab ("…?from=my-profile"). Never on the server. */
const cameFromMyProfile = () => new URLSearchParams(window.location.search).get("from") === "my-profile";

/**
 * Staff on one of their records, opened from My profile: "Back to my profile" steps back to the same tab and spot
 * (My profile remembered it on the way out). Opened any other way, nothing shows.
 */
export function BackToMyProfile() {
  const router = useRouter();
  const shown = useSyncExternalStore(noSubscribe, cameFromMyProfile, () => false);
  if (!shown) return null;
  return (
    <Button variant="outline" type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push("/ems/my-profile"))}>
      <ChevronLeft /> Back to my profile
    </Button>
  );
}
