import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost } from "../../lib/api";
import { MailFolderPanel } from "../../connectors/templates/mail/folders/panel";
import { ManualFolderFields } from "../../connectors/templates/mail/folders/manual-fields";
import { formFromTarget } from "../../connectors/templates/mail/model";
import type { MailProfileForm } from "../../connectors/templates/mail/form-types";

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), currentWorkspaceBinding: () => "workspace" }));
const result = {
  bounded: true,
  truncated: false,
  count: 5,
  trust: "untrusted_external_content",
  folders: [
    { name: "INBOX", role: "inbox", selectable: true },
    { name: "Deleted", role: "trash", selectable: true },
    { name: "Projects", role: "", selectable: false },
    { name: "Projects/2026, invoices", role: "", selectable: true },
    { name: "<img src=x onerror=alert(1)>", role: "", selectable: true },
  ],
};
function savedForm(profileID = 5) {
  return formFromTarget({
    target: {
      id: 4,
      connector_kind: "mail",
      name: "Mailbox",
      profiles: [
        {
          id: profileID,
          kind: "password",
          label: "Mailbox",
          public: { mailbox_address: "mailbox@example.test", allowed_read_folders: ["INBOX"] },
        },
      ],
    },
  });
}
function StatefulPanel() {
  const [form, setForm] = useState<MailProfileForm>(savedForm());
  return <MailFolderPanel form={form} onChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))} />;
}
beforeEach(() => {
  vi.mocked(apiPost).mockReset();
  vi.mocked(apiPost).mockResolvedValue(result);
});

it("retains exact manual folder entry before a saved mailbox is available", () => {
  const change = vi.fn();
  render(<ManualFolderFields form={savedForm()} onChange={change} />);
  fireEvent.change(screen.getByLabelText("Move destinations"), { target: { value: "Projects/2026, invoices" } });
  expect(change).toHaveBeenLastCalledWith("allowed_mutation_destination_folders", "Projects/2026, invoices");
  fireEvent.change(screen.getByLabelText("Trash folder"), { target: { value: "Deleted" } });
  expect(change).toHaveBeenLastCalledWith("trash_folder", "Deleted");
});

it("loads on demand only and never grants access just by discovering folders", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(<MailFolderPanel form={savedForm()} onChange={change} />);
  expect(apiPost).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByRole("checkbox", { name: "Read Deleted" });
  expect(apiPost).toHaveBeenCalledExactlyOnceWith(
    "/api/connector-targets/4/operations/discover-folders",
    { profile_id: "5", input: {} },
    expect.objectContaining({ workspaceBinding: "workspace", signal: expect.any(AbortSignal) }),
  );
  expect(screen.getByRole("checkbox", { name: "Read INBOX" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Read Deleted" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Read Projects" })).toBeDisabled();
  expect(change).not.toHaveBeenCalled();
  expect(document.querySelector("img")).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: "Read Projects/2026, invoices" }));
  expect(change).toHaveBeenLastCalledWith("allowed_read_folders", "INBOX\nProjects/2026, invoices");
});

it("keeps Trash role and move permission consistent without granting read permission", async () => {
  const user = userEvent.setup();
  render(<StatefulPanel />);
  await user.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByRole("checkbox", { name: "Move to Deleted" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Trash folder" }), "Deleted");
  expect(screen.getByRole("checkbox", { name: "Move to Deleted" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Read Deleted" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Change Deleted" })).not.toBeChecked();
  await user.click(screen.getByRole("checkbox", { name: "Move to Deleted" }));
  expect(screen.getByRole("combobox", { name: "Trash folder" })).toHaveValue("");
});

it("preserves unavailable saved folders so operators can explicitly remove them", async () => {
  const change = vi.fn();
  render(
    <MailFolderPanel
      form={{ ...savedForm(), trash_folder: "Deleted Items", allowed_mutation_destination_folders: "Deleted Items" }}
      onChange={change}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  const checkbox = await screen.findByRole("checkbox", { name: "Move to Deleted Items" });
  expect(checkbox).toBeChecked();
  expect(checkbox).not.toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Read Deleted Items" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Trash folder" })).toHaveValue("Deleted Items");
  fireEvent.click(checkbox);
  expect(change).toHaveBeenCalledWith("trash_folder", "");
});

