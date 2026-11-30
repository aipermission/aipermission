import { expect, it, vi } from "vitest";
import { emptyForm, formFromTarget, save } from "../../connectors/templates/mail/model";
import {
  folderInventory,
  folderNames,
  folderSelected,
  folderTargetSignature,
  sameFolder,
  selectFolder,
  selectFolderRole,
} from "../../connectors/templates/mail/folders/contracts";

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("../../lib/api.ts", () => ({ apiPost: api.post }));

const inventory = (folders: unknown[]) => ({
  folders,
  count: folders.length,
  bounded: true,
  truncated: false,
  trust: "untrusted_external_content",
});
const folder = { name: "Deleted", role: "trash", selectable: true };

it("validates bounded untrusted metadata and preserves exact hierarchical names", () => {
  expect(folderInventory(inventory([folder, { name: "Projects/2026, invoices", role: "", selectable: true }])).folders[1].name).toBe(
    "Projects/2026, invoices",
  );
  expect(folderInventory({ ...inventory([]), truncated: true })).toEqual({ folders: [], truncated: true });
  expect(folderInventory(inventory([{ ...folder, name: " leading" }])).folders[0].selectable).toBe(false);
  for (const name of ["Reports\u0085", "\u0085Reports"])
    expect(folderInventory(inventory([{ ...folder, name }])).folders[0].selectable).toBe(false);
  for (const marker of ["[REDACTED]", "[REDACTED CREDENTIAL]", "[REDACTED VAULT VALUE]", "[REDACTED PRIVATE KEY]"])
    expect(folderInventory(inventory([{ ...folder, name: `${marker}/Invoices` }])).folders[0].selectable).toBe(false);
  for (const value of [
    null,
    {},
    { folders: null },
    inventory([null]),
    inventory([{}]),
    inventory([{ ...folder, name: 1 }]),
    inventory([{ ...folder, name: "" }]),
    inventory([{ ...folder, name: "x".repeat(1025) }]),
    inventory([{ ...folder, name: "folder\ncommand" }]),
    inventory([{ ...folder, name: "folder\x7f" }]),
    inventory([{ ...folder, selectable: "true" }]),
    inventory([{ ...folder, role: "execute" }]),
    inventory([folder, folder]),
    inventory(Array.from({ length: 201 }, (_, i) => ({ ...folder, name: `folder-${i}` }))),
    { ...inventory([folder]), count: 2 },
    { ...inventory([]), bounded: false },
    { ...inventory([]), truncated: "false" },
    { ...inventory([]), trust: "trusted" },
  ]) {
    expect(() => folderInventory(value)).toThrow("Invalid mailbox folder discovery response");
  }
});

it("changes only the explicitly selected permission and clears invalid role bindings on removal", () => {
  const form = {
    ...emptyForm(),
    allowed_mutation_destination_folders: "Archive\nDeleted",
    archive_folder: "Archive",
    trash_folder: "Deleted",
  };
  expect(selectFolder(form, "allowed_read_folders", "Junk", true)).toEqual({ allowed_read_folders: "INBOX\nJunk" });
  expect(selectFolder(form, "allowed_mutation_destination_folders", "Deleted", false)).toEqual({
    allowed_mutation_destination_folders: "Archive",
    trash_folder: "",
  });
  expect(selectFolder(form, "allowed_mutation_destination_folders", "Archive", false)).toEqual({
    allowed_mutation_destination_folders: "Deleted",
    archive_folder: "",
  });
  expect(selectFolder(form, "allowed_read_folders", "inbox", false)).toEqual({ allowed_read_folders: "" });
  expect(form.allowed_mutation_destination_folders).toBe("Archive\nDeleted");
});

it("preserves usable folders when mandatory masking collapses names or role metadata", () => {
  const masked = { name: "[REDACTED CREDENTIAL]/Invoices", role: "[REDACTED CREDENTIAL]", selectable: true };
  const response = folderInventory(inventory([masked, masked, { name: "INBOX", role: "inbox", selectable: true }]));
  expect(response.folders).toEqual([
    { ...masked, role: "", selectable: false },
    { name: "INBOX", role: "inbox", selectable: true },
  ]);
  expect(folderInventory(inventory([{ ...folder, role: "[REDACTED CREDENTIAL]" }])).folders).toEqual([{ ...folder, role: "" }]);
  expect(() => folderInventory(inventory([{ ...masked, role: 1 }]))).toThrow("Invalid mailbox folder discovery response");
  expect(() => folderInventory(inventory([{ ...masked, role: "invented" }]))).toThrow("Invalid mailbox folder discovery response");
});

it("role selection grants only its necessary move destination, never read or source mutation access", () => {
  const form = emptyForm();
  expect(selectFolderRole(form, "trash_folder", "Deleted")).toEqual({
    trash_folder: "Deleted",
    allowed_mutation_destination_folders: "Deleted",
  });
  expect(selectFolderRole(form, "archive_folder", "Archive")).toEqual({
    archive_folder: "Archive",
    allowed_mutation_destination_folders: "Archive",
  });
  expect(selectFolderRole(form, "sent_folder", "Sent")).toEqual({ sent_folder: "Sent" });
  expect(selectFolderRole(form, "trash_folder", "")).toEqual({ trash_folder: "" });
  expect(selectFolderRole({ ...form, allowed_mutation_destination_folders: "Deleted" }, "trash_folder", "Deleted")).toEqual({
    trash_folder: "Deleted",
  });
  expect(folderSelected("INBOX\nProjects/2026, invoices", "Projects/2026, invoices")).toBe(true);
  expect(folderNames("INBOX\r\nINBOX\n\nSent")).toEqual(["INBOX", "Sent"]);
  expect(sameFolder("inbox", "INBOX")).toBe(true);
  expect(sameFolder("\u0131nbox", "INBOX")).toBe(false);
  expect(sameFolder("deleted", "Deleted")).toBe(false);
});

it("round-trips exact comma-containing folder names through saved profiles and write payloads", async () => {
  const form = formFromTarget({
    target: {
      id: 4,
      connector_kind: "mail",
      name: "Mailbox",
      config: { imap_host: "mail.example.test" },
      profiles: [
        {
          id: 5,
          label: "Mailbox",
          kind: "password",
          public: {
            mailbox_address: "mailbox@example.test",
            allowed_read_folders: ["INBOX", "Projects/2026, invoices"],
            allowed_mutation_destination_folders: "Archive,Deleted",
          },
        },
      ],
    },
  });
  expect(form.allowed_read_folders).toBe("INBOX\nProjects/2026, invoices");
  expect(form.allowed_mutation_destination_folders).toBe("Archive\nDeleted");
  expect(form.folder_saved_target_signature).toBe(folderTargetSignature(form));
  api.post.mockResolvedValueOnce({ id: 4, profiles: [] });
  await save({
    mode: "create",
    form,
  });
  expect(api.post).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({
      profile: expect.objectContaining({ public: expect.objectContaining({ allowed_read_folders: ["INBOX", "Projects/2026, invoices"] }) }),
    }),
  );
});
