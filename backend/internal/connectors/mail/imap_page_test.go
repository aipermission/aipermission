package mailconnector

import (
	"context"
	"github.com/emersion/go-imap"
	"slices"
	"testing"
	"time"
)

type pageMailbox struct {
	sets   []string
	cancel context.CancelFunc
}

func (c *pageMailbox) UidFetch(set *imap.SeqSet, _ []imap.FetchItem, out chan *imap.Message) error {
	defer close(out)
	c.sets = append(c.sets, set.String())
	if c.cancel != nil {
		c.cancel()
	}
	for uid := uint32(1); uid <= 1000; uid++ {
		if set.Contains(uid) {
			out <- &imap.Message{Uid: uid, Envelope: &imap.Envelope{}, InternalDate: time.Unix(int64(uid), 0)}
		}
	}
	return nil
}
func TestEnvelopePageBoundsAndExactFiltering(t *testing.T) {
	uids := make([]uint32, 1000)
	for i := range uids {
		uids[i] = uint32(1000 - i)
	}
	for _, tc := range []struct {
		search normalizedSearch
		sets   []string
		first  uint32
	}{
		{normalizedSearch{}, []string{"999:1000"}, 1000},
		{normalizedSearch{beforeTime: time.Unix(999, 0)}, []string{"999:1000", "995:998"}, 998},
	} {
		client := new(pageMailbox)
		rows, err := fetchEnvelopeRows(t.Context(), client, "INBOX", 1, uids, tc.search, 2)
		if err != nil || len(rows) != 2 || !slices.Equal(client.sets, tc.sets) {
			t.Fatal(err, len(rows), client.sets)
		}
		for i, row := range rows {
			ref, err := parseMessageRef(row["message_ref"])
			if err != nil || ref.UID != tc.first-uint32(i) {
				t.Fatal(err, ref)
			}
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	client := &pageMailbox{cancel: cancel}
	if _, err := fetchEnvelopeRows(ctx, client, "INBOX", 1, uids, normalizedSearch{beforeTime: time.Unix(999, 0)}, 2); err != context.Canceled || len(client.sets) != 1 {
		t.Fatal(err, client.sets)
	}
}
