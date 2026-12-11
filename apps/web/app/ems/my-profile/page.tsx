import { MyProfileView } from "@/components/profile/MyProfileView";
import { MyAnalytics, MyCompletenessPanel, MyModules } from "@/components/ems/LifecycleRecord";
import { MyProfileBreadcrumbs } from "@/components/ems/EmsBreadcrumbs";

export default function MyProfilePage() {
  return (
    <MyProfileView
      breadcrumbs={<MyProfileBreadcrumbs />}
      modules={<MyModules />}
      analytics={<MyAnalytics />}
      completeness={<MyCompletenessPanel />}
    />
  );
}
