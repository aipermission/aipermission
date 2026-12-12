//go:build cgo

package filetransfer

import (
	"github.com/aipermission/aipermission/backend/internal/testkit/testdata/sqlbarrier"
	"testing"
)

func TestBatchReadsUseOneSnapshot(t *testing.T) {
	for _, mode := range []string{"list", "detail"} {
		t.Run(mode, func(t *testing.T) {
			db, store, id := batchListFixture(t)
			batch := createListBatch(t, store, id, "archive", DirectionDownload, StatusPending)
			if _, err := db.Exec("CREATE TRIGGER trim_batch AFTER DELETE ON file_transfers BEGIN UPDATE file_transfer_batches SET total_items=total_items-1 WHERE id=OLD.batch_id; END"); err != nil {
				t.Fatal(err)
			}
			wait := sqlbarrier.QueueWrite(t, db, "file_transfer_batches", "DELETE FROM file_transfers WHERE id=?", batch.Items[0].ID)
			var result BatchRecord
			if mode == "detail" {
				item, err := store.GetBatch(t.Context(), batch.ID)
				if err != nil {
					t.Fatal(err)
				}
				result = item
			} else {
				items, total, err := store.ListBatches(t.Context(), BatchListFilter{})
				if err != nil || total != 1 || len(items) != 1 {
					t.Fatalf("list: %v %v", total, err)
				}
				result = items[0]
			}
			wait()
			if result.TotalItems != 3 || len(result.Items) != 3 {
				t.Fatalf("mixed snapshot: %d/%d", len(result.Items), result.TotalItems)
			}
		})
	}
}
