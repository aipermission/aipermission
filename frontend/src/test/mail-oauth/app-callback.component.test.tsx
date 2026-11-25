import { Suspense } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { captureConnectorBrowserCallback } from "../../connectors/templates/browser-callback-registry";

afterEach(() => window.history.replaceState({}, "", "/"));

it("renders the connector-owned callback after synchronous code scrubbing", async () => {
  window.history.replaceState({}, "", "/mail/oauth/callback?code=private-code&state=" + "s".repeat(43));
  const View = captureConnectorBrowserCallback();
  expect(View).not.toBeNull();
  expect(window.location.search).toBe("");
  render(<Suspense fallback="Loading">{View ? <View ready={false} unavailable /> : null}</Suspense>);
  expect(await screen.findByText(/original database session/)).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("private-code");
});
