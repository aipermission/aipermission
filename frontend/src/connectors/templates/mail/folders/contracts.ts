import type { MailConnectionForm, MailProfileForm } from "../form-types";

export type MailFolder = { name: string; role: string; selectable: boolean };
export type FolderPermission = "allowed_read_folders" | "allowed_mutation_source_folders" | "allowed_mutation_destination_folders";
export type FolderRole = "sent_folder" | "archive_folder" | "trash_folder";
export type FolderChanges = Partial<Record<FolderPermission | FolderRole, string>>;
export type FolderChange = { [_Key in FolderPermission | FolderRole]: [_Key, string] }[FolderPermission | FolderRole];
export const folderPermissionFields = [
  ["allowed_read_folders", "Readable folders", "Read"],
  ["allowed_mutation_source_folders", "Writable source folders", "Change"],
  ["allowed_mutation_destination_folders", "Move destinations", "Move to"],
] as const;
export const folderRoleFields = [
  ["sent_folder", "Sent folder"],
  ["archive_folder", "Archive folder"],
  ["trash_folder", "Trash folder"],
] as const;

export function folderNames(value: string) {
  // Commas belong to IMAP names; the editor uses one exact name per line.
  return [
    ...new Set(
      value
        .split(/\r?\n/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

export function sameFolder(left: string, right: string) {
  return folderKey(left) === folderKey(right);
}

export function folderKey(name: string) {
  return name.toLowerCase() === "inbox" ? "INBOX" : name;
}

export function folderSelected(value: string, name: string) {
  return folderNames(value).some((selected) => sameFolder(selected, name));
}

export function selectFolder(form: MailProfileForm, field: FolderPermission, name: string, selected: boolean): FolderChanges {
  const names = folderNames(form[field]).filter((entry) => !sameFolder(entry, name));
  if (selected) names.push(name);
  const changes: FolderChanges = { [field]: names.join("\n") };
  if (field === "allowed_mutation_destination_folders" && !selected) {
    for (const role of ["archive_folder", "trash_folder"] as const) if (sameFolder(form[role], name)) changes[role] = "";
  }
  return changes;
}

export function selectFolderRole(form: MailProfileForm, role: FolderRole, name: string): FolderChanges {
  const changes: FolderChanges = { [role]: name };
  if (name && role !== "sent_folder" && !folderSelected(form.allowed_mutation_destination_folders, name)) {
    changes.allowed_mutation_destination_folders = [...folderNames(form.allowed_mutation_destination_folders), name].join("\n");
  }
  return changes;
}

export function folderTargetSignature(form: Partial<MailConnectionForm>) {
  return JSON.stringify([form.connection_mode, form.transport_target_ref, form.imap_host, form.imap_port, form.imap_tls_mode]);
}

export function folderInventory(value: unknown): { folders: MailFolder[]; truncated: boolean } {
  if (!value || typeof value !== "object" || !("folders" in value) || !Array.isArray(value.folders)) throw invalidInventory();
  if (!("bounded" in value) || value.bounded !== true || !("truncated" in value) || typeof value.truncated !== "boolean")
    throw invalidInventory();
  if (!("trust" in value) || value.trust !== "untrusted_external_content" || value.folders.length > 200) throw invalidInventory();
  const names = new Set<string>();
  const folders = value.folders.map((folder: unknown) => {
    if (!folder || typeof folder !== "object" || !("name" in folder) || typeof folder.name !== "string") throw invalidInventory();
    const name = folder.name;
    if (!name || new TextEncoder().encode(name).length > 1024 || [...name].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
      throw invalidInventory();
    if (!("selectable" in folder) || typeof folder.selectable !== "boolean") throw invalidInventory();
    if (!("role" in folder) || typeof folder.role !== "string") throw invalidInventory();
    const role = folder.role.includes("[REDACTED") ? "" : folder.role;
    if (!["", "inbox", "sent", "drafts", "archive", "trash", "junk"].includes(role)) throw invalidInventory();
    // Projection may collapse distinct secret-bearing names into one display label.
    if (names.has(name)) {
      if (name.includes("[REDACTED")) return null;
      throw invalidInventory();
    }
    names.add(name);
    return {
      name,
      selectable:
        folder.selectable && name === name.trim() && !name.startsWith("\u0085") && !name.endsWith("\u0085") && !name.includes("[REDACTED"),
      role,
    };
  });
  if (!("count" in value) || value.count !== value.folders.length) throw invalidInventory();
  return { folders: folders.filter((folder) => folder !== null), truncated: value.truncated };
}

function invalidInventory() {
  return new Error("Invalid mailbox folder discovery response.");
}
