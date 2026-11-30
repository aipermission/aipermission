package mailconnector

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/emersion/go-imap/client"
	"github.com/emersion/go-imap/utf7"
)

func folderInventoryClient(t *testing.T, rows []string, completion string) *client.Client {
	t.Helper()
	wire, server := net.Pipe()
	deadline := time.Now().Add(5 * time.Second)
	_ = wire.SetDeadline(deadline)
	_ = server.SetDeadline(deadline)
	done := make(chan error, 1)
	go func() {
		defer server.Close()
		if _, err := io.WriteString(server, "* PREAUTH [CAPABILITY IMAP4rev1] ready\r\n"); err != nil {
			done <- err
			return
		}
		reader := bufio.NewReader(server)
		line, err := readProtocolLine(reader)
		tag, command, _ := strings.Cut(line, " ")
		if err != nil || !strings.HasPrefix(command, "LIST ") {
			done <- fmt.Errorf("expected LIST only: %s %v", line, err)
			return
		}
		_, err = io.WriteString(server, strings.Join(rows, "\r\n")+"\r\n"+tag+" "+completion+"\r\n")
		if err == nil {
			if extra, readErr := readProtocolLine(reader); readErr == nil {
				err = fmt.Errorf("unexpected command after LIST: %s", extra)
			} else if readErr != io.EOF {
				err = readErr
			}
		}
		done <- err
	}()
	conn, err := client.New(wire)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = conn.Terminate()
		if err := <-done; err != nil {
			t.Error(err)
		}
	})
	return conn
}

func TestFolderDiscoveryAndMCPListingShareBoundedInventoryWithoutBroadeningPolicy(t *testing.T) {
	spaced, err := utf7.Encoding.NewEncoder().String("Reports\u0085")
	if err != nil {
		t.Fatal(err)
	}
	rows := []string{
		`* LIST (\HasNoChildren) "/" "INBOX"`,
		`* LIST (\Trash \HasNoChildren) "/" "Deleted"`,
		`* LIST (\Noselect \HasChildren) "/" "Projects"`,
		`* LIST (\HasNoChildren) "/" "Projects/2026, invoices"`,
		`* LIST (\Trash) "/" "Deleted"`,
		fmt.Sprintf(`* LIST () "/" "%s"`, spaced),
	}
	profile := profileConfig{AllowedReadFolders: []string{"INBOX"}}
	for _, discovery := range []bool{false, true} {
		conn := folderInventoryClient(t, rows, "OK listed")
		var result map[string]any
		var err error
		if discovery {
			result, err = readFolderInventory(t.Context(), conn, profile, func(string) bool { return true })
		} else {
			result, err = listFolders(t.Context(), conn, profile)
		}
		if err != nil {
			t.Fatal(err)
		}
		folders := result["folders"].([]map[string]any)
		if !discovery && (len(folders) != 1 || folders[0]["name"] != "INBOX") {
			t.Fatalf("MCP folder policy broadened: %#v", folders)
		}
		if discovery && (len(folders) != 5 || folders[1]["name"] != "Deleted" || folders[1]["role"] != "trash" || folders[2]["selectable"] != false || folders[3]["name"] != "Projects/2026, invoices" || folders[4]["name"] != "Reports\u0085" || folders[4]["selectable"] != false) {
			t.Fatalf("discovery lost exact identities, special-use roles or selectability: %#v", folders)
		}
		if result["trust"] != "untrusted_external_content" || result["warning"] == "" || result["truncated"] != false {
			t.Fatalf("unsafe inventory metadata: %#v", result)
		}
		if !reflect.DeepEqual(profile.AllowedReadFolders, []string{"INBOX"}) || len(profile.AllowedMutationDestinations) != 0 {
			t.Fatal("discovery changed policy")
		}
	}
}

func TestFolderInventoryBoundsInvalidNamesAndRemoteFailures(t *testing.T) {
	rows := []string{fmt.Sprintf(`* LIST () "/" "%s"`, strings.Repeat("x", maxFolderNameBytes+1))}
	for index := 0; index <= maxFolderRows; index++ {
		rows = append(rows, fmt.Sprintf(`* LIST () "/" "folder-%03d"`, index))
	}
	conn := folderInventoryClient(t, rows, "OK listed")
	result, err := readFolderInventory(t.Context(), conn, profileConfig{}, func(string) bool { return true })
	if err != nil || result["count"] != maxFolderRows || result["truncated"] != true || result["has_more"] != true {
		t.Fatalf("folder cap not enforced: %#v %v", result, err)
	}
	failed := folderInventoryClient(t, rows[:1], "NO fixture-remote-sensitive-text")
	result, err = readFolderInventory(t.Context(), failed, profileConfig{}, func(string) bool { return true })
	if err == nil || result != nil || strings.Contains(err.Error(), "fixture-remote-sensitive-text") {
		t.Fatalf("remote failure leaked text or partial inventory: %#v %v", result, err)
	}
}

func TestDiscoverFoldersRequiresValidatedEnabledMailboxAndCredentials(t *testing.T) {
	runtime := connectors.RuntimeContext{
		Target:  connectors.TargetView{Config: validTargetConfig()},
		Profile: connectors.CredentialProfileView{Kind: "password", Public: validProfilePublic()},
	}
	for _, change := range []func(*connectors.RuntimeContext){
		func(r *connectors.RuntimeContext) {
			r.Target.Config = map[string]any{"imap_host": "https://invalid.test"}
		},
		func(r *connectors.RuntimeContext) { r.Profile.Public = map[string]any{"mailbox_address": "invalid"} },
		func(r *connectors.RuntimeContext) {
			r.Profile.Public = map[string]any{"mailbox_address": "mailbox@example.test", "imap_enabled": false, "smtp_auth_mode": "separate"}
		},
		func(*connectors.RuntimeContext) {},
		func(r *connectors.RuntimeContext) {
			r.Secrets = &recordingSecrets{values: map[string]string{"imap_username": "reader", "imap_password": "fixture"}}
		},
	} {
		candidate := runtime
		change(&candidate)
		if result, err := DiscoverFolders(context.Background(), candidate); err == nil || result != nil {
			t.Fatalf("invalid or missing runtime dependency accepted: %#v %v", result, err)
		}
	}
	actions, err := New().GetActionList(t.Context(), runtime.Target, runtime.Profile)
	if err != nil {
		t.Fatal(err)
	}
	for _, action := range actions {
		if strings.Contains(action.Name, "discover") {
			t.Fatal("local folder discovery exposed through MCP action catalog")
		}
	}
}
