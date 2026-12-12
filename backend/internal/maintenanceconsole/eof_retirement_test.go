package maintenanceconsole

import (
	"os"
	"sync"
	"testing"
	"testing/synctest"

	"github.com/aipermission/aipermission/backend/internal/testkit/websocketpipe"
	"github.com/gorilla/websocket"
)

func TestMaintenanceEOFRetiresBeforeBlockedClientDelivery(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		first, _ := websocketpipe.Pair(t)
		second, _ := websocketpipe.Pair(t)
		reader, writer, err := os.Pipe()
		if err != nil {
			t.Fatal(err)
		}
		defer reader.Close()
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		firstWriter, secondWriter := &sync.Mutex{}, &sync.Mutex{}
		session := &Session{
			pty: reader, status: "connected", closed: make(chan struct{}),
			clients: map[*websocket.Conn]*sync.Mutex{first: firstWriter, second: secondWriter},
		}
		runtime := &Runtime{session: session, generation: "retiring"}
		done := make(chan struct{})
		go func() { defer close(done); session.readLoop() }()
		defer func() {
			session.Close()
			<-done
		}()
		// Neither peer reads, so the first actual socket write stays blocked.
		synctest.Wait()
		if runtime.Active() || session.Snapshot().Status != "closing" {
			t.Fatal("EOF session remained reusable while exit delivery was blocked")
		}
		if _, err := session.registerClient(nil, &sync.Mutex{}); err == nil {
			t.Fatal("EOF session accepted a new client before exit delivery completed")
		}
	})
}

func TestMaintenanceOpenReplacesRetiringSession(t *testing.T) {
	requireMaintenanceConsoleSupported(t)
	reader, writer, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	defer writer.Close()
	old := &Session{pty: reader, status: "closing", closed: make(chan struct{}), clients: map[*websocket.Conn]*sync.Mutex{}}
	runtime := &Runtime{session: old, generation: "retiring"}
	t.Cleanup(func() { runtime.Close() })
	snapshot, err := runtime.Open()
	if err != nil {
		t.Fatal(err)
	}
	if runtime.session == old || snapshot.Generation == "retiring" || !runtime.Active() {
		t.Fatal("new session reused the retiring PTY")
	}
	old.Close()
	if !runtime.Active() || runtime.CloseGeneration("retiring") {
		t.Fatal("old session finalization affected the replacement generation")
	}
}
