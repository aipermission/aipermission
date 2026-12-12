package redisconnector

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func openRedisClient(ctx context.Context, runtime connectors.RuntimeContext) (*redisClient, error) {
	if err := connectors.ValidateSchemaValues((Connector{}).TargetSchema(), runtime.Target.Config); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidConfig, err)
	}
	transport, _ := runtime.Capability(connectors.NetworkTransportCapabilityName).(connectors.NetworkTransport)
	if transport == nil {
		return nil, ErrMissingTransport
	}
	conn, err := transport.DialConnectorTCP(ctx, connectors.NetworkDialRequest{
		SourceTargetRef:    runtime.Target.Ref,
		SourceProjectID:    runtime.Target.ProjectID,
		Mode:               connectionMode(runtime.Target),
		Host:               redisHost(runtime.Target),
		Port:               redisPort(runtime.Target),
		TransportTargetRef: strings.TrimSpace(stringValue(runtime.Target.Config, "transport_target_ref")),
	})
	if err != nil {
		return nil, err
	}
	if tlsConfig := redisTLSConfig(runtime.Target); tlsConfig != nil {
		handshakeContext, cancel := context.WithTimeout(ctx, 10*time.Second)
		tlsConn := tls.Client(conn, tlsConfig)
		handshakeErr := tlsConn.HandshakeContext(handshakeContext)
		cancel()
		if handshakeErr != nil {
			_ = conn.Close()
			return nil, fmt.Errorf("redis TLS handshake: %w", handshakeErr)
		}
		conn = tlsConn
	}
	client := newRedisClient(conn)
	client.bindContext(ctx)
	if err := authenticateRedis(ctx, runtime, client); err != nil {
		_ = client.Close()
		return nil, err
	}
	if database := redisDatabase(runtime.Target); database > 0 {
		if _, err := client.Do("SELECT", strconv.Itoa(database)); err != nil {
			_ = client.Close()
			return nil, err
		}
	}
	return client, nil
}

func authenticateRedis(ctx context.Context, runtime connectors.RuntimeContext, client *redisClient) error {
	username := strings.TrimSpace(stringValue(runtime.Profile.Public, "username"))
	password, err := runtime.Secrets.GetSecret(ctx, "password")
	passwordPresent := true
	if errors.Is(err, connectors.ErrSecretNotFound) {
		passwordPresent = false
		password = ""
	} else if err != nil {
		return fmt.Errorf("%w: resolve redis password: %w", connectors.ErrSecretProvider, err)
	}
	if username == "" && !passwordPresent {
		return nil
	}
	if !passwordPresent || password == "" {
		return ErrMissingSecret
	}
	if username != "" {
		_, err = client.Do("AUTH", username, password)
	} else {
		_, err = client.Do("AUTH", password)
	}
	return err
}

func executePing(client *redisClient) (connectors.ActionResult, error) {
	value, err := client.Do("PING")
	if err != nil {
		return connectors.ActionResult{}, err
	}
	response := respString(value)
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      map[string]any{"response": response},
		DisplayText: response,
	}, nil
}

func executeInfo(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	section := strings.TrimSpace(stringValue(input, "section"))
	args := []string{"INFO"}
	if section != "" {
		args = append(args, section)
	}
	value, err := client.Do(args...)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	info := truncateString(respString(value), maxValueBytes)
	document := parseRedisInfoDocument(info)
	output := map[string]any{"section": section, "info": document.sections, "raw": info}
	if identity, ok := redisServerIdentityFromFields(document.fields); ok {
		output["server"] = identity.details()
	}
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      output,
		DisplayText: info,
	}, nil
}

