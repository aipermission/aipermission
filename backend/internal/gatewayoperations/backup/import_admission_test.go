package backup

import (
	"bytes"
	"context"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/db"
	"github.com/aipermission/aipermission/backend/internal/uisession"
	"github.com/aipermission/aipermission/backend/internal/workspacelifecycle"
)

type importCommitLifecycle struct {
	*workspacelifecycle.Service[*operationOrderRuntime]
	importFn func(context.Context, workspacelifecycle.ImportInput) (workspacelifecycle.Transition, error)
}

func (lifecycle importCommitLifecycle) Import(ctx context.Context, input workspacelifecycle.ImportInput) (workspacelifecycle.Transition, error) {
	return lifecycle.importFn(ctx, input)
}

type importPasswordAttempt struct{ succeeded, failed bool }

func (attempt *importPasswordAttempt) Success() { attempt.succeeded = true }
func (attempt *importPasswordAttempt) Failure() { attempt.failed = true }

func TestImportRetainsCommitLeaseThroughSessionIssuance(t *testing.T) {
	lifecycle := newOperationOrderLifecycle(t)
	attempt := &importPasswordAttempt{}
	validated, issued := false, false
	component := New(Dependencies{
		Lifecycle: importCommitLifecycle{Service: lifecycle, importFn: func(ctx context.Context, input workspacelifecycle.ImportInput) (workspacelifecycle.Transition, error) {
			if err := input.Write(filepath.Join(t.TempDir(), "candidate.aipdb")); err != nil {
				return workspacelifecycle.Transition{}, err
			}
			if err := input.BeforeCommit(); err != nil {
				return workspacelifecycle.Transition{}, err
			}
			if err := input.BeforePublish(); err != nil {
				return workspacelifecycle.Transition{}, err
			}
			return workspacelifecycle.Transition{Identity: workspacelifecycle.Identity{ID: "import-copy"}}, nil
		}},
		AcquireOperation: (&OperationLimiter{}).Acquire,
		AuthorizeImport: func(http.ResponseWriter, *http.Request) (func() bool, bool) {
			return func() bool { validated = true; return true }, true
		},
		BeginAttempt: func(http.ResponseWriter, *http.Request) (PasswordAttempt, bool) { return attempt, true },
		IssuePrepared: func(http.ResponseWriter, uisession.Prepared) error {
			issued = true
			ctx, cancel := context.WithTimeout(t.Context(), 20*time.Millisecond)
			defer cancel()
			release, err := lifecycle.AcquireReadContext(ctx)
			if release != nil {
				release()
			}
			if !errors.Is(err, context.DeadlineExceeded) {
				t.Fatal("commit writer was released before issuing the imported session")
			}
			return nil
		},
	})
	request := importAdmissionRequest(t)
	response := httptest.NewRecorder()
	component.HTTPHandlers().Import(response, request)
	if response.Code != http.StatusOK || !validated || !issued || !attempt.succeeded {
		t.Fatalf("import status=%d validated=%t issued=%t succeeded=%t", response.Code, validated, issued, attempt.succeeded)
	}
	ctx, cancel := context.WithTimeout(t.Context(), time.Second)
	defer cancel()
	release, err := lifecycle.AcquireMutationContext(ctx)
	if err != nil {
		t.Fatal("import retained its writer after responding")
	}
	release()
}

func importAdmissionRequest(t *testing.T) *http.Request {
	return importArtifactRequest(t, "FixturePassword123", []byte("fixture"))
}

func importArtifactRequest(t *testing.T, password string, artifact []byte) *http.Request {
	t.Helper()
	var encoded bytes.Buffer
	form := multipart.NewWriter(&encoded)
	if err := form.WriteField("database_name", "Import Copy"); err != nil {
		t.Fatal(err)
	}
	if err := form.WriteField("database_password", password); err != nil {
		t.Fatal(err)
	}
	file, err := form.CreateFormFile("sqlite", "fixture.aipdb")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.Write(artifact); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/api/backup/import", &encoded)
	request.Header.Set("Content-Type", form.FormDataContentType())
	return request
}

func TestImportMigrationPrerequisiteDoesNotChargePasswordFailure(t *testing.T) {
	const password = "FixturePassword123"
	path := filepath.Join(t.TempDir(), "old.aipdb")
	source, err := db.OpenEncryptedForMigration(path, password)
	if err != nil {
		t.Fatal(err)
	}
	defer source.Close()
	_, err = source.Exec(`
		CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, description TEXT, applied_at TEXT);
		INSERT INTO schema_migrations VALUES(1,'0.2 connector-native baseline','');
		INSERT INTO schema_migrations(version) VALUES(2),(3),(4),(5),(6),(7);
		CREATE TABLE vault_items(name TEXT, status TEXT);
		INSERT INTO vault_items VALUES('private-name','active'), ('private-name','active');`)
	if err != nil {
		t.Fatal(err)
	}
	if err := source.Close(); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		password string
		status   int
		verified bool
	}{
		{password, http.StatusConflict, true},
		{"WrongPassword123", http.StatusBadRequest, false},
	} {
		lifecycle := newOperationOrderLifecycle(t)
		attempt := &importPasswordAttempt{}
		component := New(Dependencies{
			Lifecycle: lifecycle, AcquireOperation: (&OperationLimiter{}).Acquire,
			AuthorizeImport: func(http.ResponseWriter, *http.Request) (func() bool, bool) {
				return func() bool { t.Fatal("unexpected publish"); return false }, true
			},
			BeginAttempt: func(http.ResponseWriter, *http.Request) (PasswordAttempt, bool) { return attempt, true },
		})
		res := httptest.NewRecorder()
		component.HTTPHandlers().Import(res, importArtifactRequest(t, tc.password, data))
		if res.Code != tc.status || attempt.succeeded != tc.verified || attempt.failed == tc.verified || bytes.Contains(res.Body.Bytes(), []byte("private-name")) {
			t.Fatalf("import %d %s attempt=%+v", res.Code, res.Body, attempt)
		}
		if err := filepath.Walk(filepath.Dir(lifecycle.Selection().Path), func(name string, info os.FileInfo, err error) error {
			if err == nil && !info.IsDir() && !strings.HasSuffix(name, ".owner.lock") {
				t.Errorf("unexpected retained file: %s", name)
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
}

func TestImportAdmissionFailsClosedWithoutAuthorizer(t *testing.T) {
	lifecycle := newOperationOrderLifecycle(t)
	component := New(Dependencies{Lifecycle: lifecycle, AcquireOperation: (&OperationLimiter{}).Acquire})
	response := httptest.NewRecorder()
	component.HTTPHandlers().Import(response, importAdmissionRequest(t))
	if response.Code != http.StatusInternalServerError {
		t.Fatalf("missing import authorizer status=%d", response.Code)
	}
	ctx, cancel := context.WithTimeout(t.Context(), time.Second)
	defer cancel()
	release, err := lifecycle.AcquireMutationContext(ctx)
	if err != nil {
		t.Fatal("failed import admission leaked its lifecycle lease")
	}
	release()
}
