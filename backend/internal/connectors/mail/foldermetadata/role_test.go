package foldermetadata

import "testing"

func TestRoleUsesSpecialUseMetadataBeforeExactConfiguredAliases(t *testing.T) {
	aliases := Aliases{Sent: "Sent Items", Archive: "Archive", Trash: "Deleted"}
	for _, test := range []struct {
		name, attribute, want string
	}{
		{"inbox", "", "inbox"}, {"folder", "\\Inbox", "inbox"},
		{"Sent Items", "", "sent"}, {"Archive", "", "archive"}, {"Deleted", "", "trash"},
		{"folder", "\\Sent", "sent"}, {"folder", "\\Archive", "archive"}, {"folder", "\\All", "archive"},
		{"folder", "\\Trash", "trash"}, {"folder", "\\Junk", "junk"}, {"folder", "\\Drafts", "drafts"},
		{"Deleted", "\\Junk", "junk"}, {"deleted", "", ""}, {"unknown", "\\Unrecognized", ""}, {"", "", ""},
	} {
		if role := Role(test.name, []string{test.attribute}, aliases); role != test.want {
			t.Errorf("Role(%q, %q) = %q; want %q", test.name, test.attribute, role, test.want)
		}
	}
}
