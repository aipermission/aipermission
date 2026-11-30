// Package imapread collects one exact UID without performing any mutation.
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
	set := new(imap.SeqSet)
	set.AddNum(uid)
	messages := make(chan *imap.Message)
	errCh := make(chan error, 1)
	go func() { errCh <- client.UidFetch(set, items, messages) }()
	var found *imap.Message
	for message := range messages {
		if message != nil && message.Uid == uid {
			found = message
		}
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
	message, err := FetchOne(client, ref.UID, []imap.FetchItem{imap.FetchUid, imap.FetchEnvelope, imap.FetchFlags, imap.FetchInternalDate, imap.FetchRFC822Size})
	if err != nil {
		return nil, err
	}
	if message == nil || message.Envelope == nil {
		return nil, connectors.ClassifyError("stale_message_reference", fmt.Errorf("message header context is unavailable"))
	}
	return message, nil
}
