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
      "Google OAuth or an account-supported app password. Google IMAP authorization grants broad mailbox access; gateway action permissions still apply.",
  },
  outlook: {
    label: "Outlook.com / Hotmail",
    imap: { host: "outlook.office365.com", port: 993, tls: "implicit_tls" },
    smtp: { host: "smtp-mail.outlook.com", port: 587, tls: "starttls" },
    requiresOAuth: true,
    notice: "Personal Outlook.com / Hotmail accounts require Microsoft OAuth. Enable IMAP in Outlook.com settings.",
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
