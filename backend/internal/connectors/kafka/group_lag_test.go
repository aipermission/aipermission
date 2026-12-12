package kafka

import (
	"errors"
	"strings"
	"testing"

	"github.com/twmb/franz-go/pkg/kadm"
)

func TestLagSummaryDistinguishesPartialMeasurements(t *testing.T) {
	missing := errors.New("offset unavailable")
	for _, tc := range []struct {
		first, second error
		phrase        string
		complete      bool
	}{
		{nil, nil, "total lag 7", true},
		{nil, missing, "partial lag 7; total unknown (1 unmeasured", false},
		{missing, missing, "partial lag 0; total unknown (2 unmeasured", false},
	} {
		result := consumerGroupResult(kadm.DescribedGroupLag{Group: "group", Lag: kadm.GroupLag{"topic": {
			0: {Topic: "topic", Partition: 0, Lag: 7, Err: tc.first}, 1: {Topic: "topic", Partition: 1, Err: tc.second},
		}}})
		if !strings.Contains(result.DisplayText, tc.phrase) || result.Output.(map[string]any)["lag_complete"] != tc.complete {
			t.Fatal(result.DisplayText)
		}
	}
}
