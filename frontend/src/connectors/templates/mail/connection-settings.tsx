import { useId } from "react";
import { ChevronRight, LockKeyhole } from "lucide-react";
import { Field, FieldWithAction, Input, Select } from "../../../components/ui/form";
import { HostPingButton } from "../host-ping-button";
import { ConnectionModeFields } from "../_shared/network-transport-fields";
import type { ConnectorFormProps } from "../_shared/connector-form-types";
import type { MailConnectionForm } from "./form-types";
import { mailProviderFromEndpoints, type MailProvider } from "./provider-presets";

type ConnectionSettingsProps = ConnectorFormProps<MailConnectionForm> & { provider: MailProvider };

export function MailConnectionSettings({ provider, form, targets, onChange }: ConnectionSettingsProps) {
  const oauthProvider = form.auth_provider === "google" ? "gmail" : form.auth_provider === "microsoft" ? "outlook" : null;
  const fixed = provider !== "custom" && oauthProvider !== null && mailProviderFromEndpoints(form) === oauthProvider;
  const fields = (
    <div className="grid min-w-0 gap-4">
      <ConnectionModeFields
        form={form}
        targets={targets}
        onChange={onChange}
        transportNotice="IMAP and SMTP hostnames resolve from the selected SSH server. The transport profile must belong to this project."
        directNotice="The local gateway connects to both mail endpoints. Use host.docker.internal only for services on the Docker host."
      />
      <MailEndpointFields prefix="imap" label="IMAP" form={form} onChange={onChange} fixed={fixed} />
      <MailEndpointFields prefix="smtp" label="SMTP" form={form} onChange={onChange} fixed={fixed} />
    </div>
  );
  if (provider === "custom") return fields;
  return (
    <details
      key={`${provider}:${form.oauth_target_id || "new"}`}
      className="group min-w-0 border-y border-stone-200"
      onInvalidCapture={(event) => {
        event.currentTarget.open = true;
      }}
    >
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium text-stone-700 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        Advanced connection settings
        {fixed ? (
          <LockKeyhole className="h-3.5 w-3.5 shrink-0" aria-label="OAuth requires fixed provider endpoints">
            <title>OAuth requires fixed provider endpoints</title>
          </LockKeyhole>
        ) : null}
      </summary>
      <div className="pb-4 pt-2">{fields}</div>
    </details>
  );
}

function MailEndpointFields({
  prefix,
  label,
  form,
  onChange,
  fixed,
}: Pick<ConnectorFormProps<MailConnectionForm>, "form" | "onChange"> & { prefix: "imap" | "smtp"; label: string; fixed: boolean }) {
  const hostField = `${prefix}_host` as const;
  const hostID = useId();
  const portField = `${prefix}_port` as const;
  const tlsField = `${prefix}_tls_mode` as const;
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border border-stone-200 p-3">
      <legend className="px-1 text-sm font-semibold text-stone-700">{label} endpoint</legend>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px_150px]">
        <FieldWithAction
          htmlFor={hostID}
          label={`${label} host`}
          action={
            <HostPingButton
              host={form[hostField]}
              port={form[portField]}
              mode={form.connection_mode}
              transportTargetRef={form.transport_target_ref}
              projectID={Number(form.project_id) || 0}
            />
          }
        >
          <Input
            id={hostID}
            value={form[hostField]}
            onChange={(event) => onChange(hostField, event.target.value)}
            readOnly={fixed}
            required
          />
        </FieldWithAction>
        <Field>
          Port
          <Input
            type="number"
            min="1"
            max="65535"
            value={form[portField]}
            onChange={(event) => onChange(portField, event.target.value)}
            readOnly={fixed}
            required
          />
        </Field>
        <Field>
          TLS mode
          <Select value={form[tlsField]} onChange={(event) => onChange(tlsField, event.target.value)} disabled={fixed}>
            <option value="implicit_tls">SSL/TLS (implicit TLS)</option>
            <option value="starttls">STARTTLS</option>
          </Select>
        </Field>
      </div>
    </fieldset>
  );
}
