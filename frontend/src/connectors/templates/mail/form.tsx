import { Field, FieldWithAction, Input, Select, Textarea } from "../../../components/ui/form";
import { Notice } from "../../../components/ui/notice";
import { HostPingButton } from "../host-ping-button";
import { ConnectionModeFields } from "../_shared/network-transport-fields";
import { MailCredentialFields } from "./profile-fields";
import { mailProvider, mailProviderPresets } from "./provider-presets";
import { setMailAuthentication } from "./oauth/contracts";
import type { ConnectorFormProps } from "../_shared/connector-form-types";
import type { MailConnectionForm } from "./form-types";
import { useId } from "react";

export function MailConnectorFormTemplate({ form, mode = "create", targets = [], onChange }: ConnectorFormProps<MailConnectionForm>) {
  const provider = mode === "create" ? mailProvider(form.provider_preset) : "custom";
  const preset = mailProviderPresets[provider];
  function selectProvider(value: string) {
    const next = mailProvider(value);
    if (next === provider) return;
    const settings = mailProviderPresets[next];
    onChange("provider_preset", next);
    setMailAuthentication(next === "outlook" ? "microsoft" : next === "gmail" ? "google" : "password", form.smtp_auth_mode, onChange);
    onChange("oauth_client_id", "");
    for (const protocol of ["imap", "smtp"] as const) {
      onChange(`${protocol}_host`, settings[protocol].host);
      onChange(`${protocol}_port`, settings[protocol].port);
      onChange(`${protocol}_tls_mode`, settings[protocol].tls);
      onChange(`${protocol}_username`, "");
      onChange(`${protocol}_password`, "");
    }
  }
  return (
    <>
      <Notice tone="good">Mail reads use IMAP without changing read state. Sending uses SMTP and remains a separate write action.</Notice>
      <Field>
        Connector name
        <Input value={form.name} onChange={(event) => onChange("name", event.target.value)} required />
      </Field>
      {mode === "create" ? (
        <Field>
          Mail provider
          <Select value={provider} onChange={(event) => selectProvider(event.target.value)}>
            {Object.entries(mailProviderPresets).map(([value, option]) => (
              <option key={value} value={value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {preset.notice ? <Notice tone={preset.requiresOAuth ? "warn" : "neutral"}>{preset.notice}</Notice> : null}
      <ConnectionModeFields
        form={form}
        targets={targets}
        onChange={onChange}
        transportNotice="IMAP and SMTP hostnames resolve from the selected SSH server. The transport profile must belong to this project."
        directNotice="The local gateway connects to both mail endpoints. Use host.docker.internal only for services on the Docker host."
      />
      <MailEndpointFields prefix="imap" label="IMAP" form={form} onChange={onChange} fixed={provider !== "custom"} />
      <MailEndpointFields prefix="smtp" label="SMTP" form={form} onChange={onChange} fixed={provider !== "custom"} />
      <Field>
        Allowed recipient domains
        <Textarea
          className="min-h-20 font-mono text-xs"
          value={form.allowed_recipient_domains}
          onChange={(event) => onChange("allowed_recipient_domains", event.target.value)}
          placeholder={"example.com\ncustomer.example"}
        />
        <span className="text-xs font-normal text-stone-500">
          Optional exact domains, one per line. Their subdomains are also accepted.
        </span>
      </Field>
      <MailCredentialFields form={form} editing={mode === "edit"} onChange={onChange} />
    </>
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
    <fieldset className="grid gap-3 rounded-lg border border-stone-200 p-3">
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
