import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { S3LifecycleDialog } from "./lifecycle-dialog";

function renderPolicy(onRun: ComponentProps<typeof S3LifecycleDialog>["onRun"], theme = "dark") {
  const props = { open: true, bucket: "test-bucket", inputClass: "", borderClass: "", mutedClass: "" };
  render(<S3LifecycleDialog {...props} theme={theme} onClose={vi.fn()} onRun={onRun} />);
  return userEvent.setup();
}

it("does not claim a partial rule covers the entire bucket or has no expiry", async () => {
  const onRun = vi.fn(async () => ({
    output: { configured: true, rules: [{ id: "tagged", status: "Enabled", summary_partial: true }], raw_xml: "<Filter/>" },
  }));
  renderPolicy(onRun);
  await screen.findByText(/Partial rule summary/);
  expect(screen.getByText("<Filter/>")).toBeVisible();
  expect(screen.queryByText(/Prefix: whole bucket/)).toBeNull();
  expect(screen.queryByText(/Current: off/)).toBeNull();
  expect(screen.queryByText(/Noncurrent: off/)).toBeNull();
  expect(screen.queryByText(/Multipart: off/)).toBeNull();
});

it("shows verified complete rule scope and expiration instead of the partial-policy warning", async () => {
  const onRun = vi.fn(async () => ({
    output: {
      configured: true,
      rules: [{ id: "archive", status: "Disabled", prefix: "archive/", expire_current_after_days: 30, summary_partial: false }],
      raw_xml: "verified complete policy",
    },
  }));
  renderPolicy(onRun);
  expect(await screen.findByText("Prefix: archive/")).toBeVisible();
  expect(screen.getByText("disabled")).toBeVisible();
  expect(screen.getByText("Current: 30d")).toBeVisible();
  expect(screen.getByText("Noncurrent: off")).toBeVisible();
  expect(screen.getByText("Multipart: off")).toBeVisible();
  expect(screen.queryByText(/Partial rule summary/)).not.toBeInTheDocument();
});

it.each([null, { output: {} }, new Error("read failed")])("blocks changes until a policy read succeeds: %j", async (first) => {
  const onRun = vi
    .fn()
    .mockImplementationOnce(async () => {
      if (first instanceof Error) throw first;
      return first;
    })
    .mockResolvedValue({ output: { configured: false } });
  const user = renderPolicy(onRun);
  await screen.findByText("Current policy unavailable");
  expect(screen.queryByText("No lifecycle policy configured")).toBeNull();
  const ack = screen.getByRole("checkbox", { name: /replaces the complete/i });
  expect(ack).toBeDisabled();
  expect(screen.getByRole("button", { name: "Replace lifecycle policy" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText("No lifecycle policy configured");
  expect(ack).toBeEnabled();
});

it("separates a confirmed deletion from a failed refresh and retires the previous policy", async () => {
  const onRun = vi
    .fn()
    .mockResolvedValueOnce({ output: { configured: true, rules: [], raw_xml: "old policy" } })
    .mockResolvedValueOnce({ output: { deleted: true } })
    .mockRejectedValueOnce(new Error("refresh failed"));
  const user = renderPolicy(onRun);
  await user.click(await screen.findByRole("checkbox", { name: /remove the complete/i }));
  await user.click(screen.getByRole("button", { name: "Delete lifecycle policy" }));
  await screen.findByText("refresh failed");
  expect(screen.getByText("Lifecycle policy deleted.")).toBeVisible();
  expect(screen.getByText("Current policy unavailable")).toBeVisible();
  expect(screen.queryByText("old policy")).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete lifecycle policy" })).toBeNull();
  expect(onRun).toHaveBeenCalledTimes(3);
});

it.each([false, true])("requires fresh consent and preserves replacement fields (edited: %s)", async (edited) => {
  const onRun = vi.fn(async ({ actionName }: { actionName: string }) =>
    actionName === "get_bucket_lifecycle"
      ? { output: { configured: !edited, rules: [], raw_xml: edited ? "" : "<LifecycleConfiguration/>" } }
      : { output: {} },
  );
  const user = renderPolicy(onRun, edited ? "light" : "dark");
  await screen.findByText(edited ? "No lifecycle policy configured" : "<LifecycleConfiguration/>");
  if (edited) {
    for (const [label, value] of [
      ["Rule ID", "reviewed-expiration"],
      ["Object prefix", "archive/"],
      ["Current days", "30"],
      ["Noncurrent days", "60"],
      ["Multipart days", "2"],
    ])
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await user.click(screen.getByRole("checkbox", { name: "enable replacement rule" }));
  }
  expect(screen.getByRole("button", { name: "Replace lifecycle policy" })).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /replaces the complete lifecycle policy/ }));
  await user.click(screen.getByRole("button", { name: "Replace lifecycle policy" }));
  await waitFor(() => expect(screen.getByText("Lifecycle policy replaced.")).toBeVisible());
  expect(onRun.mock.calls).toContainEqual([
    expect.objectContaining({
      actionName: "replace_bucket_lifecycle",
      input: {
        rule_id: edited ? "reviewed-expiration" : "aipermission-expiration",
        prefix: edited ? "archive/" : "",
        expire_current_after_days: edited ? 30 : 0,
        expire_noncurrent_after_days: edited ? 60 : 0,
        abort_incomplete_multipart_days: edited ? 2 : 7,
        enabled: !edited,
      },
    }),
  ]);
});

it.each([
  { verb: "Delete", failure: null },
  { verb: "Replace", failure: null },
  { verb: "Delete", failure: "provider disconnected" },
  { verb: "Replace", failure: "provider disconnected" },
  { verb: "Delete", failure: Object.assign(new Error("Unknown outcome"), { actionItem: { status: "outcome_unknown" } }) },
  { verb: "Replace", failure: Object.assign(new Error("Unknown outcome"), { actionItem: { status: "outcome_unknown" } }) },
])("retires the verified policy after an unconfirmed lifecycle write: %j", async ({ verb, failure }) => {
  const policy = { output: { configured: true, rules: [], raw_xml: "verified policy" } };
  const onRun = vi
    .fn()
    .mockResolvedValueOnce(policy)
    .mockImplementationOnce(async () => {
      if (failure) throw failure;
      return null;
    })
    .mockResolvedValue(policy);
  const user = renderPolicy(onRun);
  await user.click(await screen.findByRole("checkbox", { name: /remove the complete/i }));
  const acknowledgement = screen.getByRole("checkbox", { name: /replaces the complete/i });
  await user.click(acknowledgement);
  await user.click(screen.getByRole("button", { name: verb + " lifecycle policy" }));

  expect(await screen.findByText("Current policy unavailable")).toBeVisible();
  expect(screen.queryByText("verified policy")).toBeNull();
  expect(screen.queryByText(/Lifecycle policy (replaced|deleted)\./)).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete lifecycle policy" })).toBeNull();
  expect(acknowledgement).toBeDisabled();
  expect(acknowledgement).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Replace lifecycle policy" })).toBeDisabled();
  expect(onRun).toHaveBeenCalledTimes(2);
  if (failure) {
    const message =
      failure instanceof Error ? failure.message : `Bucket lifecycle ${verb === "Replace" ? "replacement" : "deletion"} failed.`;
    expect(screen.getByText(message)).toBeVisible();
  }

  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText("verified policy")).toBeVisible();
  expect(acknowledgement).toBeEnabled();
  expect(acknowledgement).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: /remove the complete/i })).not.toBeChecked();
  expect(onRun).toHaveBeenCalledTimes(3);
});
