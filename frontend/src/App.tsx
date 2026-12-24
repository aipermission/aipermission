import { lazy, Suspense, useState } from "react";
import { captureConnectorBrowserCallback } from "./connectors/templates/browser-callback-registry";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { useUnlockStatus } from "./lib/use-unlock-status.ts";
import { useTheme } from "./lib/theme";
import { Notice } from "./components/ui/notice";
import { Shell } from "./components/app-shell";
import { DashboardPage } from "./pages/dashboard";
import { CredentialsPage } from "./pages/credentials";
import { SecurityPage } from "./pages/security";
import { HistoryPage } from "./pages/history";
import { AuditLogsPage } from "./pages/audit-logs";
import { TokensPage } from "./pages/tokens";
import { ConnectorsPage } from "./pages/connectors";
import { ProjectsPage } from "./pages/projects";
import { UnlockPage, UnlockShell } from "./pages/unlock";

const ConsolePage = lazy(() => import("./pages/console").then((module) => ({ default: module.ConsolePage })));
const MCPSetupPage = lazy(() => import("./pages/mcp-setup").then((module) => ({ default: module.MCPSetupPage })));
const VaultPage = lazy(() => import("./pages/vault").then((module) => ({ default: module.VaultPage })));
const SettingsPage = lazy(() =>
  import("./pages/settings").then((module) => ({ default: module.SettingsPage })).catch(() => ({ default: SettingsUnavailable })),
);

function SettingsUnavailable() {
  return (
    <Notice tone="bad">
      <p>Unable to load settings.</p>
      <a href="/settings" className="mt-2 inline-block underline">
        Reload settings
      </a>
    </Notice>
  );
}

export default function App() {
  const [BrowserCallback] = useState(captureConnectorBrowserCallback);
  const { theme, setTheme } = useTheme();
  const { unlock, loadUnlockStatus } = useUnlockStatus();
  if (BrowserCallback)
    return (
      <Suspense fallback={<UnlockShell title="Completing mailbox authorization..." />}>
        <BrowserCallback
          ready={unlock.state === "ready" && unlock.data?.state === "unlocked"}
          unavailable={unlock.state === "error" || (unlock.state === "ready" && unlock.data?.state !== "unlocked")}
        />
      </Suspense>
    );
  if (unlock.state === "loading") {
    return <UnlockShell title="Checking encrypted database..." />;
  }

  if (unlock.state === "error") {
    return (
      <UnlockShell title="Gateway unavailable">
        <Notice tone="bad">{unlock.error}</Notice>
      </UnlockShell>
    );
  }

  if (unlock.data?.state !== "unlocked") {
    return <UnlockPage status={unlock.data} onUnlocked={loadUnlockStatus} />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell theme={theme} setTheme={setTheme} />}>
          <Route index element={<DashboardPage />} />
          <Route path="/credentials" element={<CredentialsPage />} />
          <Route path="/servers" element={<Navigate to="/connectors" replace />} />
          <Route path="/connectors" element={<ConnectorsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route
            path="/vault"
            element={
              <Suspense fallback={<Notice>Loading vault...</Notice>}>
                <VaultPage />
              </Suspense>
            }
          />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/audit-logs" element={<AuditLogsPage />} />
          <Route path="/tokens" element={<TokensPage />} />
          <Route
            path="/console"
            element={
              <Suspense fallback={<Notice>Loading console...</Notice>}>
                <ConsolePage />
              </Suspense>
            }
          />
          <Route path="/security" element={<SecurityPage />} />
          <Route
            path="/settings"
            element={
              <Suspense fallback={<Notice>Loading settings...</Notice>}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route path="/backup" element={<Navigate to="/settings" replace />} />
          <Route
            path="/mcp-setup"
            element={
              <Suspense fallback={<Notice>Loading MCP setup...</Notice>}>
                <MCPSetupPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
