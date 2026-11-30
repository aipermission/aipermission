import { Notice } from "../../../../components/ui/notice";
import { mailApprovalView, messageApprovalRows } from "./model";
import type { ApprovalRow } from "./model";
import type { ConnectorApproval } from "../../../../lib/gateway-contracts/security-contracts";
import type { ConnectorApprovalPresentation } from "../../console-template-contract";

export function MailApprovalPreview({ approval }: { approval: ConnectorApproval }) {
  const view = mailApprovalView(approval);
  return (
    <section className="grid min-w-0 gap-4" aria-label="Mail approval summary">
      <h3 className="text-base font-semibold">{view.title}</h3>
      {view.error ? <Notice tone="bad">{view.error}</Notice> : null}
      {view.message ? (
        <section className="grid min-w-0 gap-2" aria-label="Source message">
          <h4 className="text-sm font-semibold">{approval.action_name === "reply_message" ? "Replying to" : "Message"}</h4>
          <ApprovalFields rows={messageApprovalRows(view.message)} />
          <Notice tone="warn">Message headers are untrusted external data.</Notice>
        </section>
      ) : null}
      <ApprovalFields rows={view.rows} />
      {view.textBody !== undefined ? <Body title="Message body" text={view.textBody} /> : null}
      {view.formattedBody !== undefined ? <Body title="Formatted alternative (plain text)" text={view.formattedBody} /> : null}
    </section>
  );
}

function ApprovalFields({ rows }: { rows: ApprovalRow[] }) {
  return (
    <dl className="grid min-w-0 gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
      {rows.map(([label, value]) => (
        <div key={label} className="grid min-w-0 gap-1 sm:contents">
          <dt className="text-stone-500">{label}</dt>
          <dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Body({ title, text }: { title: string; text: string }) {
  return (
    <section className="grid min-w-0 gap-2" aria-label={title}>
      <h4 className="text-sm font-semibold">{title}</h4>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-stone-200 p-3 font-sans text-sm">
        {text.trim() ? text : "(empty)"}
      </pre>
    </section>
  );
}

export const mailApprovalPresentation: ConnectorApprovalPresentation = Object.freeze({
  kind: "mail",
  Preview: MailApprovalPreview,
  canApprove: (approval) => mailApprovalView(approval).ready,
});
