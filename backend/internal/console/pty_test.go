package console

import (
	"context"
	"errors"
	"testing"
	"testing/synctest"
	"time"
)

func TestParsePositiveInt(t *testing.T) {
	if got := parsePositiveInt("24", 80); got != 24 {
		t.Fatalf("expected parsed value, got %d", got)
	}
	if got := parsePositiveInt("0", 80); got != 80 {
		t.Fatalf("expected fallback for zero, got %d", got)
	}
	if got := parsePositiveInt("bad", 80); got != 80 {
		t.Fatalf("expected fallback for bad input, got %d", got)
	}
}

func TestConsoleIntervalLimiterWaitPreservesAcceptedInput(t *testing.T) {
	limiter := consoleIntervalLimiter{minInterval: 20 * time.Millisecond}
	if err := limiter.wait(t.Context()); err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	if err := limiter.wait(t.Context()); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed < 15*time.Millisecond {
		t.Fatalf("second accepted input was not delayed: %v", elapsed)
	}

	canceled, cancel := context.WithCancel(t.Context())
	cancel()
	if err := limiter.wait(canceled); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled wait = %v", err)
	}
}

func TestResizeBurstDeliversLastSizeAndCancelsPendingWork(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		sizes := make(chan ptyClientMessage, 1)
		got := make(chan int, 4)
		go applyResizes(ctx, sizes, func(size ptyClientMessage) { got <- size.Cols })
		for _, cols := range []int{80, 90, 100, 110} {
			queueResize(sizes, ptyClientMessage{Cols: cols, Rows: 24})
			synctest.Wait()
		}
		if len(got) != 1 || <-got != 80 {
			t.Fatalf("immediate: %v", got)
		}
		time.Sleep(ptyResizeMinInterval)
		synctest.Wait()
		queueResize(sizes, ptyClientMessage{Cols: 120, Rows: 24})
		synctest.Wait()
		cancel()
		synctest.Wait()
		if len(got) != 1 || <-got != 110 {
			t.Fatalf("coalesced: %v", got)
		}
	})
}
