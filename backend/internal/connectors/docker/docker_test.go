package dockerconnector

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestDockerCommandAcceptsDockerAndAbsoluteWrapperPaths(t *testing.T) {
	tests := []struct {
		name     string
		value    any
		expected string
	}{
		{name: "default", expected: "docker"},
		{name: "wrapper path", value: "/usr/local/bin/docker-wrapper", expected: "/usr/local/bin/docker-wrapper"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			config := map[string]any{}
			if test.value != nil {
				config["docker_command"] = test.value
			}
			command, err := DockerCommand(connectors.TargetView{Config: config})
			if err != nil || command != test.expected {
				t.Fatalf("DockerCommand() = %q, %v; want %q", command, err, test.expected)
			}
		})
	}
}

func TestValidateTargetConfigRejectsUnsafeDockerCommand(t *testing.T) {
	for _, command := range []string{
		"docker --host unix:///run/docker.sock",
		"docker; id",
		"docker|id",
		"$(id)",
		"docker\nwhoami",
		"eval",
		"true",
		"podman-docker",
		"sudo docker",
		"/usr/local/../bin/docker",
	} {
		t.Run(command, func(t *testing.T) {
			err := New().ValidateTargetConfig(map[string]any{"docker_command": command})
			if err == nil || !strings.Contains(err.Error(), ErrInvalidConfig.Error()) {
				t.Fatalf("expected invalid config for %q, got %v", command, err)
			}
		})
	}
}

func TestResolveProfileContainerSeparatesNamesIDPrefixesAndPatterns(t *testing.T) {
	inventory := strings.Join([]string{
		`{"ID":"aaaaaaaaaaaa1111111111111111111111111111111111111111111111111111","Names":"api-other","Image":"api","State":"running","Status":"Up"}`,
		`{"ID":"bbbbbbbbbbbb2222222222222222222222222222222222222222222222222222","Names":"api","Image":"api","State":"running","Status":"Up"}`,
	}, "\n")
	exactProfile := dockerProfile("selected")

	if _, err := ResolveProfileContainer(exactProfile, "api-other", inventory); !errors.Is(err, ErrScopeDenied) {
		t.Fatalf("longer name prefix should be denied: %v", err)
	}
	container, err := ResolveProfileContainer(exactProfile, "api", inventory)
	if err != nil || container.Name != "api" || !strings.HasPrefix(container.ID, "bbbbbbbbbbbb") {
		t.Fatalf("exact name resolution failed: container=%#v err=%v", container, err)
	}

	idProfile := dockerProfile("selected")
	idProfile.Public["allowed_containers"] = "bbbbbbbbbbbb"
	container, err = ResolveProfileContainer(idProfile, "bbbbbbbb", inventory)
	if err != nil || container.Name != "api" {
		t.Fatalf("allowed ID prefix resolution failed: container=%#v err=%v", container, err)
	}
	idProfile.Public["allowed_containers"] = "bbbbbb"
	container, err = ResolveProfileContainer(idProfile, "bbbbbbbb", inventory)
	if err != nil || container.Name != "api" {
		t.Fatalf("legacy short ID prefix resolution failed: container=%#v err=%v", container, err)
	}

	patternProfile := dockerProfile("selected")
	patternProfile.Public["allowed_containers"] = ""
	patternProfile.Public["allowed_patterns"] = "api-*"
	container, err = ResolveProfileContainer(patternProfile, "api-other", inventory)
	if err != nil || container.Name != "api-other" {
		t.Fatalf("explicit name pattern resolution failed: container=%#v err=%v", container, err)
	}
}

func TestProfileScopeRejectsAmbiguousContainerIDPrefixes(t *testing.T) {
	inventory := strings.Join([]string{
		`{"ID":"abcdefabcdef1111111111111111111111111111111111111111111111111111","Names":"api-a","Image":"api","State":"running","Status":"Up"}`,
		`{"ID":"abcdefabcdef2222222222222222222222222222222222222222222222222222","Names":"api-b","Image":"api","State":"running","Status":"Up"}`,
	}, "\n")
	for _, prefix := range []string{"abcdef", "abcdefabcdef"} {
		t.Run(prefix, func(t *testing.T) {
			profile := dockerProfile("selected")
			profile.Public["allowed_containers"] = prefix
			if _, err := ResolveProfileContainer(profile, "api-a", inventory); !errors.Is(err, ErrScopeDenied) {
				t.Fatalf("ambiguous allowed ID prefix %q should be denied: %v", prefix, err)
			}
		})
	}
}

