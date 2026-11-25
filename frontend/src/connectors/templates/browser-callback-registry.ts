import { supportedConnectorKinds } from "./catalog";
import type { BrowserCallbackRegistration } from "./_shared/browser-callback-contract";

const modules = import.meta.glob<BrowserCallbackRegistration>("./*/browser-callback.tsx", { eager: true, import: "browserCallback" });
const callbacks = Object.entries(modules).map(([path, registration]) => {
  const kind = path.split("/")[1];
  if (
    !supportedConnectorKinds.includes(kind) ||
    registration.path !== `/${kind}/oauth/callback` ||
    typeof registration.capture !== "function"
  )
    throw new Error(`Invalid connector browser callback registration: ${kind}`);
  return registration;
});

export function captureConnectorBrowserCallback() {
  return callbacks.find((callback) => callback.path === window.location.pathname)?.capture() || null;
}
