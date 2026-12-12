package sshconfig

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBoundedSSHLinesAndLiteralEquals(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	if err := os.Mkdir(filepath.Join(home, ".ssh"), 0700); err != nil {
		t.Fatal(err)
	}
	config := filepath.Join(home, ".ssh", "config")
	prefix := "Host=demo\n#"
	suffix := "\r\nHostName = actual.test\nPort=2222\nIdentityFile ~/.ssh/a=b\nProxyCommand example arg=x\nHost other"
	for _, size := range []int{65535, 65536, 70 << 10, MaxConfigBytes} {
		content := prefix + strings.Repeat("x", size-len(prefix)-len(suffix)) + suffix
		if err := os.WriteFile(config, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
		entries, err := DiscoverDefault()
		if err != nil {
			t.Fatal(err)
		}
		for _, list := range [][]HostEntry{entries, Parse(content)} {
			if len(list) != 2 || list[0].Host != "actual.test" || list[0].Port != 2222 || list[0].IdentityFile != "~/.ssh/a=b" || len(list[0].Warnings) == 0 || list[1].Alias != "other" {
				t.Fatalf("size=%d: %#v", size, list)
			}
		}
	}
	if err := os.WriteFile(config, make([]byte, MaxConfigBytes+1), 0600); err != nil {
		t.Fatal(err)
	}
	if entries, err := DiscoverDefault(); err == nil || entries != nil {
		t.Fatal("accepted oversized config")
	}
}
