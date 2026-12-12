package imapread

import (
	"errors"
	"reflect"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectors/mail/reference"
	"github.com/emersion/go-imap"
)

type fixtureClient struct {
	status     *imap.MailboxStatus
	selectErr  error
	fetchErr   error
	messages   []*imap.Message
	selected   string
	readOnly   bool
	fetchCount int
	uidSet     string
	items      []imap.FetchItem
}

func (client *fixtureClient) Select(folder string, readOnly bool) (*imap.MailboxStatus, error) {
	client.selected, client.readOnly = folder, readOnly
	return client.status, client.selectErr
}

func (client *fixtureClient) UidFetch(set *imap.SeqSet, items []imap.FetchItem, messages chan *imap.Message) error {
	defer close(messages)
	client.fetchCount++
	client.uidSet, client.items = set.String(), items
	for _, message := range client.messages {
		messages <- message
	}
	return client.fetchErr
}

func TestLateFlagsKeepFetchedEnvelope(t *testing.T) {
	want := &imap.Message{Uid: 9, Envelope: &imap.Envelope{Subject: "Report"}}
	client := &fixtureClient{messages: []*imap.Message{want, {Uid: 9, Flags: []string{imap.SeenFlag}}}}
	found, err := FetchEnvelopes(client, []uint32{9})
	if err != nil || found[9] != want || !reflect.DeepEqual(found[9].Flags, []string{imap.SeenFlag}) {
		t.Fatalf("late flag update: %+v / %v", found[9], err)
	}
}

func TestEnvelopeFetchesOnlyExactReadOnlyHeaderMetadata(t *testing.T) {
	want := &imap.Message{Uid: 9, Envelope: &imap.Envelope{Subject: "An external subject"}}
	client := &fixtureClient{status: &imap.MailboxStatus{UidValidity: 7}, messages: []*imap.Message{nil, {Uid: 10}, want}}
	got, err := Envelope(client, reference.Ref{Folder: "INBOX", UIDValidity: 7, UID: 9})
	if err != nil || got != want || client.selected != "INBOX" || !client.readOnly || client.uidSet != "9" {
		t.Fatalf("exact read-only envelope: %#v / %#v / %v", got, client, err)
	}
	if !reflect.DeepEqual(client.items, []imap.FetchItem{imap.FetchUid, imap.FetchEnvelope, imap.FetchFlags, imap.FetchInternalDate, imap.FetchRFC822Size}) {
		t.Fatalf("unexpected body or additional fetch: %#v", client.items)
	}
}

func TestEnvelopeFailsClosedWithoutPartialOrWrongIdentity(t *testing.T) {
	for _, client := range []*fixtureClient{
		{selectErr: errors.New("select failed")},
		{},
		{status: &imap.MailboxStatus{UidValidity: 8}},
		{status: &imap.MailboxStatus{UidValidity: 7}},
		{status: &imap.MailboxStatus{UidValidity: 7}, messages: []*imap.Message{{Uid: 9}}},
		{status: &imap.MailboxStatus{UidValidity: 7}, messages: []*imap.Message{{Uid: 10, Envelope: &imap.Envelope{}}}},
		{status: &imap.MailboxStatus{UidValidity: 7}, fetchErr: errors.New("fetch failed"), messages: []*imap.Message{{Uid: 9, Envelope: &imap.Envelope{}}}},
	} {
		if message, err := Envelope(client, reference.Ref{Folder: "INBOX", UIDValidity: 7, UID: 9}); err == nil || message != nil {
			t.Fatalf("unverified envelope accepted: %#v / %v", message, err)
		}
	}
	for _, ref := range []reference.Ref{{}, {Folder: "INBOX", UID: 9}, {Folder: "INBOX", UIDValidity: 7}} {
		client := &fixtureClient{}
		if _, err := Envelope(client, ref); connectors.ErrorCode(err) != "stale_message_reference" || client.selected != "" {
			t.Fatalf("incomplete identity reached IMAP: %#v / %v", client, err)
		}
	}
	client := &fixtureClient{}
	if _, err := FetchOne(client, 0, nil); err == nil || client.fetchCount != 0 {
		t.Fatal("zero UID must not become an IMAP wildcard")
	}
}
