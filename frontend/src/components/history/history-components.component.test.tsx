import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { apiDownload as realDownload } from "../../lib/api";
import { HistoryDialog, LabelPreview, StatusBadge, retryPolicyGuidance, targetOptionLabel } from "./history-components";
import type { ComponentProps } from "react";

vi.mock("../../lib/api", () => ({ apiDownload: vi.fn() }));
const apiDownload = vi.mocked(realDownload);
function downloadSignal(options: unknown): AbortSignal {
  if (!options || typeof options !== "object" || !("signal" in options) || !(options.signal instanceof AbortSignal))
    throw new Error("Missing download signal");
  return options.signal;
}

function deferred<T = void>() {
  let resolve!: (_value: T) => void;
  let reject!: (_reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("native connector history labels", () => {
  it("shows two styled labels and an overflow count without hiding missing-color labels", () => {
    const { rerender } = render(<LabelPreview labels={[]} />);
    expect(screen.getByText("-")).toBeVisible();
    rerender(
      <LabelPreview
        labels={[
          { id: 1, name: "Investigate", color: "#123456" },
          { id: 2, name: "Followup" },
          { id: 3, name: "Archived" },
        ]}
      />,
    );
    expect(screen.getByText("Investigate")).toHaveStyle({ color: "#123456", borderColor: "#123456" });
    expect(screen.getByText("Followup")).toHaveStyle({ color: "#0f766e", borderColor: "#0f766e" });
    expect(screen.getByText("+1")).toBeVisible();
    expect(screen.queryByText("Archived")).not.toBeInTheDocument();
    rerender(<LabelPreview labels={[{ id: 1, name: "Investigate" }]} />);
    expect(screen.queryByText("+1")).not.toBeInTheDocument();
    expect(screen.getByText("Investigate")).toBeVisible();
  });

  it("uses the native credential username when a profile label is absent", () => {
    const target = { connector_kind: "ssh", ref: "ssh:3:7", target_name: "My server", public: { username: "operator" } };
    expect(targetOptionLabel(target)).toBe("My server / operator");
    expect(targetOptionLabel({ ...target, profile_label: "Deployment" })).toBe("My server / Deployment");
  });

  it.each([
    ["postgres", "default"],
    ["rabbitmq", "monitor"],
  ])("keeps native %s default profile labels", (connector_kind, profile) => {
    expect(targetOptionLabel({ connector_kind, ref: `${connector_kind}:3:7`, name: "My connector" })).toBe(`My connector / ${profile}`);
  });

  it.each(["unknown", "constructor", "toString", "__proto__"])("keeps unknown %s labels usable", (connector_kind) => {
    expect(targetOptionLabel({ connector_kind, ref: `${connector_kind}:3:7`, name: "Future", profile_label: "Reader" })).toBe(
      "Future / Reader",
    );
    expect(targetOptionLabel({ connector_kind, ref: `${connector_kind}:3:7` })).toBe(`${connector_kind}:3:7 / default`);
  });

  it("labels absent targets without reading a connector model", () => {
    expect(targetOptionLabel(null)).toBe("Unknown connector");
    expect(targetOptionLabel(undefined)).toBe("Unknown connector");
  });
});

describe("history outcome uncertainty", () => {
  it.each([{ output_truncated: true }, { output_json: '{"output_truncated":true}' }])(
    "warns about incomplete console output: %j",
    (flags) => {
      render(
        <HistoryDialog
          item={{ id: 44, connector_kind: "ssh", status: "completed", output_text: "last line", ...flags }}
          onClose={() => {}}
          onAttachLabel={async () => {}}
          onDetachLabel={async () => {}}
        />,
      );
      expect(screen.getByText(/Output truncated/)).toBeVisible();
    },
  );
  it("uses a visible warning status and persisted retry guidance", () => {
    const guidance = "Inspect the object metadata before submitting another mutation.";
    render(
      <>
        <StatusBadge status="outcome_unknown" />
        <HistoryDialog
          item={{
            id: 43,
            status: "outcome_unknown",
            activity_type: "action",
            action_name: "delete_object",
            target_name: "object-store",
            created_at: "2026-09-03T09:00:00Z",
            retry_policy_json: JSON.stringify({ class: "conditional", guidance }),
          }}
          onClose={() => {}}
          onAttachLabel={async () => {}}
          onDetachLabel={async () => {}}
        />
      </>,
    );

    expect(screen.getAllByText("outcome_unknown").length).toBeGreaterThan(0);
    expect(screen.getByText(/Remote outcome unknown/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(guidance))).toBeInTheDocument();
  });

  it("fails closed when persisted guidance cannot be decoded", () => {
    expect(retryPolicyGuidance({ retry_policy_json: "not-json" })).toMatch(/Inspect the target state/);
  });

  it("does not render non-text guidance from decoded JSON", () => {
    expect(retryPolicyGuidance({ retry_policy_json: JSON.stringify({ guidance: { command: "not-display-text" } }) })).toMatch(
      /Inspect the target state/,
    );
  });

  it("shows persisted retry guidance after a failed precondition", () => {
    const guidance = "Read fresh metadata and submit a new precondition.";
    render(
      <HistoryDialog
        item={{
          id: 44,
          status: "failed",
          activity_type: "action",
          action_name: "delete_object",
          target_name: "object-store",
          created_at: "2026-09-03T09:00:00Z",
          output_json: JSON.stringify({ code: "precondition_failed" }),
          retry_policy_json: JSON.stringify({ class: "conditional", guidance }),
        }}
        onClose={() => {}}
        onAttachLabel={async () => {}}
        onDetachLabel={async () => {}}
      />,
    );

    expect(screen.getByText(/Precondition failed/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(guidance))).toBeInTheDocument();
  });
});

it("allows history label suggestions to be selected with the keyboard", async () => {
  const user = userEvent.setup();
  const onAttachLabel = vi.fn().mockResolvedValue(null);
  render(
    <HistoryDialog
      item={{ id: 42, status: "completed", labels: [], target_name: "Test target", created_at: "2026-09-01T00:00:00Z" }}
      labels={[{ id: 1, name: "Investigate" }]}
      onClose={vi.fn()}
      onAttachLabel={onAttachLabel}
      onDetachLabel={vi.fn()}
    />,
  );

  const input = screen.getByRole("textbox", { name: "Add history label" });
  expect(fireEvent.submit(input.closest("form")!)).toBe(false);
  expect(onAttachLabel).not.toHaveBeenCalled();
  await user.click(input);
  await user.type(input, "Invest");
  await user.tab();
  expect(screen.getByText("Investigate").closest("button")).toHaveFocus();
  await user.keyboard("{Enter}");

  await waitFor(() => expect(onAttachLabel).toHaveBeenCalledWith(42, { name: "Investigate" }));
});

it("moves through history label suggestions with arrow keys and adds the selected label", async () => {
  const user = userEvent.setup();
  const onAttachLabel = vi.fn().mockResolvedValue(undefined);
  render(
    <HistoryDialog
      item={{ id: 52, status: "completed", labels: [], target_name: "Test target", created_at: "2026-09-01T00:00:00Z" }}
      labels={[
        { id: 1, name: "Investigate" },
        { id: 2, name: "Follow up" },
      ]}
      onClose={vi.fn()}
      onAttachLabel={onAttachLabel}
      onDetachLabel={vi.fn()}
    />,
  );
  const input = screen.getByRole("textbox", { name: "Add history label" });
  await user.click(input);
  await user.keyboard("{ArrowDown}{ArrowUp}{ArrowUp}{ArrowDown}{ArrowDown}{Enter}");
  await waitFor(() => expect(onAttachLabel).toHaveBeenCalledExactlyOnceWith(52, { name: "Follow up" }));
  expect(input).toHaveValue("");
  await user.tab();
  await user.tab({ shift: true });
  expect(screen.getByText("Investigate")).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.queryByText("Investigate")).not.toBeInTheDocument();
});

it("cancels pending history label timers when the dialog unmounts", () => {
  const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
  const { unmount } = render(
    <HistoryDialog
      item={{ id: 42, status: "completed", labels: [], target_name: "Test target", created_at: "2026-09-01T00:00:00Z" }}
      labels={[{ id: 1, name: "Investigate" }]}
      onClose={vi.fn()}
      onAttachLabel={vi.fn()}
      onDetachLabel={vi.fn()}
    />,
  );

  fireEvent.blur(screen.getByRole("textbox", { name: "Add history label" }));
  unmount();

  expect(clearTimeoutSpy).toHaveBeenCalled();
  clearTimeoutSpy.mockRestore();
});

it("streams completed transfer downloads from History", async () => {
  apiDownload.mockResolvedValueOnce({ saved: false, canceled: true, method: "picker" });
  render(
    <HistoryDialog
      item={{
        id: 45,
        status: "completed",
        activity_type: "file_transfer",
        action_name: "download",
        source_ref_id: 91,
        summary: "/var/log/app.log",
        target_name: "Test target",
        created_at: "2026-09-01T00:00:00Z",
      }}
      onClose={vi.fn()}
      onAttachLabel={vi.fn()}
      onDetachLabel={vi.fn()}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Save download" }));

  await waitFor(() =>
    expect(apiDownload).toHaveBeenCalledWith(
      "/api/file-transfers/91/download",
      "app.log",
      expect.objectContaining({
        picker: true,
        requireStreaming: true,
        signal: expect.any(AbortSignal),
      }),
    ),
  );
  expect(screen.queryByText(/downloaded|saved/i)).not.toBeInTheDocument();
});

it("aborts and ignores a stale History download when the selected item changes", async () => {
  let rejectFirst: (() => void) | undefined;
  apiDownload.mockImplementationOnce(
    (_path, _name, options) =>
      new Promise((_resolve, reject) => {
        rejectFirst = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        downloadSignal(options).addEventListener("abort", rejectFirst, { once: true });
      }),
  );
  const first = {
    id: 45,
    status: "completed",
    activity_type: "file_transfer",
    action_name: "download",
    source_ref_id: 91,
    summary: "/var/log/first.log",
    target_name: "Test target",
    created_at: "2026-09-01T00:00:00Z",
  } satisfies NonNullable<ComponentProps<typeof HistoryDialog>["item"]>;
  const { rerender } = render(<HistoryDialog item={first} onClose={vi.fn()} onAttachLabel={vi.fn()} onDetachLabel={vi.fn()} />);
  await userEvent.click(screen.getByRole("button", { name: "Save download" }));
  const signal = downloadSignal(apiDownload.mock.calls.at(-1)?.[2]);

  rerender(
    <HistoryDialog
      item={{ ...first, id: 46, source_ref_id: 92, summary: "/var/log/second.log" }}
      onClose={vi.fn()}
      onAttachLabel={vi.fn()}
      onDetachLabel={vi.fn()}
    />,
  );

  await waitFor(() => expect(signal.aborted).toBe(true));
  expect(rejectFirst).toBeTypeOf("function");
  expect(screen.queryByText("aborted")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save download" })).toBeEnabled();
});

it("surfaces a current History download failure and allows another attempt", async () => {
  apiDownload.mockRejectedValueOnce(new Error("stream failed"));
  render(
    <HistoryDialog
      item={{
        id: 47,
        status: "completed",
        activity_type: "file_transfer",
        action_name: "download",
        source_ref_id: 93,
        summary: "/var/log/failed.log",
        target_name: "Test target",
        created_at: "2026-09-01T00:00:00Z",
      }}
      onClose={vi.fn()}
      onAttachLabel={vi.fn()}
      onDetachLabel={vi.fn()}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Save download" }));

  expect(await screen.findByText("stream failed")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save download" })).toBeEnabled();
});

it("keeps label and download busy states independent", async () => {
  const label = deferred();
  const download = deferred<Awaited<ReturnType<typeof realDownload>>>();
  apiDownload.mockReturnValueOnce(download.promise);
  render(
    <HistoryDialog
      item={{
        id: 48,
        status: "completed",
        activity_type: "file_transfer",
        action_name: "download",
        source_ref_id: 94,
        summary: "/var/log/overlap.log",
        labels: [],
        target_name: "Test target",
        created_at: "2026-09-01T00:00:00Z",
      }}
      onClose={vi.fn()}
      onAttachLabel={() => label.promise}
      onDetachLabel={vi.fn()}
    />,
  );

  const input = screen.getByRole("textbox", { name: "Add history label" });
  fireEvent.change(input, { target: { value: "Investigate" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Save download" }));
  await download.resolve({ saved: true, method: "picker" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Save download" })).toBeEnabled());
  expect(input).toBeDisabled();

  label.resolve();
  await waitFor(() => expect(input).toBeEnabled());
});

it("does not let a retired label completion change the replacement item", async () => {
  const firstAttach = deferred();
  const secondAttach = deferred();
  const onAttachLabel = vi.fn().mockReturnValueOnce(firstAttach.promise).mockReturnValueOnce(secondAttach.promise);
  const base = {
    status: "completed",
    labels: [],
    target_name: "Test target",
    created_at: "2026-09-01T00:00:00Z",
  } satisfies Omit<NonNullable<ComponentProps<typeof HistoryDialog>["item"]>, "id">;
  const view = render(<HistoryDialog item={{ ...base, id: 49 }} onClose={vi.fn()} onAttachLabel={onAttachLabel} onDetachLabel={vi.fn()} />);

  let input = screen.getByRole("textbox", { name: "Add history label" });
  fireEvent.change(input, { target: { value: "First" } });
  fireEvent.keyDown(input, { key: "Enter" });
  view.rerender(<HistoryDialog item={{ ...base, id: 50 }} onClose={vi.fn()} onAttachLabel={onAttachLabel} onDetachLabel={vi.fn()} />);
  input = screen.getByRole("textbox", { name: "Add history label" });
  fireEvent.change(input, { target: { value: "Second" } });
  fireEvent.keyDown(input, { key: "Enter" });

  firstAttach.reject(new Error("retired label failed"));
  await Promise.resolve();
  expect(screen.queryByText("retired label failed")).not.toBeInTheDocument();
  expect(input).toBeDisabled();

  secondAttach.resolve();
  await waitFor(() => expect(input).toBeEnabled());
});

it("keeps reopened label suggestions visible and closes them after the next blur delay", async () => {
  render(
    <HistoryDialog
      item={{ id: 42, status: "completed", labels: [], target_name: "Test target", created_at: "2026-09-01T00:00:00Z" }}
      labels={[{ id: 1, name: "Investigate" }]}
      onClose={vi.fn()}
      onAttachLabel={vi.fn()}
      onDetachLabel={vi.fn()}
    />,
  );

  const input = screen.getByRole("textbox", { name: "Add history label" });
  fireEvent.focus(input);
  fireEvent.blur(input);
  fireEvent.focus(input);
  await new Promise((resolve) => window.setTimeout(resolve, 150));
  expect(screen.getByText("Investigate")).toBeInTheDocument();

  fireEvent.blur(input);
  await waitFor(() => expect(screen.queryByText("Investigate")).not.toBeInTheDocument());
});

it("rejects duplicate labels and surfaces failed attach and detach operations", async () => {
  const onAttachLabel = vi.fn().mockRejectedValue(new Error("attach failed"));
  const onDetachLabel = vi.fn().mockRejectedValue(new Error("detach failed"));
  render(
    <HistoryDialog
      item={{
        id: 42,
        status: "completed",
        labels: [{ id: 1, name: "Investigate" }],
        target_name: "Test target",
        created_at: "2026-09-01T00:00:00Z",
      }}
      labels={[{ id: 1, name: "Investigate" }]}
      onClose={vi.fn()}
      onAttachLabel={onAttachLabel}
      onDetachLabel={onDetachLabel}
    />,
  );

  const input = screen.getByRole("textbox", { name: "Add history label" });
  fireEvent.change(input, { target: { value: "Investigate" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input).toHaveValue("");
  expect(onAttachLabel).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { value: "Follow up" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(screen.getByText("attach failed")).toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: "Remove Investigate label" }));
  await waitFor(() => expect(screen.getByText("detach failed")).toBeInTheDocument());
});
