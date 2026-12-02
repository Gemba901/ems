import { MyProfileView } from "@/components/profile/MyProfileView";
import { MyLifecycle } from "@/components/ems/LifecycleRecord";

export default function MyProfilePage() {
  return <MyProfileView lifecycle={<MyLifecycle />} />;
}