func TestResolveProfileContainerRejectsNameAndIDPrefixCollisions(t *testing.T) {
	inventory := strings.Join([]string{
		`{"ID":"aaaaaaaaaaaa1111111111111111111111111111111111111111111111111111","Names":"abcdefabcdef","Image":"api","State":"running","Status":"Up"}`,
		`{"ID":"abcdefabcdef2222222222222222222222222222222222222222222222222222","Names":"worker","Image":"worker","State":"running","Status":"Up"}`,
	}, "\n")
	profile := dockerProfile("selected")
	profile.Public["allowed_containers"] = "abcdefabcdef"

	if _, err := ResolveProfileContainer(profile, "abcdefabcdef", inventory); !errors.Is(err, ErrScopeDenied) {
		t.Fatalf("colliding hexadecimal name should be denied: %v", err)
	}
	if _, err := ResolveProfileContainer(profile, "worker", inventory); !errors.Is(err, ErrScopeDenied) {
		t.Fatalf("hexadecimal container name must not authorize an unrelated ID prefix: %v", err)
	}
}

func TestConnectionUsesConfiguredDockerExecutable(t *testing.T) {
	target := dockerTarget()
	target.Config["docker_command"] = "/usr/local/bin/docker-wrapper"
	command := "'/usr/local/bin/docker-wrapper' version --format '{{json .}}'"
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			command: {Stdout: validDockerVersionJSON()},
		},
	}
	result, err := New().TestConnection(context.Background(), connectors.RuntimeContext{
		Target:       target,
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	})
	if err != nil || result.Status != connectors.TestOK {
		t.Fatalf("TestConnection() = %#v, %v", result, err)
	}
}

func TestConnectionRejectsNonDockerExecutableOutput(t *testing.T) {
	target := dockerTarget()
	target.Config["docker_command"] = "/bin/true"
	command := "'/bin/true' version --format '{{json .}}'"
	for name, stdout := range map[string]string{
		"empty":      "",
		"empty json": `{}`,
		"malformed":  `{`,
	} {
		t.Run(name, func(t *testing.T) {
			result, err := New().TestConnection(context.Background(), connectors.RuntimeContext{
				Target: target,
				Capabilities: fakeCapabilities{transport: &fakeCommandTransport{results: map[string]connectors.CommandRunResult{
					command: {Stdout: stdout},
				}}},
			})
			if err != nil || result.Status == connectors.TestOK {
				t.Fatalf("expected identity failure, got %#v, %v", result, err)
			}
		})
	}
}

func TestPrepareActionRejectsEmptyContainer(t *testing.T) {
	_, err := New().PrepareAction(context.Background(), connectors.ActionRequest{
		Target:     dockerTarget(),
		Profile:    dockerProfile("selected"),
		ActionName: ActionContainerLogs,
		Input:      map[string]any{"container": " "},
	})
	if err == nil {
		t.Fatal("expected empty container error")
	}
}

func TestPrepareActionRejectsTimeoutBeyondCommandTransportBudget(t *testing.T) {
	for _, test := range []struct {
		name    string
		action  string
		maximum int
	}{
		{name: "exec", action: ActionContainerExec, maximum: maxDockerExecTimeoutSeconds},
		{name: "stop", action: ActionStopContainer, maximum: maxDockerLifecycleTimeoutSeconds},
		{name: "restart", action: ActionRestartContainer, maximum: maxDockerLifecycleTimeoutSeconds},
	} {
		t.Run(test.name, func(t *testing.T) {
			input := map[string]any{"container": "api", "command": "echo ok", "timeout_seconds": test.maximum}
			request := connectors.ActionRequest{Target: dockerTarget(), Profile: dockerProfile("selected"), ActionName: test.action, Input: input}
			prepared, err := New().PrepareAction(context.Background(), request)
			if err != nil || prepared.Payload["timeout_seconds"] != test.maximum {
				t.Fatalf("maximum supported timeout: payload=%#v error=%v", prepared.Payload, err)
			}
			input["timeout_seconds"] = test.maximum + 1
			if _, err := New().PrepareAction(context.Background(), request); err == nil || !strings.Contains(err.Error(), "timeout_seconds") {
				t.Fatalf("unsupported timeout must be rejected, got %v", err)
			}
		})
	}
}

