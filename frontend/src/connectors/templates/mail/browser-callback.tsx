import { lazy } from "react";
import { captureMailOAuthCallback } from "./oauth/callback-state";
import { mailOAuthCallbackPath } from "./oauth/contracts";
import type { BrowserCallbackRegistration, BrowserCallbackView } from "../_shared/browser-callback-contract";

const CallbackPage = lazy(() => import("./oauth/callback").then((module) => ({ default: module.MailOAuthCallbackPage })));

export const browserCallback: BrowserCallbackRegistration = {
  path: mailOAuthCallbackPath,
  capture() {
    const callback = captureMailOAuthCallback();
    if (!callback) return null;
    const View: BrowserCallbackView = (props) => <CallbackPage {...props} callback={callback} />;
    return View;
  },
};
