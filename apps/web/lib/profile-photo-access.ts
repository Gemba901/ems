import { Role } from "@/types/role";

export function profilePhotoAccess(modulesKnown: boolean, hasEms: boolean, viewer: {
  roleLevel: Role; isAdminOrg: boolean;
} | null, own: boolean) {
  if (!modulesKnown || !viewer) return "read-only";
  const managed = hasEms || viewer.isAdminOrg;
  if (managed && viewer.roleLevel === Role.HR) return "identity";
  if (!own) return "read-only";
  if (managed) return "request-correction";
  return "self-upload";
}
