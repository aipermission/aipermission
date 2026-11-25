import { Field, Input, Select, Textarea } from "../../../components/ui/form";
import { Notice } from "../../../components/ui/notice";
import { MailConnectionSettings } from "./connection-settings";
import { MailCredentialFields } from "./profile-fields";
import { mailProvider, mailProviderPresets } from "./provider-presets";
import { setMailAuthentication } from "./oauth/contracts";
import type { ConnectorFormProps } from "../_shared/connector-form-types";
import type { MailConnectionForm } from "./form-types";

export function MailConnectorFormTemplate({ form, mode = "create", targets = [], onChange }: ConnectorFormProps<MailConnectionForm>) {
  const provider = mailProvider(form.provider_preset);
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
      <MailConnectionSettings provider={provider} form={form} targets={targets} onChange={onChange} />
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