func executeScanKeys(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	pattern := normalizeStringDefault(input, "pattern", "*")
	cursor := normalizeStringDefault(input, "cursor", "0")
	limit := normalizeInt(input, "limit", defaultScanLimit, 1, maxScanLimit)
	keys := []string{}
	seen := make(map[string]struct{}, limit)
	nextCursor := cursor
	pages := 0
	bytes := 0
	for len(keys) < limit && pages < maxScanPages {
		args := []string{"SCAN", nextCursor, "MATCH", pattern, "COUNT", strconv.Itoa(min(limit-len(keys), 100))}
		value, err := client.Do(args...)
		if err != nil {
			return connectors.ActionResult{}, err
		}
		pageCursor, page, err := redisScanPage(value, "SCAN")
		if err != nil {
			return connectors.ActionResult{}, err
		}
		nextCursor = pageCursor
		pages++
		for _, key := range page {
			if err := validateRedisKeyIdentity(key); err != nil {
				return connectors.ActionResult{}, err
			}
			if _, exists := seen[key]; exists {
				continue
			}
			if len(key) > maxScanKeyBytes-bytes {
				return connectors.ActionResult{}, fmt.Errorf("redis scan keys exceed %d bytes; use a narrower MATCH pattern", maxScanKeyBytes)
			}
			seen[key] = struct{}{}
			bytes += len(key)
			keys = append(keys, key)
		}
		if nextCursor == "0" {
			break
		}
	}
	sort.Strings(keys)
	output := map[string]any{
		"pattern": pattern, "cursor": cursor, "next_cursor": nextCursor,
		"keys": keys, "count": len(keys), "complete": nextCursor == "0",
		"scan_limit_reached": pages == maxScanPages && nextCursor != "0",
	}
	encoded, err := json.Marshal(output)
	if err != nil || len(encoded) > maxScanEncodedBytes {
		return connectors.ActionResult{}, fmt.Errorf("redis scan output exceeds encoded byte limit; use a narrower MATCH pattern")
	}
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      output,
		DisplayText: truncateString(strings.Join(keys, "\n"), maxValueBytes),
	}, nil
}

func executeGetKey(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	key, err := exactRedisKey(input, "key")
	if err != nil {
		return connectors.ActionResult{}, err
	}
	limit := normalizeInt(input, "limit", defaultValueLimit, 1, maxValueLimit)
	maxBytes := normalizeInt(input, "max_bytes", defaultMaxValueBytes, 1, maxValueBytes)
	position, err := collectionPreviewPosition(input)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	keyType, err := redisKeyType(client, key)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	if keyType != "hash" && keyType != "set" && position.cursor != "0" {
		return connectors.ActionResult{}, fmt.Errorf("scan cursor is only supported for hash/set previews")
	}
	if keyType != "hash" && keyType != "set" && keyType != "list" && keyType != "zset" && position.offset != 0 {
		return connectors.ActionResult{}, fmt.Errorf("offset is only supported for collection previews")
	}
	ttlValue, err := client.Do("PTTL", key)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	if ttlValue.kind != respInteger {
		return connectors.ActionResult{}, fmt.Errorf("unexpected PTTL response: expected an integer")
	}
	ttl := ttlValue.number
	output := map[string]any{"key": key, "type": keyType, "ttl_ms": ttl}
	switch keyType {
	case "none":
		output["exists"] = false
	case "string":
		value, err := client.Do("GETRANGE", key, "0", strconv.Itoa(maxBytes))
		if err != nil {
			return connectors.ActionResult{}, err
		}
		if value.kind != respBulkString && value.kind != respSimpleString {
			return connectors.ActionResult{}, fmt.Errorf("unexpected GETRANGE response: expected a string")
		}
		raw := respString(value)
		text := truncateString(raw, maxBytes)
		output["value"] = text
		// The editor may replace a key only from a byte-exact preview.
		output["truncated"] = len(raw) > maxBytes || raw != text
	case "hash", "list", "set", "zset":
		preview, err := readCollectionPreview(client, keyType, key, limit, maxBytes, position)
		if err != nil {
			return connectors.ActionResult{}, err
		}
		preview.project(output, input)
		encoded, err := json.Marshal(output)
		if err != nil || len(encoded) > maxKeyPreviewEncodedBytes {
			return connectors.ActionResult{}, fmt.Errorf("redis collection metadata exceeds the encoded result budget")
		}
	default:
		output["value"] = fmt.Sprintf("Preview for Redis type %q is not supported yet.", keyType)
	}
	if err := client.ctx.Err(); err != nil {
		return connectors.ActionResult{}, err
	}
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      output,
		DisplayText: redisKeyDisplay(output),
	}, nil
}

