import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CreateTaskAction from "@/app/dwms/components/actions/CreateTaskAction";
import { DwmsService } from "@/services/dwms.service";
import { LeaveService } from "@/services/leave.service";
import { getOrganizationTodayKey } from "@/app/dwms/utils/organizationDate";

const navigate = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: navigate }) }));
jest.mock("@/store/auth.store", () => {
  const state = { accessToken: "test", user: { roleLevel: "HR", organizationTimeZone: "UTC" } };
  return { useAuthStore: Object.assign(() => state, { getState: () => state }) };
});
jest.mock("@/app/dwms/utils/organizationDate", () => ({
  ...jest.requireActual("@/app/dwms/utils/organizationDate"),
  getOrganizationTodayKey: jest.fn(),
}));

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = jest.fn();
  jest.mocked(getOrganizationTodayKey).mockReturnValue("2026-12-10");
  jest.spyOn(DwmsService, "listUsers").mockResolvedValue([
    { id: "worker", name: "Test Employee", email: "employee@example.test" },
  ]);
  jest.spyOn(DwmsService, "getApprovers").mockResolvedValue({ users: [] });
  jest.spyOn(LeaveService, "getSettings").mockResolvedValue({
    organizationId: "demo", workingDays: [1, 2, 3, 4, 5], enabledTypes: [], customLeaveTypes: [],
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function openForm() {
  render(<CreateTaskAction />);
  fireEvent.change(await screen.findByPlaceholderText("e.g. Inspect the packing line"), {
    target: { value: "Operate the forklift" },
  });
  fireEvent.click(screen.getByRole("button", { name: /choose a team member/i }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /test employee/i }));
  });
  return screen.getByRole("combobox", { name: /required licence or certificate/i });
}

function review() {
  for (const name of ["Continue to when to do", "Continue to who approves", "Continue to review"]) {
    fireEvent.click(screen.getByRole("button", { name }));
  }
}

test("a licence requirement is reviewed, sent trimmed, and retained for retry after a rejection", async () => {
  const assign = jest.spyOn(DwmsService, "createAssignedTask")
    .mockRejectedValueOnce(new Error("The employee needs a current forklift certificate."))
    .mockResolvedValueOnce({});
  const kind = await openForm();
  fireEvent.change(kind, { target: { value: "occupational" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue to when to do" }));
  const name = screen.getByRole("textbox", { name: /required licence or certificate name/i });
  expect(name).toBeRequired();
  fireEvent.change(name, { target: { value: " Forklift operator " } });
  review();
  expect(screen.getByText("Forklift operator")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Assign task" }));
  expect(await screen.findByText("The employee needs a current forklift certificate.")).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
  expect(assign).toHaveBeenCalledWith("test", expect.objectContaining({
    assignedToId: "worker", licenceRequirement: { kind: "occupational", requirement: "Forklift operator" },
  }));
  fireEvent.click(screen.getByRole("button", { name: "Assign task" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith("/dwms/tasks?view=by-me"));
  expect(assign.mock.calls[1][1]).toEqual(assign.mock.calls[0][1]);
});

test("an ordinary task can be assigned after clearing a previous licence selection", async () => {
  const assign = jest.spyOn(DwmsService, "createAssignedTask").mockResolvedValue({});
  const kind = await openForm();
  expect(kind).toHaveValue("");
  fireEvent.change(kind, { target: { value: "driving" } });
  fireEvent.change(screen.getByRole("textbox", { name: /required driving licence class/i }), {
    target: { value: "B" },
  });
  fireEvent.change(kind, { target: { value: "" } });
  review();
  fireEvent.click(screen.getByRole("button", { name: "Assign task" }));
  await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  expect(assign.mock.calls[0][1].licenceRequirement).toBeUndefined();
});
