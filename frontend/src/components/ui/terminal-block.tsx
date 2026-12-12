import { Notice } from "./notice";
import { cn } from "../../lib/utils";
import { forwardRef, type ComponentPropsWithRef } from "react";

type Props = ComponentPropsWithRef<"pre"> & { surface?: "dark" | "log" };

export const TerminalBlock = forwardRef<HTMLPreElement, Props>(function TerminalBlock(
  { children, className, surface = "dark", ...props },
  ref,
) {
  return (
    <pre
      ref={ref}
      className={cn(
        "terminal-text min-h-0 overflow-auto whitespace-pre-wrap break-words rounded-md p-4",
        surface === "log" ? "terminal-log-surface" : "terminal-output-surface",
        className,
      )}
      {...props}
    >
      {children}
    </pre>
  );
});

export function OutputTruncatedNotice() {
  return <Notice tone="warn">Output truncated. Only the retained part of the command output is shown.</Notice>;
}
