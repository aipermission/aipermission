import { fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MailApprovalPreview, mailApprovalPresentation } from "../../connectors/templates/mail/approval/presentation";
import { ConnectorActionApprovalDialog } from "../../components/console/connector-action-approval-dialog";
import { mailApprovalFixture } from "./fixtures";
import { useConsoleConnectorView } from "../../components/console/use-console-connector-view";

it("resolves approval presentation from the request kind rather than the selected target", () => {
  const Console = () => null;
  const presentation = { kind: "mail", Preview: () => null, canApprove: () => false };
  const resolveTemplate = vi.fn((kind: string) => ({ Console, ApprovalPresentation: kind === "mail" ? presentation : undefined }));
  const { result, rerender } = renderHook(
    ({ approvalKind }) => useConsoleConnectorView({ resolveTemplate, selectedTarget: { connector_kind: "example" }, approvalKind }),
    { initialProps: { approvalKind: "mail" } },
  );
  expect(result.current.ApprovalPresentation).toBe(presentation);
  rerender({ approvalKind: "example" });
  expect(result.current.ApprovalPresentation).toBeNull();
  rerender({ approvalKind: "" });
  expect(result.current.ApprovalPresentation).toBeNull();
});

it("shows sender, recipient, subject and effect before closed technical details", () => {
  const onRun = vi.fn();
  const item = mailApprovalFixture();
  render(
    <ConnectorActionApprovalDialog
      approval={item}
      presentation={mailApprovalPresentation}
      note=""
      action={{ state: "idle", error: null }}
      onRun={onRun}
      onDecline={vi.fn()}
      onNoteChange={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const summary = screen.getByRole("region", { name: "Mail approval summary" });
  expect(within(summary).getByText("Example Sender <sender@example.test>")).toBeVisible();
  expect(within(summary).getByText("Example Reader <reader@example.test>")).toBeVisible();
  expect(within(summary).getByText("Monthly status")).toBeVisible();
  expect(within(summary).getByText("Deleted")).toBeVisible();
  expect(within(summary).getByText("No")).toBeVisible();
  const details = screen.getByText("Technical details").closest("details");
  expect(details).not.toHaveAttribute("open");
  for (const block of screen.getAllByText(/"uid": 9/)) expect(block).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  expect(onRun).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("Technical details"));
  expect(details).toHaveAttribute("open");
});

it("permits decline but never Run for unavailable or mismatched context", () => {
  const item = mailApprovalFixture();
  item.preview = { ...item.preview, operator_context: { status: "unavailable" } };
  const onRun = vi.fn(),
    onDecline = vi.fn();
  const { rerender } = render(
    <ConnectorActionApprovalDialog
      approval={item}
      presentation={mailApprovalPresentation}
      note=""
      action={{ state: "idle", error: null }}
      onRun={onRun}
      onDecline={onDecline}
      onNoteChange={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  expect(onRun).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Decline" }));
  expect(onDecline).toHaveBeenCalledOnce();
  rerender(
    <ConnectorActionApprovalDialog
      approval={{ ...item, connector_kind: "postgres" }}
      presentation={mailApprovalPresentation}
      note=""
      action={{ state: "idle", error: null }}
      onRun={onRun}
      onDecline={onDecline}
      onNoteChange={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
});

it("renders external headers and full outgoing drafts only as inert text", () => {
  const incoming = mailApprovalFixture();
  const proof = incoming.preview?.operator_context as { data: Record<string, unknown> };
  proof.data.subject = "<img src=x onerror=alert(1)>";
  const { rerender } = render(<MailApprovalPreview approval={incoming} />);
  expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
  expect(document.querySelector("img")).toBeNull();
  const reply = mailApprovalFixture("reply_message");
  reply.preview = {
    ...reply.preview,
    text_body: "FIRST\n" + "x".repeat(64000) + "\nLAST",
    has_html_alternative: true,
    formatted_text_matches_fallback: false,
    formatted_text_body: "<script>not executed</script>",
  };
  rerender(<MailApprovalPreview approval={reply} />);
  expect(screen.getByText("Replying to")).toBeVisible();
  expect(screen.getByRole("region", { name: "Message body" }).textContent).toContain("LAST");
  expect(screen.getByRole("region", { name: "Formatted alternative (plain text)" }).textContent).toContain("<script>not executed</script>");
  expect(document.querySelector("script")).toBeNull();
  expect(mailApprovalPresentation.canApprove(reply)).toBe(true);
  reply.preview = { ...reply.preview, formatted_text_body: "" };
  rerender(<MailApprovalPreview approval={reply} />);
  expect(screen.getByRole("region", { name: "Formatted alternative (plain text)" })).toHaveTextContent("(empty)");
  expect(mailApprovalPresentation.canApprove(reply)).toBe(true);
  reply.preview = { ...reply.preview, text_body: "\n" };
  rerender(<MailApprovalPreview approval={reply} />);
  expect(screen.getByRole("region", { name: "Message body" })).toHaveTextContent("(empty)");
  expect(mailApprovalPresentation.canApprove(reply)).toBe(true);
});

it("keeps loading separate from an unavailable context and disables both decisions", () => {
  const item = mailApprovalFixture();
  item.preview = {};
  render(
    <ConnectorActionApprovalDialog
      approval={item}
      presentation={mailApprovalPresentation}
      note=""
      action={{ state: "loading", error: null }}
      onRun={vi.fn()}
      onDecline={vi.fn()}
      onNoteChange={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByText("Loading approval details...")).toBeVisible();
  expect(screen.queryByText(/This mail approval could not be verified/)).toBeNull();
  expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Decline" })).toBeDisabled();
});
