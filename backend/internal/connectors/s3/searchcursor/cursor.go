package searchcursor

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
)

const (
	cursorPrefix           = "s3-search-v1."
	maxS3SearchCursorBytes = 16 << 10
)

type Position struct {
	Prefix    string `json:"prefix"`
	Search    string `json:"search"`
	PageToken string `json:"page_token,omitempty"`
	Offset    int    `json:"offset,omitempty"`
	Consumed  string `json:"consumed,omitempty"`
}

func Encode(cursor Position) (string, error) {
	data, err := json.Marshal(cursor)
	if err != nil {
		return "", fmt.Errorf("encode S3 search cursor: %w", err)
	}
	value := cursorPrefix + base64.RawURLEncoding.EncodeToString(data)
	if len(value) > maxS3SearchCursorBytes {
		return "", fmt.Errorf("S3 search cursor exceeds the size limit")
	}
	return value, nil
}

func Decode(value string, prefix string, search string, maxOffset int) (Position, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return Position{Prefix: prefix, Search: search}, nil
	}
	if len(value) > maxS3SearchCursorBytes || !strings.HasPrefix(value, cursorPrefix) {
		return Position{}, fmt.Errorf("invalid S3 search cursor")
	}
	data, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(value, cursorPrefix))
	if err != nil {
		return Position{}, fmt.Errorf("invalid S3 search cursor")
	}
	var cursor Position
	if err := json.Unmarshal(data, &cursor); err != nil {
		return Position{}, fmt.Errorf("invalid S3 search cursor")
	}
	if cursor.Prefix != prefix || cursor.Search != search || cursor.Offset < 0 || cursor.Offset > maxOffset || len(cursor.PageToken) > maxS3SearchCursorBytes {
		return Position{}, fmt.Errorf("invalid S3 search cursor scope")
	}
	return cursor, nil
}