it("does not turn a projected redaction marker into a policy identity or role", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const masked = "[REDACTED CREDENTIAL]/Invoices";
  vi.mocked(apiPost).mockResolvedValueOnce({
    ...result,
    count: 3,
    folders: [
      { name: masked, selectable: true, role: "[REDACTED CREDENTIAL]" },
      { name: masked, selectable: true, role: "trash" },
      { name: "INBOX", selectable: true, role: "inbox" },
    ],
  });
  render(<MailFolderPanel form={savedForm()} onChange={change} />);
  await user.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByRole("checkbox", { name: `Read ${masked}` });
  for (const permission of ["Read", "Change", "Move to"])
    expect(screen.getByRole("checkbox", { name: `${permission} ${masked}` })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Trash folder" })).not.toContainHTML(`value="${masked}"`);
  expect(screen.getAllByRole("checkbox", { name: `Read ${masked}` })).toHaveLength(1);
  expect(screen.getByRole("checkbox", { name: "Read INBOX" })).toBeChecked();
  expect(change).not.toHaveBeenCalled();
});

it("blocks discovery for unsaved profiles, changed endpoints and unsaved secrets", async () => {
  const form = savedForm();
  const { rerender } = render(<MailFolderPanel form={form} onChange={vi.fn()} />);
  for (const change of [
    { oauth_profile_id: undefined },
    { mailbox_address: "other@example.test" },
    { imap_password: "unsaved" },
    { imap_host: "changed.example.test" },
    { auth_provider: "microsoft" },
  ]) {
    rerender(<MailFolderPanel form={{ ...form, ...change }} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Load folders" })).toBeDisabled();
  }
  expect(apiPost).not.toHaveBeenCalled();
});

it("retains manual role configuration when the bounded folder inventory is incomplete", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  vi.mocked(apiPost).mockResolvedValueOnce({ ...result, truncated: true });
  render(<MailFolderPanel form={savedForm()} onChange={change} />);
  await user.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByText("Folder inventory is incomplete.");
  await user.click(screen.getByText("Manual folder settings"));
  const trash = screen.getByRole("textbox", { name: "Trash folder" });
  expect(trash).toBeVisible();
  fireEvent.change(trash, { target: { value: "Unlisted Trash" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Move destinations" }), { target: { value: "Unlisted Trash" } });
  expect(change).toHaveBeenCalledWith("trash_folder", "Unlisted Trash");
  expect(change).toHaveBeenCalledWith("allowed_mutation_destination_folders", "Unlisted Trash");
  expect(apiPost).toHaveBeenCalledTimes(1);
});

it("retires stale discovery on mailbox switches and aborts on unmount", async () => {
  let finish!: (_value: unknown) => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender, unmount } = render(<MailFolderPanel form={savedForm()} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  const signal = vi.mocked(apiPost).mock.calls[0][2]?.signal;
  rerender(<MailFolderPanel form={savedForm(6)} onChange={vi.fn()} />);
  await waitFor(() => expect(signal?.aborted).toBe(true));
  await act(async () => finish(result));
  expect(screen.queryByRole("checkbox", { name: "Read Deleted" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByRole("checkbox", { name: "Read Deleted" });
  expect(apiPost).toHaveBeenLastCalledWith(expect.any(String), { profile_id: "6", input: {} }, expect.any(Object));
  vi.mocked(apiPost).mockImplementationOnce(() => new Promise(() => {}));
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  const lastSignal = vi.mocked(apiPost).mock.calls.at(-1)?.[2]?.signal;
  unmount();
  expect(lastSignal?.aborted).toBe(true);
});

it("reports failed or malformed discovery without retaining stale choices", async () => {
  const { rerender } = render(<MailFolderPanel form={savedForm()} onChange={vi.fn()} />);
  vi.mocked(apiPost).mockRejectedValueOnce(new Error("Mailbox reconnect required"));
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByText("Mailbox reconnect required");
  vi.mocked(apiPost).mockResolvedValueOnce({ ...result, truncated: true });
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByText("Folder inventory is incomplete.");
  vi.mocked(apiPost).mockResolvedValueOnce({ folders: "invalid" });
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByText("Invalid mailbox folder discovery response.");
  expect(screen.queryByRole("checkbox", { name: "Read Deleted" })).not.toBeInTheDocument();
  rerender(<MailFolderPanel form={savedForm(6)} onChange={vi.fn()} />);
  vi.mocked(apiPost).mockResolvedValueOnce({ ...result, count: 0, folders: [] });
  fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
  await screen.findByText("No mailbox folders found.");
});
