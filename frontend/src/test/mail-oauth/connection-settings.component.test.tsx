import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { MailConnectorFormTemplate } from "../../connectors/templates/mail/form";
import { emptyForm, formFromTarget } from "../../connectors/templates/mail/model";
import { mailProviderFromEndpoints, mailProviderPresets } from "../../connectors/templates/mail/provider-presets";
import type { MailModelForm } from "../../connectors/templates/mail/form-types";

function Form({ initial = emptyForm(), mode = "create" }: { initial?: MailModelForm; mode?: "create" | "edit" }) {
  const [form, setForm] = useState(initial);
  return (
    <MailConnectorFormTemplate form={form} mode={mode} onChange={(key, value) => setForm((current) => ({ ...current, [key]: value }))} />
  );
}

function select(value: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Mail provider" }), { target: { value } });
}

function endpointConfig(provider: "gmail" | "outlook" | "yandex") {
  const preset = mailProviderPresets[provider];
  return {
    imap_host: preset.imap.host,
    imap_port: preset.imap.port,
    imap_tls_mode: preset.imap.tls,
    smtp_host: preset.smtp.host,
    smtp_port: preset.smtp.port,
    smtp_tls_mode: preset.smtp.tls,
  };
}

it.each(["gmail", "outlook", "yandex"] as const)("collapses %s connection settings until expanded", (provider) => {
  render(<Form />);
  expect(screen.getByRole("textbox", { name: "IMAP host" })).toBeVisible();
  select(provider);
  const summary = screen.getByText("Advanced connection settings");
  expect(summary.closest("details")).not.toHaveAttribute("open");
  expect(screen.getByRole("textbox", { name: "IMAP host" })).not.toBeVisible();
  fireEvent.click(summary);
  expect(summary.closest("details")).toHaveAttribute("open");
  const host = screen.getByRole("textbox", { name: "IMAP host" });
  expect(host).toHaveValue(mailProviderPresets[provider].imap.host);
  if (provider !== "yandex") expect(host).toHaveAttribute("readonly");
  else {
    expect(host).not.toHaveAttribute("readonly");
    fireEvent.change(host, { target: { value: "imap.override.test" } });
    expect(host).toHaveValue("imap.override.test");
  }
  fireEvent.click(summary);
  expect(summary.closest("details")).not.toHaveAttribute("open");
});

it("keeps Custom required fields open and resets expansion on provider change", () => {
  render(<Form />);
  select("yandex");
  fireEvent.click(screen.getByText("Advanced connection settings"));
  select("gmail");
  expect(screen.getByText("Advanced connection settings").closest("details")).not.toHaveAttribute("open");
  select("custom");
  expect(screen.queryByText("Advanced connection settings")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "IMAP host" })).toBeRequired();
  expect(screen.getByRole("textbox", { name: "SMTP host" })).toBeRequired();
});

it("reveals invalid fields hidden by the advanced panel", () => {
  render(<Form />);
  select("yandex");
  const summary = screen.getByText("Advanced connection settings");
  fireEvent.click(summary);
  const host = screen.getByRole("textbox", { name: "IMAP host" });
  fireEvent.change(host, { target: { value: "" } });
  fireEvent.click(summary);
  fireEvent.invalid(host);
  expect(summary.closest("details")).toHaveAttribute("open");
});

it("keeps password-based provider overrides editable", () => {
  render(<Form />);
  select("gmail");
  fireEvent.change(screen.getByRole("combobox", { name: "Authentication" }), { target: { value: "password" } });
  fireEvent.click(screen.getByText("Advanced connection settings"));
  const group = within(screen.getByRole("group", { name: "IMAP endpoint" }));
  fireEvent.change(group.getByRole("textbox", { name: "IMAP host" }), { target: { value: "mail.override.test" } });
  fireEvent.change(group.getByRole("spinbutton", { name: "Port" }), { target: { value: "1993" } });
  fireEvent.change(group.getByRole("combobox", { name: "TLS mode" }), { target: { value: "starttls" } });
  expect(group.getByRole("textbox", { name: "IMAP host" })).toHaveValue("mail.override.test");
  expect(group.getByRole("spinbutton", { name: "Port" })).toHaveValue(1993);
  expect(group.getByRole("combobox", { name: "TLS mode" })).toHaveValue("starttls");
});

it.each(["gmail", "outlook", "yandex"] as const)("recognizes saved %s settings without changing endpoint data", (provider) => {
  const config = endpointConfig(provider);
  expect(mailProviderFromEndpoints(config)).toBe(provider);
  const initial = formFromTarget({ target: { id: 4, name: "My mailbox", connector_kind: "mail", config } });
  expect(initial.provider_preset).toBe(provider);
  render(<Form initial={initial} mode="edit" />);
  expect(screen.getByText("Advanced connection settings").closest("details")).not.toHaveAttribute("open");
  expect(config).toEqual(endpointConfig(provider));
});

it("does not classify overrides or incomplete custom settings as a provider preset", () => {
  expect(mailProviderFromEndpoints()).toBe("custom");
  expect(mailProviderFromEndpoints({ ...endpointConfig("gmail"), imap_host: "mail.override.test" })).toBe("custom");
  expect(mailProviderFromEndpoints({ imap_host: "imap.gmail.com", smtp_host: "smtp.gmail.com" })).toBe("gmail");
  expect(mailProviderFromEndpoints({ ...endpointConfig("outlook"), smtp_tls_mode: "implicit_tls" })).toBe("custom");
});

it("does not retain expanded connection settings across saved targets", () => {
  const config = endpointConfig("gmail");
  const form = (id: number) => formFromTarget({ target: { id, name: "My mailbox", connector_kind: "mail", config } });
  const onChange = vi.fn();
  const { rerender } = render(<MailConnectorFormTemplate form={form(4)} mode="edit" onChange={onChange} />);
  fireEvent.click(screen.getByText("Advanced connection settings"));
  expect(screen.getByText("Advanced connection settings").closest("details")).toHaveAttribute("open");
  rerender(<MailConnectorFormTemplate form={form(5)} mode="edit" onChange={onChange} />);
  expect(screen.getByText("Advanced connection settings").closest("details")).not.toHaveAttribute("open");
});

it("does not lock mismatched endpoints when changing OAuth provider", () => {
  render(<Form />);
  select("yandex");
  fireEvent.change(screen.getByRole("combobox", { name: "Authentication" }), { target: { value: "google" } });
  fireEvent.click(screen.getByText("Advanced connection settings"));
  const imap = screen.getByRole("textbox", { name: "IMAP host" });
  const smtp = screen.getByRole("textbox", { name: "SMTP host" });
  expect(imap).toHaveValue("imap.yandex.com");
  expect(imap).not.toHaveAttribute("readonly");
  expect(smtp).not.toHaveAttribute("readonly");
  fireEvent.change(imap, { target: { value: "imap.gmail.com" } });
  fireEvent.change(smtp, { target: { value: "smtp.gmail.com" } });
  expect(imap).toHaveAttribute("readonly");
  expect(smtp).toHaveAttribute("readonly");
});
