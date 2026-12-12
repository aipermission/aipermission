package kubernetesconnector

import (
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"testing"
)

func TestPodReadyIncludesOnlyRestartableInitContainers(t *testing.T) {
	spec := map[string]any{
		"containers":     []any{map[string]any{"name": "app"}},
		"initContainers": []any{map[string]any{"name": "setup"}, map[string]any{"name": "sidecar", "restartPolicy": "Always"}},
	}
	status := map[string]any{"containerStatuses": []any{map[string]any{"name": "app", "ready": true}}}
	if ready, _ := podReadyRestarts(spec, status); ready != "1/2" {
		t.Fatalf("missing sidecar status: %s", ready)
	}
	sidecar := map[string]any{"name": "sidecar", "ready": false, "restartCount": float64(3)}
	status["initContainerStatuses"] = []any{map[string]any{"name": "setup", "ready": true, "restartCount": float64(1)}, sidecar}
	for running, want := range map[bool]string{false: "1/2", true: "2/2"} {
		sidecar["ready"] = running
		if ready, restarts := podReadyRestarts(spec, status); ready != want || restarts != 3 {
			t.Fatalf("sidecar ready=%v: %s / %d", running, ready, restarts)
		}
	}
}

func TestInventoryUsesExpectedContainersAndHostSpecificPaths(t *testing.T) {
	transport := &fakeCommandTransport{results: map[string]connectors.CommandRunResult{
		"command kubectl get pods -n 'production' -o json": {Stdout: `{"items":[
 {"spec":{"containers":[{"name":"api"}]},"status":{"phase":"Pending"}},
 {"spec":{"containers":[{"name":"api"},{"name":"worker"}]},"status":{"containerStatuses":[{"name":"api","ready":true,"restartCount":1},{"name":"other","ready":true},{"name":"api","ready":true}]}}
 ]}`},
		"command kubectl get ingress -n 'production' -o json": {Stdout: `{"items":[{"spec":{"rules":[
 {"host":"example.test","http":{"paths":[{"path":"/one"},{"path":"/two"}]}},
 {"http":{"paths":[{"path":"/all"}]}}
 ]}}]}`},
	}}
	rt := connectors.RuntimeContext{Target: kubeTarget(), Profile: kubeProfile("selected"), Capabilities: fakeCapabilities{transport: transport}}
	list := func(name string) map[string]any {
		result, err := New().ExecuteAction(t.Context(), rt, connectors.PreparedAction{ActionName: name})
		if err != nil {
			t.Fatal(err)
		}
		return result.Output.(map[string]any)
	}
	pods := list(ActionListPods)["pods"].([]PodSummary)
	if len(pods) != 2 || pods[0].Ready != "0/1" || pods[1].Ready != "1/2" || pods[1].Restarts != 1 {
		t.Fatalf("pods: %+v", pods)
	}
	ingress := list(ActionListIngress)["ingress"].([]IngressSummary)
	if len(ingress) != 1 || ingress[0].Paths != "example.test/one, example.test/two, /all" {
		t.Fatalf("ingress: %+v", ingress)
	}
}
