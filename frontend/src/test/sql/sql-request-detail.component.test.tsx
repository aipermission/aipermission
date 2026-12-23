import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { connectorConsoleTheme } from "../../connectors/templates/_shared/console-theme";
import { normalizeSQLConsoleConfig } from "../../connectors/templates/_shared/sql-console-config";
import { SQLRequestDetail } from "../../connectors/templates/_shared/sql-request-detail";
import { useSQLConsole } from "../../connectors/templates/_shared/use-sql-console";
import type { SQLConsoleController } from "../../connectors/templates/_shared/use-sql-console";
import { executionApproval, executionProps, setupSQLExecutionTransport } from "./execution-test-state";

setupSQLExecutionTransport();

function detail(overrides: Partial<SQLConsoleController> = {}) {
  const { result } = renderHook(() => useSQLConsole({ ...executionProps, session: null }));
  const controller = { ...result.current, ...overrides };
  return render(<SQLRequestDetail controller={controller} styles={connectorConsoleTheme("dark")} theme="dark" />);
}

it.each([false, true])("distinguishes no selection from an absent selected request with result view %s", (resultView) => {
  const { unmount } = detail({ resultView });
  expect(screen.getByText(/Select a session request to inspect input and output/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Load SQL" })).not.toBeInTheDocument();
  unmount();
  detail({ selectedID: 81, resultView });
  expect(screen.getByText("Request #81 is not in the current list. Check History for its result.")).toBeVisible();
  expect(screen.queryByText("Input")).not.toBeInTheDocument();
});

it.each([undefined, null])("keeps raw display text when the structured output is %s", (output) => {
  detail({
    selected: executionApproval({ input: undefined, output, display_text: "Saved result text", reason: "", error: "Query failed" }),
    selectedSQL: "",
  });
  expect(screen.getByText("Saved result text")).toBeVisible();
  expect(screen.getByText("{}")).toBeVisible();
  expect(screen.getByText("Query failed")).toBeVisible();
  expect(screen.queryByText(/Reason:/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Load SQL" })).not.toBeInTheDocument();
});

it("renders explicit empty input and output when neither structured output nor display text is present", () => {
  detail({ selected: executionApproval({ input: undefined, output: undefined, display_text: undefined }) });
  expect(screen.getByText("Input")).toBeVisible();
  expect(screen.getByText("Output")).toBeVisible();
  expect(screen.getAllByText("{}")).toHaveLength(2);
});

it.each([
  { output: { columns: ["id"], rows: [{ id: 42 }] }, display_text: "not the result", visible: "42" },
  { output: undefined, display_text: "Saved rows", visible: "Saved rows" },
  { output: undefined, display_text: undefined, visible: "{}" },
  { output: 0, display_text: "not the result", visible: "0" },
])("uses the exact read result or its explicit fallback: $visible", ({ output, display_text, visible }) => {
  detail({ selected: executionApproval({ action_name: "query_readonly", output, display_text }), resultView: true });
  expect(screen.getByText("Rows")).toBeVisible();
  expect(screen.getByText(visible)).toBeVisible();
  expect(screen.queryByText("not the result")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Execution summary")).not.toBeInTheDocument();
});

it.each(["structured", "display text", "missing"] as const)(
  "renders execution results from %s without switching to query rows",
  (source) => {
    const output = { row_count: 1, result_set_count: 0, completed_batches: 1, result_sets: [] };
    detail({
      selected: executionApproval({
        output: source === "structured" ? output : undefined,
        display_text: source === "display text" ? JSON.stringify(output) : undefined,
      }),
      resultView: true,
    });
    expect(screen.getByLabelText("Execution summary")).toBeVisible();
    expect(screen.getByText(source === "missing" ? "- rows returned" : "1 row returned")).toBeVisible();
    expect(screen.getByText("Execution")).toBeVisible();
    expect(screen.queryByText("Rows")).not.toBeInTheDocument();
  },
);

it("does not infer execution presentation without a configured execution action", () => {
  detail({
    connector: normalizeSQLConsoleConfig({}),
    selected: executionApproval({ output: { columns: ["id"], rows: [{ id: 42 }] } }),
    resultView: true,
  });
  expect(screen.getByText("Rows")).toBeVisible();
  expect(screen.getByText("42")).toBeVisible();
  expect(screen.queryByLabelText("Execution summary")).not.toBeInTheDocument();
});

it("keeps SQL loading and the result toggle bound to the selected request", async () => {
  const user = userEvent.setup();
  const loadSQL = vi.fn();
  const setResultView = vi.fn();
  detail({
    selected: executionApproval({ input: { sql: "SELECT 42" }, reason: "Inspect the selected request" }),
    selectedSQL: "SELECT 42",
    loadSQL,
    setResultView,
  });
  expect(screen.getByText("Reason: Inspect the selected request")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Load SQL" }));
  expect(loadSQL).toHaveBeenCalledExactlyOnceWith("SELECT 42");
  await user.click(screen.getByRole("switch", { name: "Result View" }));
  expect(setResultView).toHaveBeenCalledExactlyOnceWith(true);
});
