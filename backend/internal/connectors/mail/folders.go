package mailconnector

import (
	"context"
	"sort"
	"strings"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailcontent "github.com/aipermission/aipermission/backend/internal/connectors/mail/content"
	"github.com/aipermission/aipermission/backend/internal/connectors/mail/foldermetadata"
	"github.com/emersion/go-imap"
	"github.com/emersion/go-imap/client"
)

// DiscoverFolders is a local credential-setup operation, never an MCP action.
// It returns folder metadata without reading messages or changing folder policy.
func DiscoverFolders(ctx context.Context, runtime connectors.RuntimeContext) (map[string]any, error) {
	ctx, cancel := context.WithTimeout(ctx, readActionTimeout)
	defer cancel()
	imapClient, profile, err := openReadIMAP(ctx, runtime)
	if err != nil {
		return nil, err
	}
	defer closeIMAP(imapClient)
	return readFolderInventory(ctx, imapClient, profile, func(string) bool { return true })
}

func openReadIMAP(ctx context.Context, runtime connectors.RuntimeContext) (*client.Client, profileConfig, error) {
	target, err := targetConfigFrom(runtime.Target)
	if err != nil {
		return nil, profileConfig{}, err
	}
	profile, err := profileConfigFrom(runtime.Profile)
	if err != nil {
		return nil, profileConfig{}, err
	}
	if err := requireIMAP(profile); err != nil {
		return nil, profileConfig{}, err
	}
	secrets, err := loadIMAPSecrets(ctx, runtime)
	if err != nil {
		return nil, profileConfig{}, err
	}
	imapClient, err := openIMAP(ctx, runtime, target, profile, secrets)
	return imapClient, profile, err
}

func listFolders(ctx context.Context, imapClient *client.Client, profile profileConfig) (map[string]any, error) {
	return readFolderInventory(ctx, imapClient, profile, func(name string) bool { return folderAllowed(name, profile.AllowedReadFolders) })
}

func readFolderInventory(ctx context.Context, imapClient *client.Client, profile profileConfig, include func(string) bool) (map[string]any, error) {
	setIMAPTimeout(ctx, imapClient)
	mailboxes := make(chan *imap.MailboxInfo)
	errCh := make(chan error, 1)
	go func() { errCh <- imapClient.List("", "*", mailboxes) }()
	folders := make([]map[string]any, 0)
	seen := make(map[string]bool)
	truncated := false
	for mailbox := range mailboxes {
		if mailbox == nil || !include(mailbox.Name) || seen[mailbox.Name] {
			continue
		}
		if len(folders) >= maxFolderRows || validateFolderName(mailbox.Name) != nil {
			truncated = true
			continue
		}
		seen[mailbox.Name] = true
		folders = append(folders, map[string]any{
			"name": mailbox.Name, "display_name": mailbox.Name,
			"delimiter":  mailcontent.BoundedText(mailbox.Delimiter, maxFolderDelimiterBytes),
			"attributes": boundedServerStrings(mailbox.Attributes),
			"selectable": !containsFold(mailbox.Attributes, "\\Noselect") && strings.TrimSpace(mailbox.Name) == mailbox.Name,
			"role":       foldermetadata.Role(mailbox.Name, mailbox.Attributes, foldermetadata.Aliases{Sent: profile.SentFolder, Archive: profile.ArchiveFolder, Trash: profile.TrashFolder}),
		})
	}
	if err := <-errCh; err != nil {
		return nil, classifyProtocolError("IMAP LIST", err)
	}
	sort.SliceStable(folders, func(i, j int) bool {
		left, right := folders[i]["name"].(string), folders[j]["name"].(string)
		a, b := folderPolicyIndex(left, profile.AllowedReadFolders), folderPolicyIndex(right, profile.AllowedReadFolders)
		if a == b {
			return left < right
		}
		return a < b
	})
	result := map[string]any{"folders": folders, "count": len(folders), "bounded": true, "truncated": truncated, "has_more": truncated}
	addUntrustedContentMetadata(result)
	return result, validateResultSize(result)
}

func folderPolicyIndex(folder string, allowed []string) int {
	for index, candidate := range allowed {
		if folderEqual(candidate, folder) {
			return index
		}
	}
	return len(allowed)
}