func TestExecuteActionFiltersContainersByProfileScope(t *testing.T) {
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: strings.Join([]string{
				`{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour"}`,
				`{"ID":"222222222222","Names":"db","Image":"postgres:16","State":"running","Status":"Up 1 hour"}`,
			}, "\n")},
		},
	}
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionListContainers, Payload: map[string]any{"all": true}})
	if err != nil {
		t.Fatalf("execute list: %v", err)
	}
	output, _ := result.Output.(map[string]any)
	containers, _ := output["containers"].([]DockerContainer)
	if len(containers) != 1 || containers[0].Name != "api" {
		t.Fatalf("unexpected containers: %#v", containers)
	}
}

func TestExecuteActionRejectsOutOfScopeContainer(t *testing.T) {
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: strings.Join([]string{
				`{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour"}`,
				`{"ID":"222222222222","Names":"db","Image":"postgres:16","State":"running","Status":"Up 1 hour"}`,
			}, "\n")},
		},
	}
	_, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionContainerLogs, Payload: map[string]any{"container": "db", "tail": 20}})
	if err == nil || !strings.Contains(err.Error(), ErrScopeDenied.Error()) {
		t.Fatalf("expected scope denied error, got %v", err)
	}
}

func TestInspectRedactsEnvironment(t *testing.T) {
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: `{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour"}`},
			"docker inspect -- '111111111111'":              {Stdout: `[{"Config":{"Env":["TOKEN=secret","DEBUG=true"]}}]`},
		},
	}
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionInspectContainer, Payload: map[string]any{"container": "api"}})
	if err != nil {
		t.Fatalf("inspect: %v", err)
	}
	if strings.Contains(toJSON(t, result.Output), "secret") {
		t.Fatalf("inspect output contains unredacted secret: %#v", result.Output)
	}
}

func TestLifecycleReturnsRefreshedContainerState(t *testing.T) {
	transport := &fakeCommandTransport{
		sequences: map[string][]connectors.CommandRunResult{
			"docker ps -a --no-trunc --format '{{json .}}'": {
				{Stdout: `{"ID":"111111111111","Names":"api","Image":"app:latest","State":"exited","Status":"Exited (0) 1 minute ago"}`},
				{Stdout: `{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 2 seconds"}`},
			},
		},
		results: map[string]connectors.CommandRunResult{
			"docker start -- '111111111111' 2>&1": {Stdout: "api\n"},
		},
	}
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionStartContainer, Payload: map[string]any{"container": "api"}})
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	output, _ := result.Output.(map[string]any)
	container, _ := output["container"].(DockerContainer)
	if container.State != "running" {
		t.Fatalf("expected refreshed running state, got %#v", container)
	}
}

func TestContainerExecRunsBoundedCommandInsideScopedContainer(t *testing.T) {
	transport := newMutationReplyTransport(func(request connectors.CommandRunRequest) (connectors.CommandRunResult, error) {
		return execReplyWithCompletion(t, request, "hi", 0), nil
	})
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionContainerExec, Payload: map[string]any{"container": "api", "command": "printf hi"}})
	if err != nil {
		t.Fatalf("exec: %v", err)
	}
	if result.Status != connectors.ResultCompleted || result.DisplayText != "hi" {
		t.Fatalf("unexpected exec result: %#v", result)
	}
	output, _ := result.Output.(map[string]any)
	if output["exit_code"] != 0 || output["container"] == nil {
		t.Fatalf("unexpected exec output: %#v", output)
	}
}

func TestContainerExecReturnsFailedStatusForNonZeroExit(t *testing.T) {
	transport := newMutationReplyTransport(func(request connectors.CommandRunRequest) (connectors.CommandRunResult, error) {
		return execReplyWithCompletion(t, request, "missing\n", 1), nil
	})
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionContainerExec, Payload: map[string]any{"container": "api", "command": "cat /missing"}})
	if err != nil {
		t.Fatalf("exec failed result should not be transport error: %v", err)
	}
	if result.Status != connectors.ResultFailed || !strings.Contains(result.Error, "code 1") {
		t.Fatalf("unexpected failed exec result: %#v", result)
	}
}

func TestListImagesFiltersBySelectedScope(t *testing.T) {
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			"docker image ls --no-trunc --format '{{json .}}'": {Stdout: strings.Join([]string{
				`{"ID":"sha256:aaa","Repository":"app","Tag":"latest","Size":"100MB"}`,
				`{"ID":"sha256:bbb","Repository":"postgres","Tag":"16","Size":"400MB"}`,
			}, "\n")},
			"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: strings.Join([]string{
				`{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour"}`,
				`{"ID":"222222222222","Names":"db","Image":"postgres:16","State":"running","Status":"Up 1 hour"}`,
			}, "\n")},
		},
	}
	result, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}, connectors.PreparedAction{ActionName: ActionListImages, Payload: map[string]any{}})
	if err != nil {
		t.Fatalf("list images: %v", err)
	}
	output, _ := result.Output.(map[string]any)
	images, _ := output["images"].([]DockerImage)
	if len(images) != 1 || images[0].Ref() != "app:latest" || images[0].Containers != 1 {
		t.Fatalf("unexpected scoped images: %#v", images)
	}
}

