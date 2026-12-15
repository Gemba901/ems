import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CalendarPage from "@/app/calendar/page";
import { CalendarService, type AgendaItem } from "@/services/calendar.service";
import { useAuthStore, type User } from "@/store/auth.store";
import { Role } from "@/types/role";
import { formatCalendarDate } from "@/components/calendar/calendarUtils";
import { isSupportedCalendarDate } from "@/lib/calendar-date";

const router = { replace: jest.fn() };
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("date=2027-01-01"),
  useRouter: () => router,
}));
jest.mock("@/hooks/useOrgModules", () => ({
  useOrgModules: () => ({ hasModule: () => true }),
}));

const expiry: Extract<AgendaItem, { kind: "IDENTITY_EXPIRY" }> = {
  kind: "IDENTITY_EXPIRY", id: "expiry-1", title: "Passport expiry · Jane Tester",
  allDay: true, color: "TANGERINE", startAt: "2027-01-01T00:00:00Z", endAt: "2027-01-01T23:59:59Z",
  detail: { employeeId: "emp-1", employeeName: "Jane Tester", documentType: "passport", documentLabel: "Passport", expiryDate: "2027-01-01" },
};

function setActor(role: Role) {
  const user: User = {
    userId: role, name: role, roleLevel: role, roleId: 1, email: null, phone: "",
    organizationId: "org", organizationName: "Demo", organizationUrl: null, organizationTimeZone: "UTC",
    isAdminOrg: false, jobTitle: null, departmentId: null,
  };
  useAuthStore.setState({ user, accessToken: role, isAuthenticated: true, _hasHydrated: true });
}

afterEach(() => jest.restoreAllMocks());

test("a linked date shows a read-only expiry and clears the HR entry when switching employee", async () => {
  const person = userEvent.setup();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  let currentExpiry = expiry;
  const agenda = jest.spyOn(CalendarService, "getAgenda").mockImplementation(async (year, month, token) => ({
    employeeId: "emp-1", pendingInvitationsCount: 0, busyDates: [],
    items: token === Role.HR && year === 2027 && month === Number(currentExpiry.detail.expiryDate.slice(5, 7)) ? [currentExpiry] : [],
  }));
  jest.spyOn(CalendarService, "getFilters").mockResolvedValue([]);
  jest.spyOn(CalendarService, "getAdminOrg").mockResolvedValue(null);
  setActor(Role.HR);
  render(<QueryClientProvider client={queryClient}><CalendarPage /></QueryClientProvider>);
  const entry = await screen.findByRole("button", { name: expiry.title });
  await person.click(entry);
  const details = within(await screen.findByRole("dialog", { name: expiry.title }));
  expect(details.getByText("Fri, 1 January 2027 · All day")).toBeVisible();
  expect(details.getByText("Jane Tester")).toBeVisible();
  expect(details.getByRole("link", { name: "Open EMS record" })).toHaveAttribute("href", "/ems/lifecycle/identity-statutory-licences/emp-1");
  expect(details.getAllByRole("button")).toHaveLength(1);
  await person.click(details.getByRole("button", { name: "Close dialog" }));
  await person.click(screen.getByRole("checkbox", { name: "Document expiries" }));
  expect(screen.queryByRole("button", { name: expiry.title })).toBeNull();
  await person.click(screen.getByRole("checkbox", { name: "Document expiries" }));
  await person.click(screen.getByRole("button", { name: "Schedule" }));
  await person.click(await screen.findByRole("button", { name: /Passport expiry/ }));
  currentExpiry = {
    ...expiry, startAt: "2027-02-02T00:00:00Z", endAt: "2027-02-02T23:59:59Z",
    detail: { ...expiry.detail, expiryDate: "2027-02-02" },
  };
  await act(async () => { await queryClient.invalidateQueries({ queryKey: ["calendar-agenda"] }); });
  expect(await screen.findByText("Tue, 2 February 2027 · All day")).toBeVisible();
  expect(screen.queryByText("Fri, 1 January 2027 · All day")).toBeNull();
  act(() => setActor(Role.EMPLOYEE));
  await waitFor(() => expect(agenda).toHaveBeenCalledWith(2027, 1, Role.EMPLOYEE));
  expect(screen.queryByRole("dialog", { name: expiry.title })).toBeNull();
  expect(screen.queryByRole("button", { name: /Passport expiry/ })).toBeNull();
});

test("EMS deep links accept actual calendar dates within the agenda's year range", () => {
  expect(isSupportedCalendarDate("2028-02-29")).toBe(true);
  expect(isSupportedCalendarDate("2027-02-29")).toBe(false);
  expect(isSupportedCalendarDate("2019-12-31")).toBe(false);
  expect(isSupportedCalendarDate("2100-12-31")).toBe(true);
  expect(isSupportedCalendarDate("2101-01-01")).toBe(false);
  expect(formatCalendarDate("2027-01-01")).toBe("Fri, 1 January 2027");
});
