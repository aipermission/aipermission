import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { S3LifecycleDialog } from "./lifecycle-dialog";

it("does not claim a partial rule covers the entire bucket or has no expiry", async () => {
  const onRun = vi.fn(async () => ({
    output: { configured: true, rules: [{ id: "tagged", status: "Enabled", summary_partial: true }], raw_xml: "<Filter/>" },
  }));
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
  await screen.findByText(/Partial rule summary/);
  expect(screen.getByText("<Filter/>")).toBeVisible();
  expect(screen.queryByText(/Prefix: whole bucket/)).toBeNull();
  expect(screen.queryByText(/Current: off/)).toBeNull();
  expect(screen.queryByText(/Noncurrent: off/)).toBeNull();
  expect(screen.queryByText(/Multipart: off/)).toBeNull();
});

it.each([null, { output: {} }, new Error("read failed")])("blocks changes until a policy read succeeds: %j", async (first) => {
  const user = userEvent.setup();
  const onRun = vi
    .fn()
    .mockImplementationOnce(async () => {
      if (first instanceof Error) throw first;
      return first;
    })
    .mockResolvedValue({ output: { configured: false } });
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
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
  const user = userEvent.setup();
  const onRun = vi
    .fn()
    .mockResolvedValueOnce({ output: { configured: true, rules: [], raw_xml: "old policy" } })
    .mockResolvedValueOnce({ output: { deleted: true } })
    .mockRejectedValueOnce(new Error("refresh failed"));
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
  await user.click(await screen.findByRole("checkbox", { name: /remove the complete/i }));
  await user.click(screen.getByRole("button", { name: "Delete lifecycle policy" }));
  await screen.findByText("refresh failed");
  expect(screen.getByText("Lifecycle policy deleted.")).toBeVisible();
  expect(screen.getByText("Current policy unavailable")).toBeVisible();
  expect(screen.queryByText("old policy")).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete lifecycle policy" })).toBeNull();
  expect(onRun).toHaveBeenCalledTimes(3);
});

it("requires explicit acknowledgement before replacing the complete lifecycle policy", async () => {
  const user = userEvent.setup();
  const onRun = vi.fn(async ({ actionName }: { actionName: string }) =>
    actionName === "get_bucket_lifecycle"
      ? { output: { configured: true, rules: [], raw_xml: "<LifecycleConfiguration/>" } }
      : { output: {} },
  );
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
  await screen.findByText("<LifecycleConfiguration/>");
  expect(screen.getByRole("button", { name: "Replace lifecycle policy" })).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /replaces the complete lifecycle policy/i }));
  await user.click(screen.getByRole("button", { name: "Replace lifecycle policy" }));
  await waitFor(() =>
    expect(onRun).toHaveBeenCalledWith(
      expect.objectContaining({
        actionName: "replace_bucket_lifecycle",
        input: expect.objectContaining({ rule_id: "aipermission-expiration", abort_incomplete_multipart_days: 7 }),
      }),
    ),
  );
});

it.each(["Delete", "Replace"])("requires a fresh policy and new consent after an uncertain %s", async (verb) => {
  const user = userEvent.setup();
  const policy = { output: { configured: true, rules: [], raw_xml: "verified" } };
  const onRun = vi
    .fn()
    .mockResolvedValueOnce(policy)
    .mockRejectedValueOnce(Object.assign(new Error("Unknown outcome"), { actionItem: { status: "outcome_unknown" } }))
    .mockResolvedValue(policy);
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
  const remove = await screen.findByRole("checkbox", { name: /remove the complete/i });
  const replace = screen.getByRole("checkbox", { name: /replaces the complete/i });
  await user.click(remove);
  await user.click(replace);
  await user.click(screen.getByRole("button", { name: verb + " lifecycle policy" }));
  expect(await screen.findByText("Current policy unavailable")).toBeVisible();
  expect(replace).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByRole("checkbox", { name: /remove the complete/i })).not.toBeChecked();
  expect(replace).not.toBeChecked();
  expect(onRun).toHaveBeenCalledTimes(3);
});

it.each([
  { verb: "Delete", failure: null },
  { verb: "Replace", failure: null },
  { verb: "Delete", failure: "provider disconnected" },
  { verb: "Replace", failure: "provider disconnected" },
])("retires the verified policy after an unconfirmed lifecycle write: %j", async ({ verb, failure }) => {
  const user = userEvent.setup();
  const policy = { output: { configured: true, rules: [], raw_xml: "verified policy" } };
  const onRun = vi
    .fn()
    .mockResolvedValueOnce(policy)
    .mockImplementationOnce(async () => {
      if (failure) throw failure;
      return null;
    })
    .mockResolvedValue(policy);
  render(
    <S3LifecycleDialog open bucket="test-bucket" theme="dark" inputClass="" borderClass="" mutedClass="" onClose={vi.fn()} onRun={onRun} />,
  );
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
    expect(screen.getByText(`Bucket lifecycle ${verb === "Replace" ? "replacement" : "deletion"} failed.`)).toBeVisible();
  }

  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText("verified policy")).toBeVisible();
  expect(acknowledgement).toBeEnabled();
  expect(acknowledgement).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: /remove the complete/i })).not.toBeChecked();
  expect(onRun).toHaveBeenCalledTimes(3);
});