func executeSetString(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	key, err := exactRedisKey(input, "key")
	if err != nil {
		return connectors.ActionResult{}, err
	}
	value := fmt.Sprint(input["value"])
	args := []string{"SET", key, value}
	createOnly := input["create_only"] == true
	if createOnly {
		args = append(args, "NX")
	}
	ttl, err := writeTTL(input, ActionSetString)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	if ttl > 0 {
		args = append(args, "EX", strconv.Itoa(ttl))
	}
	response, err := client.DoMutation(args...)
	if err != nil {
		return connectors.ActionResult{}, classifyRedisMutationError("set string", err)
	}
	if createOnly && response.kind == respBulkString && response.null {
		return connectors.ActionResult{}, fmt.Errorf("key already exists; no changes made")
	}
	if response.kind != respSimpleString || response.text != "OK" {
		return connectors.ActionResult{}, invalidRedisMutationResponse("set string", "simple-string OK")
	}
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      map[string]any{"key": key, "response": respString(response)},
		DisplayText: fmt.Sprintf("Set key %q.", key),
	}, nil
}

func executeExpireKey(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	key, err := exactRedisKey(input, "key")
	if err != nil {
		return connectors.ActionResult{}, err
	}
	ttl, err := writeTTL(input, ActionExpireKey)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	var value respValue
	if ttl < 0 {
		value, err = client.DoMutation("PERSIST", key)
	} else {
		value, err = client.DoMutation("EXPIRE", key, strconv.Itoa(ttl))
	}
	if err != nil {
		return connectors.ActionResult{}, classifyRedisMutationError("update key expiry", err)
	}
	if value.kind != respInteger || (value.number != 0 && value.number != 1) {
		return connectors.ActionResult{}, invalidRedisMutationResponse("update key expiry", "integer 0 or 1")
	}
	changed := value.number == 1
	message := fmt.Sprintf("TTL unchanged for key %q.", key)
	if changed {
		message = fmt.Sprintf("Updated TTL for key %q.", key)
	}
	return connectors.ActionResult{
		Status:      connectors.ResultCompleted,
		Output:      map[string]any{"key": key, "changed": changed, "ttl_seconds": ttl},
		DisplayText: message,
	}, nil
}

func executeDeleteKeys(client *redisClient, input map[string]any) (connectors.ActionResult, error) {
	keys, err := normalizeKeys(input["keys"])
	if err != nil {
		return connectors.ActionResult{}, err
	}
	args := append([]string{"DEL"}, keys...)
	value, err := client.DoMutation(args...)
	if err != nil {
		return connectors.ActionResult{}, classifyRedisMutationError("delete keys", err)
	}
	if value.kind != respInteger || value.number < 0 || value.number > int64(len(keys)) {
		return connectors.ActionResult{}, invalidRedisMutationResponse("delete keys", "non-negative integer within the requested key count")
	}
	return connectors.ActionResult{
		Status: connectors.ResultCompleted,
		Output: map[string]any{
			"keys":    keys,
			"deleted": value.number,
		},
		DisplayText: fmt.Sprintf("Deleted %d key(s).", value.number),
	}, nil
}

func classifyRedisMutationError(operation string, err error) error {
	var dispatchErr *redisPostDispatchError
	if !errors.As(err, &dispatchErr) {
		return err
	}
	return connectors.ClassifyOutcomeUnknown(
		"resp_command",
		nil,
		fmt.Errorf("Redis %s outcome is unknown after dispatch; inspect key state before retrying: %w", operation, err),
	)
}

func invalidRedisMutationResponse(operation string, expected string) error {
	return connectors.ClassifyOutcomeUnknown(
		"response_validation",
		nil,
		fmt.Errorf("Redis %s returned an invalid response after dispatch; expected %s, inspect key state before retrying", operation, expected),
	)
}
