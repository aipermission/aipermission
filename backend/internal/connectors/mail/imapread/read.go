// Package imapread collects requested UIDs without performing any mutation.
package imapread

import (
	"fmt"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectors/mail/reference"
	"github.com/emersion/go-imap"
)

type FetchClient interface {
	UidFetch(*imap.SeqSet, []imap.FetchItem, chan *imap.Message) error
}

type EnvelopeClient interface {
	FetchClient
	Select(string, bool) (*imap.MailboxStatus, error)
}

// FetchOne drains the response before returning. A partial result accompanied
// by a protocol error is never used, and unrelated UIDs are ignored.
func FetchOne(client FetchClient, uid uint32, items []imap.FetchItem) (*imap.Message, error) {
	if uid == 0 {
		return nil, fmt.Errorf("a concrete message UID is required")
	}
	found, err := fetch(client, []uint32{uid}, items)
	return found[uid], err
}

func envelopeItems() []imap.FetchItem {
	return []imap.FetchItem{imap.FetchUid, imap.FetchEnvelope, imap.FetchFlags, imap.FetchInternalDate, imap.FetchRFC822Size}
}

func FetchEnvelopes(client FetchClient, uids []uint32) (map[uint32]*imap.Message, error) {
	return fetch(client, uids, envelopeItems())
}

func fetch(client FetchClient, uids []uint32, items []imap.FetchItem) (map[uint32]*imap.Message, error) {
	set := new(imap.SeqSet)
	set.AddNum(uids...)
	messages := make(chan *imap.Message)
	errCh := make(chan error, 1)
	go func() { errCh <- client.UidFetch(set, items, messages) }()
	found := make(map[uint32]*imap.Message, len(uids))
	for message := range messages {
		if message == nil || message.Uid == 0 || !set.Contains(message.Uid) {
			continue
		}
		// An unsolicited FLAGS update can follow the requested FETCH for the same UID.
		previous := found[message.Uid]
		if previous != nil && message.Envelope == nil && len(message.Body) == 0 {
			if message.Flags != nil {
				previous.Flags = message.Flags
			}
			continue
		}
		found[message.Uid] = message
	}
	if err := <-errCh; err != nil {
		return nil, err
	}
	return found, nil
}

// Envelope uses EXAMINE and header metadata only: no BODY fetch, Seen update,
// search, MOVE, STORE, COPY, or EXPUNGE is issued by this reader.
func Envelope(client EnvelopeClient, ref reference.Ref) (*imap.Message, error) {
	if ref.Folder == "" || ref.UID == 0 || ref.UIDValidity == 0 {
		return nil, connectors.ClassifyError("stale_message_reference", fmt.Errorf("a complete message reference is required"))
	}
	status, err := client.Select(ref.Folder, true)
	if err != nil {
		return nil, err
	}
	if status == nil || status.UidValidity != ref.UIDValidity {
		return nil, connectors.ClassifyError("stale_message_reference", fmt.Errorf("message UIDVALIDITY changed"))
	}
	message, err := FetchOne(client, ref.UID, envelopeItems())
	if err != nil {
		return nil, err
	}
	if message == nil || message.Envelope == nil {
		return nil, connectors.ClassifyError("stale_message_reference", fmt.Errorf("message header context is unavailable"))
	}
	return message, nil
}
