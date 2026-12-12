package management

import (
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors/ssh/execution"
)

func TestDockerCheckRejectsPartialInventory(t *testing.T) {
	const good = `{"ID":"one","Labels":"status=__AIPERMISSION_DOCKER_UNAVAILABLE__"}`
	for _, output := range []string{good, "", "  __AIPERMISSION_DOCKER_UNAVAILABLE__\n"} {
		result, err := dockerCheckResult(TargetMaterial{}, "docker ps", execution.Result{Stdout: output})
		available := output == good || output == ""
		if err != nil || result.Available != available || result.OK != available || (len(result.Containers) == 1) != (output == good) {
			t.Fatal(result, err)
		}
	}
	for _, output := range []string{"broken", "{}", good + "\n" + `{"ID":"two","Labels":[]}`, "null", good + "\n__AIPERMISSION_DOCKER_UNAVAILABLE__"} {
		result, err := dockerCheckResult(TargetMaterial{}, "docker ps", execution.Result{Stdout: output})
		if err == nil || result.OK || len(result.Containers) > 0 {
			t.Fatal(result, err)
		}
	}
}
