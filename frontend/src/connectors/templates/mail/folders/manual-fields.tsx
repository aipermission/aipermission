import { Field, Input, Textarea } from "../../../../components/ui/form";
import type { MailProfileForm } from "../form-types";
import type { ConnectorFieldChange } from "../../_shared/connector-form-types";
import { folderPermissionFields, folderRoleFields } from "./contracts";

export type FolderFieldsProps = { form: MailProfileForm; onChange: ConnectorFieldChange<MailProfileForm> };

export function ManualFolderFields({ form, onChange, roles = true }: FolderFieldsProps & { roles?: boolean }) {
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-3">
        {folderPermissionFields.map(([field, label]) => (
          <Field key={field}>
            {label}
            <Textarea
              className="min-h-24 font-mono text-xs"
              value={form[field]}
              onChange={(event) => onChange(field, event.target.value)}
              placeholder="One folder per line"
            />
          </Field>
        ))}
      </div>
      {roles ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {folderRoleFields.map(([field, label]) => (
            <Field key={field}>
              {label}
              <Input value={form[field]} onChange={(event) => onChange(field, event.target.value)} />
            </Field>
          ))}
        </div>
      ) : null}
    </>
  );
}
