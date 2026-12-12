package management

import (
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors/ssh/execution"
)

func TestConnectionTestReportsCommandFailureSeparately(t *testing.T) {
	ok := testCommandResult("probe", execution.Result{Stdout: "ready\n"})
	if !ok.OK || ok.Status != "ok" || ok.Message != "ready" {
		t.Fatal(ok)
	}
	failed := testCommandResult("probe", execution.Result{ExitCode: 127, Stderr: "not found"})
	if failed.OK || failed.Status != "command_failed" || failed.Details["exit_code"] != 127 || failed.Message == "" {
		t.Fatal(failed)
	}
}
