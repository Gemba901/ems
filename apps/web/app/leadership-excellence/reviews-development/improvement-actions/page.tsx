import { ImprovementActionsPage } from "@/components/leadership-excellence/reviews-development/ImprovementActionsPage";
import { DevelopmentSource } from "@/components/leadership-excellence/reviews-development/DevelopmentSource";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (typeof params.actionId === "string")
    return (
      <DevelopmentSource
        kind="effectiveness"
        id={params.actionId}
        version={
          typeof params.assessmentVersion === "string"
            ? params.assessmentVersion
            : undefined
        }
      />
    );
  return <ImprovementActionsPage />;
}
