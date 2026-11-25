import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { MailConnectorFormTemplate } from "../../connectors/templates/mail/form";
import { emptyForm, save, submitDisabled } from "../../connectors/templates/mail/model";
import type { MailModelForm } from "../../connectors/templates/mail/form-types";
import { apiPost } from "../../lib/api";

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(async () => ({ id: 3, profiles: [] })) }));
const post = vi.mocked(apiPost);
const idle = { state: "idle" };

beforeEach(() => post.mockClear());

function PresetForm({ initial, mode = "create" }: { initial: MailModelForm; mode?: "create" | "edit" }) {
  const [form, setForm] = useState(initial);
  return (
    <>
      <MailConnectorFormTemplate form={form} mode={mode} onChange={(field, value) => setForm((prev) => ({ ...prev, [field]: value }))} />
      <button disabled={submitDisabled({ state: idle, form })}>Create connector</button>
    </>
  );
}

function selectProvider(value: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Mail provider" }), { target: { value } });
}

function expectEndpoint(protocol: "IMAP" | "SMTP", host: string, port: number, tls: string) {
  const summary = screen.queryByText("Advanced connection settings");
  if (summary && !summary.closest("details")?.open) fireEvent.click(summary);
  const fields = within(screen.getByRole("group", { name: `${protocol} endpoint` }));
  expect(fields.getByRole("textbox", { name: `${protocol} host` })).toHaveValue(host);
  expect(fields.getByRole("spinbutton", { name: "Port" })).toHaveValue(port);
  expect(fields.getByRole("combobox", { name: "TLS mode" })).toHaveValue(tls);
}

it.each(["gmail", "outlook"])("normalizes incompatible protocol settings for %s OAuth", (provider) => {
  render(<PresetForm initial={{ ...emptyForm(), imap_enabled: false, smtp_auth_mode: "separate" }} />);
  selectProvider(provider);
  expect(screen.getByRole("checkbox", { name: "Enable IMAP mailbox access" })).toBeChecked();
  expect(screen.getByRole("combobox", { name: "SMTP authentication" })).toHaveValue("disabled");
});

it("keeps the current provider's unsaved endpoint when selecting it again", () => {
  render(<PresetForm initial={{ ...emptyForm(), imap_host: "unsaved.example.test" }} />);
  selectProvider("custom");
  expect(screen.getByRole("textbox", { name: "IMAP host" })).toHaveValue("unsaved.example.test");
});

it("edits Google application fields through the shared mailbox form", () => {
  render(<PresetForm initial={emptyForm()} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Authentication" }), { target: { value: "google" } });
  fireEvent.change(screen.getByLabelText("OAuth application client ID"), { target: { value: "fixture-client" } });
  fireEvent.change(screen.getByLabelText("Google desktop application client secret"), { target: { value: "fixture-application-value" } });
  expect(screen.getByLabelText("OAuth application client ID")).toHaveValue("fixture-client");
  expect(screen.getByLabelText("Google desktop application client secret")).toHaveValue("fixture-application-value");
  expect(screen.getByRole("button", { name: "Connect with Google" })).toBeDisabled();
});

it("keeps saved Google application secrets masked while editing", () => {
  render(<PresetForm initial={{ ...emptyForm(), auth_provider: "google", oauth_client_id: "fixture-client" }} mode="edit" />);
  expect(screen.getByLabelText("Google desktop application client secret")).toHaveAttribute(
    "placeholder",
    "Leave blank to keep the saved application value",
  );
  expect(screen.getByLabelText("Google desktop application client secret")).toHaveValue("");
});

it("retains legacy password authentication defaults without OAuth metadata", () => {
  render(<PresetForm initial={{ ...emptyForm(), auth_provider: undefined, smtp_auth_mode: "" }} />);
  expect(screen.getByRole("combobox", { name: "Authentication" })).toHaveValue("password");
  expect(screen.getByRole("combobox", { name: "SMTP authentication" })).toHaveValue("disabled");
});

it.each([
  { provider: "gmail", imap: "imap.gmail.com", smtp: "smtp.gmail.com" },
  { provider: "yandex", imap: "imap.yandex.com", smtp: "smtp.yandex.com" },
])("fills $provider endpoints without enabling sending or keeping previous passwords", ({ provider, imap, smtp }) => {
  render(<PresetForm initial={{ ...emptyForm(), imap_username: "previous-user", imap_password: "previous-pass" }} />);
  selectProvider(provider);
  expectEndpoint("IMAP", imap, 993, "implicit_tls");
  expectEndpoint("SMTP", smtp, 465, "implicit_tls");
  if (provider === "gmail") fireEvent.change(screen.getByRole("combobox", { name: "Authentication" }), { target: { value: "password" } });
  expect(screen.getByLabelText("IMAP username")).toHaveValue("");
  expect(screen.getByLabelText("IMAP password or app password")).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "SMTP authentication" })).toHaveValue("disabled");
  selectProvider("custom");
  const host = screen.getByRole("textbox", { name: "IMAP host" });
  expect(host).not.toHaveAttribute("readonly");
  fireEvent.change(host, { target: { value: "imap.custom.test" } });
  expect(host).toHaveValue("imap.custom.test");
});

it("shows Hotmail OAuth settings without accepting mailbox passwords", async () => {
  render(<PresetForm initial={emptyForm()} />);
  selectProvider("outlook");
  expectEndpoint("IMAP", "outlook.office365.com", 993, "implicit_tls");
  expectEndpoint("SMTP", "smtp-mail.outlook.com", 587, "starttls");
  expect(screen.getByRole("combobox", { name: "Authentication" })).toHaveValue("microsoft");
  expect(screen.getByLabelText("OAuth application client ID")).toBeRequired();
  expect(screen.queryByLabelText("IMAP password or app password")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Connect with Microsoft" })).toBeDisabled();
  await expect(save({ mode: "create", form: { ...emptyForm(), provider_preset: "outlook" } })).rejects.toThrow(/requires Microsoft OAuth/);
  expect(post).not.toHaveBeenCalled();
});

it("keeps existing connector edits manual and never persists the preset selector", async () => {
  render(<PresetForm initial={{ ...emptyForm(), imap_host: "existing.example.test" }} mode="edit" />);
  expect(screen.queryByRole("combobox", { name: "Mail provider" })).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "IMAP host" })).toHaveValue("existing.example.test");
  await save({
    mode: "create",
    form: { ...emptyForm(), provider_preset: "gmail", imap_host: "imap.gmail.com", smtp_host: "smtp.gmail.com", project_id: 1 },
  });
  expect(post).toHaveBeenCalledOnce();
  const payload = post.mock.calls[0]?.[1];
  expect(payload).toHaveProperty("target.config.imap_host", "imap.gmail.com");
  expect(payload).not.toHaveProperty("target.config.provider_preset");
});
