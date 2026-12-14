import { CoachingPage } from "@/components/leadership-excellence/reviews-development/CoachingPage";
import { DevelopmentSource } from "@/components/leadership-excellence/reviews-development/DevelopmentSource";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (typeof params.coachingId === "string")
    return <DevelopmentSource kind="coaching" id={params.coachingId} />;
  return <CoachingPage />;
}
