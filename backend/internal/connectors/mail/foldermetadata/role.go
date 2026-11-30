// Package foldermetadata classifies untrusted IMAP folder metadata without
// changing access policy or performing protocol operations.
package foldermetadata

import "strings"

type Aliases struct {
	Sent, Archive, Trash string
}

func Role(name string, attributes []string, aliases Aliases) string {
	for _, attribute := range attributes {
		switch strings.ToLower(attribute) {
		case "\\inbox":
			return "inbox"
		case "\\sent":
			return "sent"
		case "\\archive", "\\all":
			return "archive"
		case "\\trash":
			return "trash"
		case "\\junk":
			return "junk"
		case "\\drafts":
			return "drafts"
		}
	}
	if strings.EqualFold(name, "INBOX") {
		return "inbox"
	}
	for _, alias := range []struct{ name, role string }{{aliases.Sent, "sent"}, {aliases.Archive, "archive"}, {aliases.Trash, "trash"}} {
		if alias.name != "" && name == alias.name {
			return alias.role
		}
	}
	return ""
}
