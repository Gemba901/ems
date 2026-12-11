import { ReviewsPage } from "@/components/leadership-excellence/reviews-development/ReviewsPage";
import { DevelopmentSource } from "@/components/leadership-excellence/reviews-development/DevelopmentSource";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (typeof params.reviewId === "string")
    return (
      <DevelopmentSource
        kind="review"
        id={params.reviewId}
        version={
          typeof params.version === "string" ? params.version : undefined
        }
      />
    );
  return <ReviewsPage />;
}
