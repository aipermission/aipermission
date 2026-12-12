package redisconnector

import (
	"fmt"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestRejectInvalidTTLBeforePreparationAndDispatch(t *testing.T) {
	for _, action := range []string{ActionSetString, ActionExpireKey} {
		invalid := []any{-2, 1.5, 31_536_001, 63_072_000, "bad"}
		if action == ActionExpireKey {
			invalid = append(invalid, 0)
		} else {
			invalid = append(invalid, -1)
		}
		for _, ttl := range invalid {
			input := map[string]any{"key": "k", "ttl_seconds": ttl}
			execute := executeExpireKey
			if action == ActionSetString {
				input["value"] = "v"
				execute = executeSetString
			}
			if _, err := New().PrepareAction(t.Context(), connectors.ActionRequest{ActionName: action, Input: input}); err == nil {
				t.Fatalf("%s accepted %v", action, ttl)
			}
			if _, err := execute(nil, input); err == nil {
				t.Fatalf("%s dispatched %v", action, ttl)
			}
		}
	}
}

func TestExpiryResultMatchesServerReply(t *testing.T) {
	for ttl, want := range map[int]string{-1: "PERSIST k", 31536000: "EXPIRE k 31536000"} {
		for _, reply := range []int{0, 1} {
			rt := testRuntimeWithScript(t, func(t *testing.T, cmd []string) string {
				if strings.Join(cmd, " ") != want {
					t.Errorf("got %q, want %q", cmd, want)
				}
				return fmt.Sprintf(":%d\r\n", reply)
			})
			res, err := New().ExecuteAction(t.Context(), rt, connectors.PreparedAction{ActionName: ActionExpireKey, Payload: map[string]any{"key": "k", "ttl_seconds": ttl}})
			if err != nil {
				t.Fatal(err)
			}
			if res.Status != connectors.ResultCompleted || res.Output.(map[string]any)["changed"] != (reply == 1) || strings.Contains(res.DisplayText, "unchanged") != (reply == 0) {
				t.Fatalf("reply %d: %#v", reply, res)
			}
		}
	}
}
