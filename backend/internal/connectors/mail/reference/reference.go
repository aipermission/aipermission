// Package reference owns the stable IMAP message identity used by reads,
// approval context and mutations. A UID is meaningful only in its UIDVALIDITY.
package reference

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
)

type Ref struct {
	Folder      string `json:"folder"`
	UIDValidity uint32 `json:"uidvalidity"`
	UID         uint32 `json:"uid"`
}

func (ref Ref) Map() map[string]any {
	return map[string]any{"folder": ref.Folder, "uidvalidity": ref.UIDValidity, "uid": ref.UID}
}

func Parse(value any) (Ref, error) {
	var raw map[string]any
	switch typed := value.(type) {
	case map[string]any:
		raw = typed
	case string:
		if err := json.Unmarshal([]byte(typed), &raw); err != nil {
			return Ref{}, fmt.Errorf("message_ref must be a structured object")
		}
	default:
		return Ref{}, fmt.Errorf("message_ref must be a structured object")
	}
	ref := Ref{Folder: strings.TrimSpace(fmt.Sprint(raw["folder"])), UIDValidity: uint32Value(raw["uidvalidity"]), UID: uint32Value(raw["uid"])}
	if ref.Folder == "" || ref.UIDValidity == 0 || ref.UID == 0 {
		return Ref{}, fmt.Errorf("message_ref requires folder, uidvalidity, and uid")
	}
	return ref, nil
}

func uint32Value(value any) uint32 {
	parsed, err := strconv.ParseUint(strings.TrimSpace(fmt.Sprint(value)), 10, 32)
	if err != nil {
		if number, ok := value.(float64); ok && number > 0 && number <= float64(^uint32(0)) && math.Trunc(number) == number {
			return uint32(number)
		}
		return 0
	}
	return uint32(parsed)
}
