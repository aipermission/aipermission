import type { ComponentProps } from "react";
import type { CredentialProfileForm } from "../_shared/connector-form-types";
import type { ConnectionModeFields } from "../_shared/network-transport-fields";
import type { LifecycleTarget } from "../../profile-lifecycle/types";
import type { MailProvider } from "./provider-presets";

export type MailProfileForm = Omit<CredentialProfileForm, "target_id"> & {
  auth_provider?: string;
  oauth_client_id?: string;
  oauth_client_secret?: string;
  oauth_target_id?: number;
  oauth_profile_id?: number;
  oauth_saved_signature?: string;
  folder_saved_target_signature?: string;
  mailbox_address: string;
  display_name: string;
  reply_to: string;
  imap_enabled: boolean;
  imap_username: string;
  imap_password: string;
  smtp_auth_mode: string;
  smtp_username: string;
  smtp_password: string;
  allowed_read_folders: string;
  allowed_mutation_source_folders: string;
  allowed_mutation_destination_folders: string;
  sent_folder: string;
  archive_folder: string;
  trash_folder: string;
};
export type MailCredentialForm = MailProfileForm & Pick<CredentialProfileForm, "target_id">;
type MailEndpointFields = { [_Field in `${"imap" | "smtp"}_${"host" | "tls_mode"}`]: string } & {
  imap_port: string | number;
  smtp_port: string | number;
};
export type MailConnectionForm = MailProfileForm &
  ComponentProps<typeof ConnectionModeFields>["form"] &
  MailEndpointFields & {
    name: string;
    project_id?: string | number;
    allowed_recipient_domains: string;
    provider_preset?: MailProvider;
  };

export type MailModelForm = MailConnectionForm & { connector_kind: string; profile_id?: string };
type MailFolderPolicy = "allowed_read_folders" | "allowed_mutation_source_folders" | "allowed_mutation_destination_folders";
type MailSecretField = "imap_username" | "imap_password" | "smtp_username" | "smtp_password" | "oauth_client_secret";
export type MailLoginSecrets = Partial<{ [_Field in MailSecretField]: string | null }>;
export interface MailProfile {
  id: number;
  label: string;
  kind: string;
  risk_label?: string;
  public?: Partial<Omit<MailProfileForm, MailFolderPolicy | MailSecretField | "profile_label" | "risk_label">> & {
    [_Field in MailFolderPolicy]?: string | string[];
  };
}
export interface MailTarget extends LifecycleTarget<MailProfile> {
  target_name?: string;
  profile_label?: string;
  config?: Partial<MailEndpointFields> & {
    connection_mode?: string;
    transport_target_ref?: string;
    allowed_recipient_domains?: string | string[];
  };
}
