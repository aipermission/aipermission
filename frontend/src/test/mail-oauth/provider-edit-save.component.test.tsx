import { beforeEach, expect, it, vi } from "vitest";
import { apiPost, apiPut } from "../../lib/api";
import { formFromTarget, save } from "../../connectors/templates/mail/model";

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), apiPut: vi.fn(async () => ({ id: 4, profiles: [{ id: 5 }] })) }));
beforeEach(() => vi.clearAllMocks());

it("does not apply create-only Outlook preset restrictions to an edited custom password endpoint", async () => {
  const profile = {
    id: 5,
    label: "mailbox",
    kind: "oauth2",
    public: { auth_provider: "microsoft", oauth_client_id: "fixture-client", mailbox_address: "mailbox@example.test" },
  };
  const target = {
    id: 4,
    name: "My mailbox",
    connector_kind: "mail",
    config: {
      imap_host: "outlook.office365.com",
      imap_port: 993,
      imap_tls_mode: "implicit_tls",
      smtp_host: "smtp-mail.outlook.com",
      smtp_port: 587,
      smtp_tls_mode: "starttls",
    },
    profiles: [profile],
  };
  const initial = formFromTarget({ target, profile });
  expect(initial.provider_preset).toBe("outlook");
  const form = {
    ...initial,
    auth_provider: "password",
    imap_host: "imap.custom.test",
    smtp_host: "smtp.custom.test",
    imap_username: "mailbox@example.test",
    imap_password: "fixture-password",
  };
  await save({ mode: "edit", target, form });
  expect(apiPut).toHaveBeenCalledWith(
    "/api/connector-targets/4/with-profile/5",
    expect.objectContaining({
      target: expect.objectContaining({ config: expect.objectContaining({ imap_host: "imap.custom.test" }) }),
      profile: expect.objectContaining({ kind: "password" }),
    }),
  );
  expect(apiPost).not.toHaveBeenCalled();
});
