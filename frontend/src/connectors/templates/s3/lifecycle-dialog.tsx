import { Clock3, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { CopyButton } from "../../../components/ui/copy-button";
import { Dialog } from "../../../components/ui/dialog";
import { Field, Input } from "../../../components/ui/form";
import { Notice } from "../../../components/ui/notice";
import { TerminalBlock } from "../../../components/ui/terminal-block";
import { readS3Lifecycle } from "./output";
import { useRequestGuard } from "../../../lib/request-guard";

type LifecyclePolicy = NonNullable<ReturnType<typeof readS3Lifecycle>>;
type LifecycleRuleData = LifecyclePolicy["rules"][number];

type LifecycleRequest = {
  actionName: "get_bucket_lifecycle" | "replace_bucket_lifecycle" | "delete_bucket_lifecycle";
  input: {
    rule_id?: string;
    prefix?: string;
    expire_current_after_days?: number;
    expire_noncurrent_after_days?: number;
    abort_incomplete_multipart_days?: number;
    enabled?: boolean;
  };
  reason: string;
  busy: string;
};

type S3LifecycleDialogProps = {
  open: boolean;
  scopeKey?: string;
  bucket: string;
  theme: string;
  inputClass: string;
  borderClass: string;
  mutedClass: string;
  onClose: () => void;
  onRun: (_request: LifecycleRequest) => Promise<{ output?: unknown } | null>;
};

const initialForm: {
  ruleId: string;
  prefix: string;
  expireCurrentDays: number | string;
  expireNoncurrentDays: number | string;
  abortMultipartDays: number | string;
  enabled: boolean;
  acknowledged: boolean;
} = {
  ruleId: "aipermission-expiration",
  prefix: "",
  expireCurrentDays: 0,
  expireNoncurrentDays: 0,
  abortMultipartDays: 7,
  enabled: true,
  acknowledged: false,
};

export function S3LifecycleDialog({
  open,
  scopeKey = "",
  bucket,
  theme,
  inputClass,
  borderClass,
  mutedClass,
  onClose,
  onRun,
}: S3LifecycleDialogProps) {
  const [policy, setPolicy] = useState<LifecyclePolicy | null>(null);
  const [form, setForm] = useState(initialForm);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [writeResult, setWriteResult] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const requestGuard = useRequestGuard(JSON.stringify([open, scopeKey, bucket]));
  const loadForEffect = useEffectEvent(() => loadPolicy());

  useEffect(() => {
    if (!open) return;
    setPolicy(null);
    setForm(initialForm);
    setWriteResult("");
    setError("");
    setConfirmDelete(false);
    void loadForEffect();
  }, [open, scopeKey, bucket]);

  if (!open) return null;

  function invalidatePolicy() {
    setPolicy(null);
    setConfirmDelete(false);
    setForm((current) => ({ ...current, acknowledged: false }));
  }

  async function loadPolicy(parentRequest?: ReturnType<typeof requestGuard.begin>) {
    const request = parentRequest || requestGuard.begin("lifecycle");
    const ownsRequest = !parentRequest;
    invalidatePolicy();
    setPending(true);
    setError("");
    try {
      const item = await onRun({
        actionName: "get_bucket_lifecycle",
        input: {},
        reason: "manual S3 lifecycle review",
        busy: "reading lifecycle",
      });
      if (!request.isCurrent()) return;
      const next = readS3Lifecycle(item?.output);
      if (!next) throw new Error("Bucket lifecycle response was incomplete.");
      setPolicy(next);
    } catch (loadError) {
      if (request.isCurrent()) setError(loadError instanceof Error ? loadError.message : "Bucket lifecycle could not be read.");
    } finally {
      if (ownsRequest) {
        if (request.isCurrent()) setPending(false);
        request.complete();
      }
    }
  }

  async function replacePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !policy || !form.acknowledged) return;
    setWriteResult("");
    const values = [form.expireCurrentDays, form.expireNoncurrentDays, form.abortMultipartDays].map(Number);
    if (values.some((value) => !Number.isInteger(value) || value < 0 || value > 36500) || values.every((value) => value === 0)) {
      setError("Use whole-day values from 0 to 36500 and configure at least one lifecycle behavior.");
      return;
    }
    await writePolicy({
      actionName: "replace_bucket_lifecycle",
      input: {
        rule_id: form.ruleId,
        prefix: form.prefix,
        expire_current_after_days: values[0],
        expire_noncurrent_after_days: values[1],
        abort_incomplete_multipart_days: values[2],
        enabled: form.enabled,
      },
      reason: "manual S3 lifecycle policy replacement",
      busy: "replacing lifecycle",
    });
  }

  async function deletePolicy() {
    if (pending || !policy?.configured || !confirmDelete) return;
    setWriteResult("");
    await writePolicy({
      actionName: "delete_bucket_lifecycle",
      input: {},
      reason: "manual S3 lifecycle policy deletion",
      busy: "deleting lifecycle",
    });
  }

  async function writePolicy(action: LifecycleRequest) {
    const replacing = action.actionName === "replace_bucket_lifecycle";
    const request = requestGuard.begin("lifecycle");
    setPending(true);
    setError("");
    try {
      const item = await onRun(action);
      if (!request.isCurrent()) return;
      if (!item) return invalidatePolicy();
      setWriteResult(replacing ? "Lifecycle policy replaced." : "Lifecycle policy deleted.");
      await loadPolicy(request);
    } catch (writeError) {
      if (request.isCurrent()) {
        invalidatePolicy();
        const fallback = replacing ? "Bucket lifecycle replacement failed." : "Bucket lifecycle deletion failed.";
        setError(writeError instanceof Error ? writeError.message : fallback);
      }
    } finally {
      if (request.isCurrent()) setPending(false);
      request.complete();
    }
  }

  const panelClass = theme === "light" ? "bg-stone-50" : "bg-stone-900";
  const rules = Array.isArray(policy?.rules) ? policy.rules : [];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="S3 bucket lifecycle"
      description={bucket || "S3 bucket"}
      size="wide"
      closeDisabled={pending}
      closeOnOverlay={false}
    >
      <div className="grid max-h-[calc(100vh-160px)] min-h-0 gap-4 overflow-auto lg:grid-cols-2">
        <CurrentLifecyclePolicy
          policy={policy}
          rules={rules}
          pending={pending}
          confirmDelete={confirmDelete}
          setConfirmDelete={setConfirmDelete}
          loadPolicy={() => loadPolicy()}
          deletePolicy={deletePolicy}
          borderClass={borderClass}
          mutedClass={mutedClass}
          panelClass={panelClass}
        />
        <form className="grid content-start gap-3" onSubmit={replacePolicy}>
          <div>
            <p className="text-sm font-semibold">Replace policy</p>
            <p className={`text-xs ${mutedClass}`}>Create exactly one bounded expiration and cleanup rule.</p>
          </div>
          <Notice tone="bad">This replaces every existing lifecycle rule, including rules created outside AIPermission.</Notice>
          <Field>
            Rule ID
            <Input
              className={inputClass}
              value={form.ruleId}
              maxLength={255}
              onChange={(event) => setForm({ ...form, ruleId: event.target.value })}
            />
          </Field>
          <Field>
            Object prefix
            <Input
              className={inputClass}
              value={form.prefix}
              maxLength={1024}
              onChange={(event) => setForm({ ...form, prefix: event.target.value })}
              placeholder="Empty applies to the whole bucket"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field>
              Current days
              <Input
                className={inputClass}
                type="number"
                min="0"
                max="36500"
                value={form.expireCurrentDays}
                onChange={(event) => setForm({ ...form, expireCurrentDays: event.target.value })}
              />
            </Field>
            <Field>
              Noncurrent days
              <Input
                className={inputClass}
                type="number"
                min="0"
                max="36500"
                value={form.expireNoncurrentDays}
                onChange={(event) => setForm({ ...form, expireNoncurrentDays: event.target.value })}
              />
            </Field>
            <Field>
              Multipart days
              <Input
                className={inputClass}
                type="number"
                min="0"
                max="36500"
                value={form.abortMultipartDays}
                onChange={(event) => setForm({ ...form, abortMultipartDays: event.target.value })}
              />
            </Field>
          </div>
          <label className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${borderClass}`}>
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
              disabled={pending}
            />{" "}
            enable replacement rule
          </label>
          <label className={`flex items-start gap-2 rounded-md border p-3 text-sm ${borderClass}`}>
            <input
              type="checkbox"
              checked={form.acknowledged}
              onChange={(event) => setForm({ ...form, acknowledged: event.target.checked })}
              disabled={pending || !policy}
            />
            I understand that this replaces the complete lifecycle policy.
          </label>
          {writeResult ? <Notice tone="good">{writeResult}</Notice> : null}
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Close
            </Button>
            <Button type="submit" variant="danger" disabled={pending || !policy || !form.acknowledged || !form.ruleId.trim()}>
              {pending ? "Working..." : "Replace lifecycle policy"}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

function CurrentLifecyclePolicy({
  policy,
  rules,
  pending,
  confirmDelete,
  setConfirmDelete,
  loadPolicy,
  deletePolicy,
  borderClass,
  mutedClass,
  panelClass,
}: {
  policy: LifecyclePolicy | null;
  rules: LifecycleRuleData[];
  pending: boolean;
  confirmDelete: boolean;
  setConfirmDelete: Dispatch<SetStateAction<boolean>>;
  loadPolicy: () => Promise<void>;
  deletePolicy: () => Promise<void>;
  borderClass: string;
  mutedClass: string;
  panelClass: string;
}) {
  return (
    <section className="grid content-start gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Current policy</p>
          <p className={`text-xs ${mutedClass}`}>
            {!policy
              ? pending
                ? "Reading policy..."
                : "Current policy unavailable"
              : policy.configured
                ? `${rules.length} lifecycle rule(s)`
                : "No lifecycle policy configured"}
          </p>
        </div>
        <Button type="button" variant="outline" className="h-8" onClick={loadPolicy} disabled={pending}>
          Refresh
        </Button>
      </div>
      <div className={`grid min-h-48 gap-2 rounded-lg border p-3 ${borderClass} ${panelClass}`}>
        {rules.length === 0 ? (
          <div className="grid min-h-40 place-items-center text-center">
            <p className={`text-sm ${mutedClass}`}>
              {policy ? "No rules to display." : pending ? "Waiting for provider" : "Refresh to verify the policy before making changes."}
            </p>
          </div>
        ) : (
          rules.map((rule) => <LifecycleRule key={rule.id} rule={rule} borderClass={borderClass} mutedClass={mutedClass} />)
        )}
      </div>
      {policy?.raw_xml ? <LifecycleRawXML value={policy.raw_xml} /> : null}
      {policy?.configured ? (
        <div className="grid gap-2">
          <label className={`flex items-start gap-2 rounded-md border p-3 text-sm ${borderClass}`}>
            <input
              type="checkbox"
              checked={confirmDelete}
              onChange={(event) => setConfirmDelete(event.target.checked)}
              disabled={pending}
            />
            remove the complete lifecycle policy from this bucket
          </label>
          <Button type="button" variant="danger" onClick={deletePolicy} disabled={pending || !confirmDelete}>
            <Trash2 className="h-4 w-4" /> Delete lifecycle policy
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function LifecycleRule({ rule, borderClass, mutedClass }: { rule: LifecycleRuleData; borderClass: string; mutedClass: string }) {
  return (
    <div className={`grid gap-2 rounded-md border p-3 ${borderClass}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs font-semibold">{rule.id || "unnamed rule"}</p>
        <Badge tone={rule.status === "Enabled" ? "good" : "neutral"}>{String(rule.status || "unknown").toLowerCase()}</Badge>
      </div>
      {rule.summary_partial ? (
        <Notice tone="warn">Partial rule summary. See the policy XML for scope and actions.</Notice>
      ) : (
        <>
          <p className={`text-xs ${mutedClass}`}>Prefix: {rule.prefix || "whole bucket"}</p>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <span>Current: {dayLabel(rule.expire_current_after_days)}</span>
            <span>Noncurrent: {dayLabel(rule.expire_noncurrent_after_days)}</span>
            <span>Multipart: {dayLabel(rule.abort_incomplete_multipart_days)}</span>
          </div>
        </>
      )}
    </div>
  );
}

function LifecycleRawXML({ value }: { value: string }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase text-stone-400">Raw lifecycle XML</p>
        <CopyButton value={value} variant="outline" className="h-8 px-2 text-xs" />
      </div>
      <TerminalBlock className="max-h-44 overflow-auto whitespace-pre-wrap text-xs" surface="log">
        {value}
      </TerminalBlock>
    </div>
  );
}

export function LifecycleIcon() {
  return <Clock3 className="h-3.5 w-3.5" />;
}

function dayLabel(value: number) {
  const days = Number(value || 0);
  return days > 0 ? `${days}d` : "off";
}
