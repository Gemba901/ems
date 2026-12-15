import type { QueryClient } from "@tanstack/react-query";

export function invalidateIdentityRecord(client: QueryClient, scope: string, employeeId: string) {
  for (const key of [["ems-identity", scope], ["ems-identity-expiry", scope], ["ems-licence-eligibility", scope], ["calendar-agenda"], ["ems-dashboard"],
    ["ems-employees"], ["ems-employees-list"], ["ems-lifecycle-me"], ["ems-lifecycle-overview"],
    ["ems-lifecycle-employee", employeeId], ["ems-employee", employeeId], ["employee", employeeId],
    ["ems-my-profile"], ["employee-me"]]) {
    void client.invalidateQueries({ queryKey: key });
  }
}
