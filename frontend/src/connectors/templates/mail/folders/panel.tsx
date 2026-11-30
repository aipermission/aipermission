import { FolderSync, LoaderCircle } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { Checkbox, Field, Select } from "../../../../components/ui/form";
import { Notice } from "../../../../components/ui/notice";
import {
  folderNames,
  folderKey,
  selectFolder,
  selectFolderRole,
  folderPermissionFields as permissions,
  folderRoleFields as roles,
} from "./contracts";
import { ManualFolderFields } from "./manual-fields";
import { useFolderDiscovery } from "./use-folder-discovery";
import type { FolderFieldsProps } from "./manual-fields";
import type { FolderChange, FolderChanges, MailFolder } from "./contracts";

export function MailFolderPanel({ form, onChange }: FolderFieldsProps) {
  const { saved, state, load } = useFolderDiscovery(form);
  const ready = state.status === "ready";
  const folders = folderRows(state.folders, form);
  const selectedFolders = new Map(permissions.map(([field]) => [field, new Set(folderNames(form[field]).map(folderKey))]));
  function apply(changes: FolderChanges) {
    for (const update of Object.entries(changes) as FolderChange[]) onChange(...update);
  }
  return (
    <section className="grid min-w-0 gap-3" aria-label="Mailbox folders">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Folder access</h3>
        <Button
          type="button"
          variant="outline"
          onClick={() => void load()}
          disabled={!saved || state.status === "loading"}
          title={saved ? "Load mailbox folders" : "Save the mailbox and reopen Edit before loading folders"}
        >
          {state.status === "loading" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FolderSync className="h-4 w-4" />}
          {state.status === "loading" ? "Loading folders..." : "Load folders"}
        </Button>
      </div>
      {state.error ? <Notice tone="bad">{state.error}</Notice> : null}
      {state.truncated ? <Notice tone="warn">Folder inventory is incomplete.</Notice> : null}
      {ready ? (
        <>
          <div className="max-h-72 min-w-0 overflow-auto rounded-md border border-stone-200">
            <table className="w-full table-fixed text-sm">
              <thead className="sticky top-0 bg-stone-100">
                <tr>
                  <th className="p-2 text-left">Folder</th>
                  {permissions.map(([field, , label]) => (
                    <th key={field} className="w-14 p-1 text-center text-xs">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {folders.map((folder) => (
                  <tr key={folder.name} className="border-t border-stone-200">
                    <td className="break-all p-2">
                      <span>{folder.name}</span>
                      {folder.role ? <span className="ml-2 text-xs text-stone-500">{folder.role}</span> : null}
                      {!folder.selectable ? <span className="block text-xs text-amber-700">Unavailable</span> : null}
                    </td>
                    {permissions.map(([field, , label]) => {
                      const selected = selectedFolders.get(field)?.has(folderKey(folder.name)) === true;
                      return (
                        <td key={field} className="p-2 text-center">
                          <Checkbox
                            aria-label={`${label} ${folder.name}`}
                            checked={selected}
                            disabled={!folder.selectable && !selected}
                            onChange={(event) => apply(selectFolder(form, field, folder.name, event.target.checked))}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {state.folders.length === 0 ? <p className="p-3 text-sm text-stone-500">No mailbox folders found.</p> : null}
          </div>
          {!state.truncated ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {roles.map(([role, label]) => (
                <Field key={role}>
                  {label}
                  <Select value={form[role]} onChange={(event) => apply(selectFolderRole(form, role, event.target.value))}>
                    <option value="">Not configured</option>
                    {form[role] && !state.folders.some((folder) => folder.selectable && folder.name === form[role]) ? (
                      <option value={form[role]} disabled>
                        {form[role]} (unavailable)
                      </option>
                    ) : null}
                    {state.folders
                      .filter((folder) => folder.selectable)
                      .map((folder) => (
                        <option key={folder.name} value={folder.name}>
                          {folder.name}
                          {folder.role ? ` · ${folder.role}` : ""}
                        </option>
                      ))}
                  </Select>
                </Field>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      <details className="grid min-w-0 gap-3" open={!saved || undefined}>
        <summary className="cursor-pointer text-sm text-stone-600">Manual folder settings</summary>
        <div className="mt-3 grid gap-3">
          <ManualFolderFields form={form} onChange={onChange} roles={!ready || state.truncated} />
        </div>
      </details>
    </section>
  );
}

function folderRows(folders: MailFolder[], form: FolderFieldsProps["form"]) {
  const rows = [...folders];
  const names = new Set(folders.map((folder) => folderKey(folder.name)));
  for (const field of [...permissions.map(([field]) => field), ...roles.map(([role]) => role)]) {
    for (const name of folderNames(form[field])) {
      if (names.has(folderKey(name))) continue;
      names.add(folderKey(name));
      rows.push({ name, role: "", selectable: false });
    }
  }
  return rows;
}
