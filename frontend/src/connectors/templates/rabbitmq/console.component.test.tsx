import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { apiGet } from "../../../lib/api";
import { connectorActionFixture } from "../../../test/connector-action-fixtures";
import { gatewayTargetFixture } from "../../../test/connector-inventory-fixtures";
import { consoleWorkspaceFixture } from "../../../test/console-workspace-fixtures";
import { mutationTestWorkspace, setupMutationRetryStorage } from "../../../test/connector-mutation-test-state";
import { runGuardedConnectorAction } from "../_shared/action-runner";
import { RabbitMQConnectorConsoleTemplate } from "./console";

setupMutationRetryStorage();
vi.mock("../../../lib/api", () => ({ apiGet: vi.fn(), currentWorkspaceBinding: () => mutationTestWorkspace }));
vi.mock("../_shared/action-runner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_shared/action-runner")>()),
  runGuardedConnectorAction: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(apiGet).mockReset().mockResolvedValue([]);
  vi.mocked(runGuardedConnectorAction)
    .mockReset()
    .mockImplementation(async ({ actionName, input, targetRef }) =>
      connectorActionFixture({
        target_ref: targetRef,
        connector_kind: "rabbitmq",
        action_name: actionName,
        retry_policy: { class: actionName === "publish_message" ? "non_idempotent" : "read_only", guidance: "Inspect before retrying." },
        output:
          actionName === "list_queues"
            ? { queues: [{ name: "jobs", vhost: input?.vhost }], truncated: false, scan_limit_reached: false }
            : { routed: true },
      }),
    );
});

it("shows the default management endpoint without dispatching actions before a session starts", () => {
  const props = consoleWorkspaceFixture({
    target: gatewayTargetFixture({ connector_kind: "rabbitmq", ref: "rabbitmq:1:1", config: { host: "queue.test" } }),
    session: null,
  });
  render(<RabbitMQConnectorConsoleTemplate {...props} />);
  expect(screen.getByText("No active RabbitMQ session")).toBeVisible();
  expect(screen.getByText('http://queue.test:15672 · vhost "/"')).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Start RabbitMQ session" }));
  expect(props.onNewStructuredSession).toHaveBeenCalledOnce();
  expect(runGuardedConnectorAction).not.toHaveBeenCalled();
});

it("keeps the applied endpoint and draft until a vhost edit is applied and a new route is chosen", async () => {
  const user = userEvent.setup();
  const props = consoleWorkspaceFixture({
    target: gatewayTargetFixture({
      connector_kind: "rabbitmq",
      ref: "rabbitmq:1:1",
      config: { host: "queue.test", scheme: "https", port: 15671, vhost: "/" },
    }),
    session: { active: true, startedAt: "console-session" },
  });
  render(<RabbitMQConnectorConsoleTemplate {...props} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Publish" }));
  const chooseRoute = async () => {
    await user.click(screen.getByRole("combobox", { name: "Search queue routing keys" }));
    await user.click(screen.getByRole("option", { name: /"jobs"/ }));
  };
  await chooseRoute();
  fireEvent.change(screen.getByRole("textbox", { name: "Publish payload" }), { target: { value: "Retained draft" } });
  const properties = ' {"headers":{"id":9007199254740993,"fraction":0.12345678901234567891}} ';
  fireEvent.change(screen.getByRole("textbox", { name: "Publish properties JSON" }), { target: { value: properties } });
  const vhost = screen.getByPlaceholderText("vhost");
  const submit = screen.getByRole("button", { name: "Publish message" });
  vi.mocked(runGuardedConnectorAction).mockClear();
  fireEvent.change(vhost, { target: { value: " tenant " } });
  expect(screen.getByText('https://queue.test:15671 · vhost "/"')).toBeVisible();
  expect(screen.getByText(/Applied vhost:/)).toHaveTextContent('Applied vhost: "/". Apply or revert the edited vhost before publishing.');
  expect(submit).toBeDisabled();
  fireEvent.submit(submit.closest("form")!);
  expect(runGuardedConnectorAction).not.toHaveBeenCalled();
  fireEvent.change(vhost, { target: { value: "/" } });
  expect(submit).toBeEnabled();
  expect(screen.getByText(/Applied vhost:/)).toHaveTextContent("This creates a new RabbitMQ message.");
  fireEvent.change(vhost, { target: { value: " tenant " } });
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText('https://queue.test:15671 · vhost "\\u0020tenant\\u0020"')).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Search queue routing keys" })).toHaveValue("");
  expect(screen.getByRole("textbox", { name: "Publish payload" })).toHaveValue("Retained draft");
  expect(submit).toBeDisabled();
  await chooseRoute();
  expect(submit).toBeEnabled();
  await user.click(submit);
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Publish payload" })).toHaveValue(""));
  expect(runGuardedConnectorAction).toHaveBeenCalledWith(
    expect.objectContaining({
      actionName: "publish_message",
      input: {
        vhost: " tenant ",
        exchange: "amq.default",
        routing_key: "jobs",
        payload: "Retained draft",
        payload_encoding: "string",
        properties,
      },
    }),
  );
});
