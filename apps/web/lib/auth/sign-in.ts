/**
 * What the sign-in form does with each response from POST /auth/login and
 * POST /auth/select-org. Kept free of React so the tests can cover every shape.
 */
import type { User } from "@/store/auth.store";
import { Role } from "@/types/role";

export interface OrganizationChoice {
  id: string;
  name: string;
  /** Workspace address label, e.g. "acme" for acme.gembapms.tech. */
  slug?: string | null;
  /** The API sends the company's logo URL under this name. */
  organizationUrl: string | null;
}

export type SignInResponse =
  | { workspaceUrl: string }
  | { requiresOrgSelection: true; organizations: OrganizationChoice[]; selectionToken: string }
  | { user: User; accessToken: string };

export type SignInOutcome =
  /** The account belongs to one company on another address: leave this page. */
  | { kind: "redirect"; url: string }
  /** Platform address, several companies: show the list. */
  | { kind: "chooseOrganization"; organizations: OrganizationChoice[]; selectionToken: string }
  /** Signed in here. `home` is where to go next. */
  | { kind: "signedIn"; user: User; accessToken: string; home: "/" | "/admin" };

export function signInOutcome(response: SignInResponse): SignInOutcome {
  if ("workspaceUrl" in response && response.workspaceUrl) {
    return { kind: "redirect", url: response.workspaceUrl };
  }
  if ("requiresOrgSelection" in response && response.requiresOrgSelection) {
    return {
      kind: "chooseOrganization",
      organizations: response.organizations,
      selectionToken: response.selectionToken,
    };
  }
  if ("user" in response && response.user && response.accessToken) {
    const { user, accessToken } = response;
    return {
      kind: "signedIn",
      user,
      accessToken,
      home: user.isAdminOrg && user.roleLevel === Role.SUPER_ADMIN ? "/admin" : "/",
    };
  }
  throw new Error("Unable to sign in. Please try again.");
}

/** New company admins arrive from signup with ?welcome=1 and add their logo after signing in. */
export function showsLogoStep(search: string, user: Pick<User, "roleLevel">): boolean {
  return (
    new URLSearchParams(search).get("welcome") === "1" &&
    (user.roleLevel === Role.ADMIN || user.roleLevel === Role.SUPER_ADMIN)
  );
}
