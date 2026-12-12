import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost } from "../../../lib/api";
import { connectorActionFixture, connectorActionRequest } from "../../../test/connector-action-fixtures";
import { gatewayTargetFixture } from "../../../test/connector-inventory-fixtures";
import { consoleWorkspaceFixture } from "../../../test/console-workspace-fixtures";
import { mutationTestWorkspace, setupMutationRetryStorage } from "../../../test/connector-mutation-test-state";
import { KafkaConnectorConsoleTemplate } from "./console";

setupMutationRetryStorage();
vi.mock("../../../lib/api", () => ({
  apiPost: vi.fn(),
  apiGet: vi.fn(async () => []),
  currentWorkspaceBinding: () => mutationTestWorkspace,
}));

const target = gatewayTargetFixture({
  connector_kind: "kafka",
  ref: "kafka:3:11",
  config: { server_family: "redpanda", bootstrap_brokers: "broker.example:9093" },
});

beforeEach(() => {
  vi.mocked(apiPost)
    .mockReset()
    .mockImplementation(async (_path, payload) => {
      const { action_name, target_ref } = connectorActionRequest(payload);
      const output =
        action_name === "list_topics"
          ? { topics: [{ name: "events", partition_count: 1 }] }
          : action_name === "describe_topic"
            ? { name: "events", partitions: [{ partition: 0 }] }
            : { acknowledged: true };
      return connectorActionFixture({ connector_kind: "kafka", target_ref, action_name, output });
    });
});

it("starts a structured Kafka session without issuing reads while inactive", () => {
  const props = consoleWorkspaceFixture({ target });
  render(<KafkaConnectorConsoleTemplate {...props} />);
  expect(screen.getByText("No active Redpanda session")).toBeVisible();
  expect(apiPost).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "New session" }));
  expect(props.onNewStructuredSession).toHaveBeenCalledOnce();
});

it("submits the selected topic draft through the real console and closes only after completion", async () => {
  const props = consoleWorkspaceFixture({ target, session: { active: true, startedAt: "2026-09-26" } });
  render(<KafkaConnectorConsoleTemplate {...props} />);
  fireEvent.click(await screen.findByRole("button", { name: /events/ }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  fireEvent.change(screen.getByLabelText("Value"), { target: { value: "operator-approved payload" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish message" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const writes = vi.mocked(apiPost).mock.calls.filter(([, payload]) => connectorActionRequest(payload).action_name === "publish_message");
  expect(writes).toHaveLength(1);
  expect(writes[0][1]).toMatchObject({
    target_ref: target.ref,
    input: { topic: "events", partition: 0, value: "operator-approved payload" },
  });
  expect(screen.getByText("broker.example:9093")).toBeVisible();
});
