import { expect, it } from "vitest";
import { historyEntryFixture } from "../../test/history-fixtures";
import { historyEntryResponse, historyLabelsResponse, historyPageResponse, historyTargetsResponse } from "./history-resource-contract";

const target = { ref: "runtime:5", connector_kind: "fixture", runtime_id: 5, target_name: "Former target", last_seen_at: "2026-09-26" };

it("preserves a complete history entry and verifies detail identity", () => {
  const entry = historyEntryFixture({ id: 4, output_json: "{}", labels: [{ id: 2, name: "Review", color: "#ffffff" }] });
  expect(historyEntryResponse(entry, 4)).toEqual(entry);
  expect(() => historyEntryResponse(entry, 5)).toThrow("Invalid history");
});
it.each([
  { id: "1" },
  { status: "future" },
  { bytes_done: -1 },
  { input_json: {} },
  { labels: [{ id: 2, name: "Review" }] },
  { target_id: 0 },
  { approval_required: "true" },
  { summary: null },
  { tracking_reason: {} },
  { output_truncated: "true" },
  { exit_code: "0" },
  { exit_code: 0.5 },
  { exit_code: Infinity },
])("rejects malformed history metadata %j", (invalid) => {
  expect(() => historyEntryResponse({ ...historyEntryFixture(), ...invalid })).toThrow("Invalid history");
});
it("validates cursor pages with and without exact totals", () => {
  const page = { items: [historyEntryFixture()], limit: 50, has_more: true, next_cursor: "next" };
  expect(historyPageResponse(page)).toEqual(page);
  expect(historyPageResponse({ ...page, total: 5 }).total).toBe(5);
  expect(() => historyPageResponse({ ...page, next_cursor: undefined })).toThrow("Invalid history");
  expect(() => historyPageResponse({ ...page, total: -1 })).toThrow("Invalid history");
  expect(() => historyPageResponse({ ...page, has_more: false })).toThrow("Invalid history");
});
it("validates labels and history facets independently of live connector availability", () => {
  expect(historyTargetsResponse({ items: [target] })).toEqual([target]);
  expect(() => historyTargetsResponse({ items: [{ ...target, runtime_id: "5" }] })).toThrow("Invalid history");
  expect(historyLabelsResponse([])).toEqual([]);
  expect(() => historyLabelsResponse(null)).toThrow("Invalid history");
});

it.each([true, false])("preserves output truncation %s, tracking diagnostics and observed exit status", (output_truncated) => {
  const entry = historyEntryFixture({ output_truncated, tracking_reason: "retained output limit", exit_code: -1, output_text: "tail" });
  expect(historyEntryResponse(entry, entry.id)).toEqual(entry);
  expect(historyEntryResponse({ ...entry, exit_code: 0 }).exit_code).toBe(0);
});

it.each([null, [], "history"].map((value) => ({ value })))("rejects non-record detail and facet envelopes $value", ({ value }) => {
  expect(() => historyEntryResponse(value)).toThrow("Invalid history");
  expect(() => historyTargetsResponse(value)).toThrow("Invalid history");
});

it.each([
  { items: null },
  { items: [{ ...target, target_name: 5 }] },
  { items: [{ ...target, project_name: 5 }] },
  { items: [{ ...target, profile_label: [] }] },
])("rejects malformed archived-target facets %j", (value) => {
  expect(() => historyTargetsResponse(value)).toThrow("Invalid history");
});

it("preserves archived target/profile identity and display metadata without consulting live inventory", () => {
  const archived = {
    ...target,
    target_id: 7,
    profile_id: 9,
    project_id: 2,
    project_name: "Archived project",
    profile_label: "Former profile",
  };
  expect(historyTargetsResponse({ items: [archived] })).toEqual([archived]);
});
