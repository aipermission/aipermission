package gatewayconnectoractions

import (
	"context"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/actions"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortransport"
	"github.com/aipermission/aipermission/backend/internal/vaultsessions"
)

type admissionPreviewConnector struct {
	*approvalConnector
	read func(context.Context) (map[string]any, error)
}

func (*admissionPreviewConnector) SupportsOperatorApprovalContext(string) bool { return true }
func (connector *admissionPreviewConnector) ReadOperatorApprovalContext(ctx context.Context, _ connectors.RuntimeContext, _ connectors.PreparedAction) (map[string]any, error) {
	return connector.read(ctx)
}

func TestOperatorPreviewReusesHeldAdmissionWithQueuedWriter(t *testing.T) {
	fixture := newApprovalFixture(t)
	delivery := &vaultsessions.DeliveryCoordinator{}
	fixture.workspace.Workflow.AcquireSecret = delivery.AcquireDelivery
	fixture.workspace.Workflow.Admission = delivery.AdmissionIdentity()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	writerContext := ctx
	target, profile, err := fixture.store.ResolveConnectorActionTarget(ctx, fixture.call.TargetRef)
	if err != nil {
		t.Fatal(err)
	}
	approved := connectortransport.NewApproved([]actions.ResolvedDependency{{Purpose: connectors.NetworkTransportCapabilityName, Target: target, Profile: profile}})
	transport := connectortransport.Runtime{Database: fixture.workspace.Storage.Database, AcquireDelivery: delivery.AcquireDelivery, Admission: delivery.AdmissionIdentity()}
	writerDone := make(chan error, 1)
	connector := &admissionPreviewConnector{approvalConnector: fixture.connector, read: func(ctx context.Context) (map[string]any, error) {
		go func() {
			release, err := delivery.AcquireExclusive(writerContext)
			if err == nil {
				release()
			}
			writerDone <- err
		}()
		// An unmarked short probe must become blocked by the queued writer while
		// the approval still owns its original delivery lease.
		for {
			probe, stop := context.WithTimeout(ctx, 20*time.Millisecond)
			release, err := delivery.AcquireDelivery(probe)
			stop()
			if err != nil {
				break
			}
			release()
		}
		release, err := approved.Acquire(ctx, transport, connectors.NetworkTransportCapabilityName, target.Ref)
		if err != nil {
			return nil, err
		}
		release()
		return map[string]any{"subject": "Observed under existing admission"}, nil
	}}
	registry := connectors.NewRegistry()
	if err := registry.Register(connector); err != nil {
		t.Fatal(err)
	}
	fixture.workspace.Storage.Registry = registry.Snapshot()
	pending, err := fixture.component.Call(ctx, fixture.workspace, fixture.call)
	if err != nil {
		t.Fatal(err)
	}
	workflow, err := fixture.component.Approval(fixture.workspace)
	if err != nil {
		t.Fatal(err)
	}
	preview, err := workflow.ApprovalPreview(ctx, pending.Request)
	if err != nil || preview["operator_context"].(map[string]any)["status"] != "verified" {
		t.Fatalf("queued writer blocked the admitted preview: %#v / %v", preview, err)
	}
	if err := <-writerDone; err != nil {
		t.Fatalf("preview did not release admission for the writer: %v", err)
	}
	if fixture.connector.dispatches.Load() != 0 {
		t.Fatal("reading approval context executed the action")
	}
}
