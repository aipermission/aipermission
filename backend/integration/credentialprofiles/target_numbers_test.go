package credentialprofiles_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	management "github.com/aipermission/aipermission/backend/internal/connectormanagement"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	postgres "github.com/aipermission/aipermission/backend/internal/connectors/postgres"
	rabbit "github.com/aipermission/aipermission/backend/internal/connectors/rabbitmq"
	redis "github.com/aipermission/aipermission/backend/internal/connectors/redis"
	s3 "github.com/aipermission/aipermission/backend/internal/connectors/s3"
	ssh "github.com/aipermission/aipermission/backend/internal/connectors/ssh"
)

func TestTargetPortBoundaries(t *testing.T) {
	for _, c := range []connectors.Connector{postgres.New(), rabbit.New(), redis.New(), s3.New(), ssh.New()} {
		t.Run(c.Kind(), func(t *testing.T) {
			input := map[string]any{"host": "example.invalid"}
			switch c.Kind() {
			case "postgres":
				input["database"] = "fixture"
			case "s3":
				input["bucket"] = "fixture"
			}
			for _, port := range []any{nil, "", 0, 1.5, 65536, "bad"} {
				input["port"] = port
				if _, err := management.NormalizeTargetConfig(c, input); err == nil {
					t.Fatalf("accepted port %v", port)
				}
			}
			for _, port := range []int{1, 65535} {
				input["port"] = port
				out, err := management.NormalizeTargetUpdate(c, nil, input)
				if err != nil || out["port"] != int64(port) {
					t.Fatalf("port %d returned %v: %v", port, out["port"], err)
				}
			}
		})
	}
}

func TestRedisTargetRejectsInvalidIdentityAtHTTPBoundary(t *testing.T) {
	handler := newManagedMetadataHTTPFixture(t, redis.New()).handler
	const path = "/api/connector-targets"
	request := management.CreateTargetRequest{ConnectorKind: "redis", Name: "cache", Config: map[string]any{"database": 1023, "port": 1}}
	created := performManagedJSON(t, handler, http.MethodPost, path, request)
	if created.Code != http.StatusCreated {
		t.Fatal(created.Body.String())
	}
	target := decodeManagedResponse[management.TargetResponse](t, created.Body.Bytes())
	for _, tc := range []struct {
		field string
		value int
	}{{"database", -1}, {"database", 1024}, {"port", 0}, {"port", 65536}} {
		request.Config = map[string]any{tc.field: tc.value}
		request.Name = "invalid"
		for _, op := range []struct {
			method, url string
			body        any
		}{
			{http.MethodPost, path, request},
			{http.MethodPost, path + "/test", request},
			{http.MethodPut, fmt.Sprintf("%s/%d", path, target.ID), management.UpdateTargetRequest{Name: "invalid", Config: request.Config}},
		} {
			response := performManagedJSON(t, handler, op.method, op.url, op.body)
			if response.Code != http.StatusBadRequest || !strings.Contains(response.Body.String(), tc.field+" must be between") {
				t.Fatalf("%s %s: %d %s", op.method, op.url, response.Code, response.Body.String())
			}
		}
	}
}
