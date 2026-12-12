package terminaltext

import (
	"strings"
	"testing"
)

func TestPlainConsoleOutputRemovesMarkersAndANSI(t *testing.T) {
	input := "\x1b[32mroot@host:~#\x1b[0m\n>\n>\nroot@host:~# PS2=\n__aipermission_saved_ps2=${PS2-}\nPS2=\nhello\r\n\r\nworld\n__AIPERMISSION_EXIT_1_2__:0\nstty -echo\nstty sane 2>/dev/null || stty echo icanon opost 2>/dev/null || true\n"
	output := PlainOutput(input)

	if strings.Contains(output, "\x1b") {
		t.Fatalf("expected ANSI sequences to be removed: %q", output)
	}
	if strings.Contains(output, "__AIPERMISSION_EXIT") || strings.Contains(output, "stty -echo") || strings.Contains(output, "stty sane") {
		t.Fatalf("expected internal markers to be removed: %q", output)
	}
	if strings.Contains(output, "\n>") || strings.Contains(output, "__aipermission_saved_ps2") || strings.Contains(output, "PS2=") {
		t.Fatalf("expected shell prompt noise to be removed: %q", output)
	}
	if strings.Contains(output, "\n\n") {
		t.Fatalf("expected blank lines to be compacted away: %q", output)
	}
	if !strings.Contains(output, "hello") {
		t.Fatalf("expected command output to remain: %q", output)
	}
	if !strings.Contains(output, "world") {
		t.Fatalf("expected later command output to remain: %q", output)
	}
}

func TestConsoleOutputRemovesBusyBoxInlineContinuationPrompts(t *testing.T) {
	input := "8c1e63c30070:~$ > > > > > > > useful output\r\n"

	for name, clean := range map[string]func(string) string{
		"plain":          PlainOutput,
		"display":        func(value string) string { return CleanDisplayOutput(value, false) },
		"command result": CleanCommandResultOutput,
	} {
		t.Run(name, func(t *testing.T) {
			if got := strings.TrimSpace(clean(input)); got != "useful output" {
				t.Fatalf("cleaned output = %q, want useful output", got)
			}
		})
	}

	if got := CleanDisplayOutput(input, true); !strings.Contains(got, "8c1e63c30070:~$") {
		t.Fatalf("manual display output should preserve the remote prompt: %q", got)
	}
}

func TestLegacyTailAtSplitRuneBoundary(t *testing.T) {
	for _, runeText := range []string{"ç", "\u20ac", "\U00010348"} {
		full := runeText + "end"
		for split := 1; split < len(runeText); split++ {
			tail := full[split:]
			if got := TailStringByBytes(tail, len(tail)); got != "end" {
				t.Errorf("split %d of %q: %q", split, full, got)
			}
			if got := TailStringByBytes(full, len(full)-split); got != "end" {
				t.Errorf("boundary %d of %q: %q", split, full, got)
			}
		}
		if got := TailStringByBytes(full, len(full)); got != full {
			t.Errorf("complete %q: %q", full, got)
		}
	}
}

func TestTailStringByBytesKeepsUTF8Boundary(t *testing.T) {
	value := "abcé🙂def"
	got := TailStringByBytes(value, 7)
	if got != "🙂def" {
		t.Fatalf("expected UTF-8 safe tail, got %q", got)
	}
}