func TestListNetworksAndVolumesUseScopedInspect(t *testing.T) {
	transport := &fakeCommandTransport{
		results: map[string]connectors.CommandRunResult{
			"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: strings.Join([]string{
				`{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour (healthy)","Labels":"com.docker.compose.project=sample-app,com.docker.compose.service=api"}`,
				`{"ID":"222222222222","Names":"db","Image":"postgres:16","State":"running","Status":"Up 1 hour"}`,
			}, "\n")},
			"docker inspect -- '111111111111'": {Stdout: `[{
				"NetworkSettings":{"Networks":{"frontend":{"NetworkID":"net1","Driver":"bridge"}}},
				"Mounts":[{"Type":"volume","Name":"api-data","Driver":"local","Source":"/var/lib/docker/volumes/api-data/_data"},{"Type":"volume","Name":"api-data","Driver":"local","Source":"/var/lib/docker/volumes/api-data/_data"}]
			}]`},
		},
	}
	runtime := connectors.RuntimeContext{
		Target:       dockerTarget(),
		Profile:      dockerProfile("selected"),
		Capabilities: fakeCapabilities{transport: transport},
	}
	networkResult, err := New().ExecuteAction(context.Background(), runtime, connectors.PreparedAction{ActionName: ActionListNetworks, Payload: map[string]any{}})
	if err != nil {
		t.Fatalf("list networks: %v", err)
	}
	networkOutput, _ := networkResult.Output.(map[string]any)
	networks, _ := networkOutput["networks"].([]DockerNetwork)
	if len(networks) != 1 || networks[0].Name != "frontend" || networks[0].Containers != 1 || !strings.Contains(networkResult.DisplayText, "containers=1") {
		t.Fatalf("unexpected scoped networks: %#v", networks)
	}

	volumeResult, err := New().ExecuteAction(context.Background(), runtime, connectors.PreparedAction{ActionName: ActionListVolumes, Payload: map[string]any{}})
	if err != nil {
		t.Fatalf("list volumes: %v", err)
	}
	volumeOutput, _ := volumeResult.Output.(map[string]any)
	volumes, _ := volumeOutput["volumes"].([]DockerVolume)
	if len(volumes) != 1 || volumes[0].Name != "api-data" || volumes[0].Containers != 1 || !strings.Contains(volumeResult.DisplayText, "containers=1") {
		t.Fatalf("unexpected scoped volumes: %#v", volumes)
	}

	containers, err := parseDockerPS(transport.results["docker ps -a --no-trunc --format '{{json .}}'"].Stdout)
	if err != nil {
		t.Fatalf("parse containers: %v", err)
	}
	if containers[0].Health != "healthy" || containers[0].ComposeProject != "sample-app" || containers[0].ComposeService != "api" {
		t.Fatalf("expected enriched compose metadata, got %#v", containers[0])
	}
}

func dockerTarget() connectors.TargetView {
	return connectors.TargetView{
		ID:            1,
		Ref:           "docker:1:10",
		ConnectorKind: Kind,
		Name:          "docker-host",
		Config:        map[string]any{"connection_mode": "over_ssh", "transport_target_ref": "ssh:2:20", "docker_command": "docker"},
	}
}

func dockerProfile(scopeMode string) connectors.CredentialProfileView {
	return connectors.CredentialProfileView{
		ID:            10,
		TargetID:      1,
		ConnectorKind: Kind,
		Kind:          "container_scope",
		Label:         "api-only",
		Public:        map[string]any{"scope_mode": scopeMode, "allowed_containers": "api"},
	}
}

type fakeCapabilities struct {
	transport connectors.CommandTransport
}

func (capabilities fakeCapabilities) RuntimeCapability(name string) connectors.RuntimeCapability {
	if name == connectors.CommandTransportCapabilityName {
		return capabilities.transport
	}
	return nil
}

type fakeCommandTransport struct {
	results      map[string]connectors.CommandRunResult
	sequences    map[string][]connectors.CommandRunResult
	calls        map[string]int
	errorResult  connectors.CommandRunResult
	err          error
	errorCommand string
}

func (transport *fakeCommandTransport) ConnectorRuntimeCapability() string {
	return connectors.CommandTransportCapabilityName
}

