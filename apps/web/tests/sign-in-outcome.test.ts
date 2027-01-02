import { test } from "node:test";
import assert from "node:assert/strict";
import { showsLogoStep, signInOutcome, type SignInResponse } from "../lib/auth/sign-in";
import type { User } from "../store/auth.store";
import { Role } from "../types/role";

const user = (roleLevel: Role, isAdminOrg = false) => ({ id: "u1", roleLevel, isAdminOrg }) as unknown as User;

test("a workspace URL sends the person to their company's address", () => {
  assert.deepEqual(signInOutcome({ workspaceUrl: "https://acme.gembapms.tech/login" }), {
    kind: "redirect",
    url: "https://acme.gembapms.tech/login",
  });
});

test("several companies show the company list with the selection token", () => {
  const organizations = [
    { id: "o1", name: "Acme", organizationUrl: null },
    { id: "o2", name: "Beta", organizationUrl: "/logo.png" },
  ];
  assert.deepEqual(
    signInOutcome({ requiresOrgSelection: true, organizations, selectionToken: "sel" }),
    { kind: "chooseOrganization", organizations, selectionToken: "sel" },
  );
});

test("platform super admins go to /admin, everyone else to the dashboard", () => {
  const admin = signInOutcome({ user: user(Role.SUPER_ADMIN, true), accessToken: "t" });
  assert.equal(admin.kind === "signedIn" && admin.home, "/admin");
  for (const u of [user(Role.SUPER_ADMIN, false), user(Role.EMPLOYEE, true), user(Role.ADMIN)]) {
    const outcome = signInOutcome({ user: u, accessToken: "t" });
    assert.equal(outcome.kind === "signedIn" && outcome.home, "/");
  }
});

test("an unrecognised response is an error, not a silent sign-in", () => {
  assert.throws(() => signInOutcome({} as SignInResponse), /Unable to sign in/);
});

test("only company admins arriving with ?welcome=1 see the logo step", () => {
  assert.equal(showsLogoStep("?welcome=1", user(Role.ADMIN)), true);
  assert.equal(showsLogoStep("?welcome=1", user(Role.SUPER_ADMIN)), true);
  assert.equal(showsLogoStep("?welcome=1", user(Role.EMPLOYEE)), false);
  assert.equal(showsLogoStep("", user(Role.ADMIN)), false);
});
