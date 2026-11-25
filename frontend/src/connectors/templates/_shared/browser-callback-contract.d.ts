import type { ComponentType } from "react";

export type BrowserCallbackView = ComponentType<{ ready: boolean; unavailable: boolean }>;
export type BrowserCallbackRegistration = { path: string; capture: () => BrowserCallbackView | null };
