export const mailProviderPresets = {
  custom: {
    label: "Custom",
    imap: { host: "", port: 993, tls: "implicit_tls" },
    smtp: { host: "", port: 465, tls: "implicit_tls" },
    requiresOAuth: false,
    notice: "",
  },
  gmail: {
    label: "Gmail",
    imap: { host: "imap.gmail.com", port: 993, tls: "implicit_tls" },
    smtp: { host: "smtp.gmail.com", port: 465, tls: "implicit_tls" },
    requiresOAuth: false,
    notice:
      "Use your full email address and a Google app password. An app password requires 2-Step Verification and may be unavailable for some accounts.",
  },
  outlook: {
    label: "Outlook.com / Hotmail",
    imap: { host: "outlook.office365.com", port: 993, tls: "implicit_tls" },
    smtp: { host: "smtp-mail.outlook.com", port: 587, tls: "starttls" },
    requiresOAuth: true,
    notice: "Outlook.com requires OAuth2. This Mail connector does not support Microsoft OAuth yet.",
  },
  yandex: {
    label: "Yandex Mail",
    imap: { host: "imap.yandex.com", port: 993, tls: "implicit_tls" },
    smtp: { host: "smtp.yandex.com", port: 465, tls: "implicit_tls" },
    requiresOAuth: false,
    notice: "Enable IMAP and app passwords in Yandex Mail. Use your full email address and a Yandex app password.",
  },
} as const;

export type MailProvider = keyof typeof mailProviderPresets;

export function mailProvider(value?: string): MailProvider {
  return value && Object.hasOwn(mailProviderPresets, value) ? (value as MailProvider) : "custom";
}