func (transport *fakeCommandTransport) RunConnectorCommand(_ context.Context, request connectors.CommandRunRequest) (connectors.CommandRunResult, error) {
	if transport.err != nil && (transport.errorCommand == "" || strings.Contains(request.Command, transport.errorCommand)) {
		return transport.errorResult, transport.err
	}
	command := request.Command
	normalizedCommand := strings.TrimPrefix(command, "command ")
	if sequence := transport.sequences[command]; len(sequence) == 0 {
		sequence = transport.sequences[normalizedCommand]
		if len(sequence) > 0 {
			command = normalizedCommand
		}
	}
	if sequence := transport.sequences[command]; len(sequence) > 0 {
		if transport.calls == nil {
			transport.calls = map[string]int{}
		}
		index := transport.calls[request.Command]
		if index >= len(sequence) {
			index = len(sequence) - 1
		}
		transport.calls[request.Command]++
		return sequence[index], nil
	}
	result, ok := transport.results[request.Command]
	if !ok {
		result, ok = transport.results[normalizedCommand]
	}
	if !ok && strings.HasSuffix(normalizedCommand, " version --format '{{json .}}'") {
		return connectors.CommandRunResult{Stdout: validDockerVersionJSON()}, nil
	}
	if !ok {
		return connectors.CommandRunResult{ExitCode: 127, Stderr: "unexpected command: " + request.Command}, nil
	}
	return result, nil
}

func TestDockerMutationsClassifyPostDispatchTransportFailures(t *testing.T) {
	for _, action := range []string{ActionContainerExec, ActionStartContainer, ActionStopContainer, ActionRestartContainer} {
		t.Run(action, func(t *testing.T) {
			transport := &fakeCommandTransport{
				results: map[string]connectors.CommandRunResult{
					"docker ps -a --no-trunc --format '{{json .}}'": {Stdout: `{"ID":"111111111111","Names":"api","Image":"app:latest","State":"running","Status":"Up 1 hour"}`},
				},
				errorResult: connectors.CommandRunResult{DispatchStarted: true},
				err:         errors.New("transport closed"),
			}
			switch action {
			case ActionContainerExec:
				transport.errorCommand = "docker exec"
			case ActionStartContainer:
				transport.errorCommand = "docker start"
			case ActionStopContainer:
				transport.errorCommand = "docker stop"
			case ActionRestartContainer:
				transport.errorCommand = "docker restart"
			}
			input := map[string]any{"container": "api"}
			if action == ActionContainerExec {
				input["command"] = "printf hi"
			}
			_, err := New().ExecuteAction(context.Background(), connectors.RuntimeContext{
				Target: dockerTarget(), Profile: dockerProfile("selected"), Capabilities: fakeCapabilities{transport: transport},
			}, connectors.PreparedAction{ActionName: action, Payload: input})
			if connectors.ErrorStatus(err) != connectors.ResultOutcomeUnknown || connectors.ErrorCode(err) != "outcome_unknown" {
				t.Fatalf("error = %v code=%q status=%q", err, connectors.ErrorCode(err), connectors.ErrorStatus(err))
			}
		})
	}
}

func validDockerVersionJSON() string {
	return `{"Client":{"Version":"28.0.0"},"Server":{"Version":"28.0.0"}}`
}

func toJSON(t *testing.T, value any) string {
	t.Helper()
	data, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("json marshal: %v", err)
	}
	return string(data)
}

func TestDockerUnmeasuredUsageIsNotZero(t *testing.T) {
	transport := &fakeCommandTransport{results: map[string]connectors.CommandRunResult{
		"docker network ls --no-trunc --format '{{json .}}'": {Stdout: `{"Name":"app","Driver":"bridge","Scope":"local"}`},
		"docker volume ls --format '{{json .}}'":             {Stdout: `{"Name":"data","Driver":"local","Scope":"local"}`},
	}}
	runtime := connectors.RuntimeContext{Target: dockerTarget(), Profile: dockerProfile("all"), Capabilities: fakeCapabilities{transport: transport}}
	for _, action := range []string{ActionListNetworks, ActionListVolumes} {
		result, err := New().ExecuteAction(t.Context(), runtime, connectors.PreparedAction{ActionName: action, Payload: map[string]any{}})
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(result.Output)
		if err != nil || strings.Contains(string(data), `"containers":`) || strings.Contains(result.DisplayText, "containers=") || !strings.Contains(result.DisplayText, "local") {
			t.Fatal(string(data), result.DisplayText, err)
		}
	}
}
