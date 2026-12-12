package console

import (
	"context"
	"strconv"
	"sync"
	"time"

	"github.com/aipermission/aipermission/backend/internal/socketwrite"
	"github.com/gorilla/websocket"
)

type ptyClientMessage struct {
	Type string `json:"type"`
	Data string `json:"data,omitempty"`
	Cols int    `json:"cols,omitempty"`
	Rows int    `json:"rows,omitempty"`
}

type ptyServerMessage struct {
	Type      string `json:"type"`
	Data      string `json:"data,omitempty"`
	Status    string `json:"status,omitempty"`
	SessionID int64  `json:"session_id,omitempty"`
}

func writePTYMessage(ws *websocket.Conn, writeMu *sync.Mutex, message ptyServerMessage) error {
	return socketwrite.JSON(ws, writeMu, message)
}

func keepPTYAlive(ws *websocket.Conn, writeMu *sync.Mutex, stop <-chan struct{}) {
	socketwrite.KeepAlive(ws, writeMu, ptyPingInterval, stop)
}

type consoleIntervalLimiter struct {
	minInterval time.Duration
	last        time.Time
}

func (l *consoleIntervalLimiter) wait(ctx context.Context) error {
	if l == nil || l.minInterval <= 0 {
		return nil
	}
	if delay := time.Until(l.last.Add(l.minInterval)); delay > 0 {
		timer := time.NewTimer(delay)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-timer.C:
		}
	}
	l.last = time.Now()
	return nil
}

func parsePositiveInt(value string, fallback int) int {
	parsed, err := strconv.Atoi(value)
	if err != nil || parsed < 1 {
		return fallback
	}
	return parsed
}

// The socket reader is the sole producer. Replace a queued size instead of
// delaying keyboard input or losing the last resize in a burst.
func queueResize(sizes chan ptyClientMessage, size ptyClientMessage) {
	select {
	case <-sizes:
	default:
	}
	sizes <- ptyClientMessage{Cols: size.Cols, Rows: size.Rows}
}

func applyResizes(ctx context.Context, sizes <-chan ptyClientMessage, apply func(ptyClientMessage)) {
	limiter := consoleIntervalLimiter{minInterval: ptyResizeMinInterval}
	for {
		select {
		case <-ctx.Done():
			return
		case size := <-sizes:
			if limiter.wait(ctx) != nil {
				return
			}
			select {
			case size = <-sizes:
			default:
			}
			if ctx.Err() != nil {
				return
			}
			apply(size)
		}
	}
}
