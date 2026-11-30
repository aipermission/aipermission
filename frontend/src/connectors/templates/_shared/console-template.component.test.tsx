import { expect, expectTypeOf, it } from "vitest";
import { capturedConsoleSlots, defineConsoleTemplate } from "./console-template";

it("preserves native inference while exposing only shared console slots", () => {
  const Console = () => null;
  const ToolbarActions = () => null;
  const Form = (_props: { username: string }) => null;
  const native = defineConsoleTemplate({ Console, ToolbarActions, Form, model: { emptyForm: () => ({ username: "" }) } });
  expectTypeOf(native.Form).parameter(0).toEqualTypeOf<{ username: string }>();
  expectTypeOf(native.model.emptyForm).returns.toEqualTypeOf<{ username: string }>();
  expect(native.Form).toBe(Form);
  expect(Object.isFrozen(native)).toBe(true);
  const slots = capturedConsoleSlots(native);
  expect(slots).toEqual({ Console, ToolbarActions });
  expect(Object.isFrozen(slots)).toBe(true);
  expect(slots).not.toHaveProperty("Form");
  expect(slots).not.toHaveProperty("model");
});

it("does not accept copies or structural lookalikes as captured slots", () => {
  const native = defineConsoleTemplate({ Console: () => null });
  expect(capturedConsoleSlots(native)).not.toHaveProperty("ToolbarActions");
  for (const value of [null, undefined, {}, [], () => {}, { ...native }]) expect(capturedConsoleSlots(value)).toBeNull();
});

it("captures approval presentation callbacks independently of mutable native exports", () => {
  const Preview = () => null;
  const canApprove = () => false;
  const presentation = { kind: "example", Preview, canApprove };
  const template = defineConsoleTemplate({ Console: () => null, ApprovalPresentation: presentation });
  presentation.kind = "other";
  presentation.canApprove = () => true;
  const captured = capturedConsoleSlots(template)?.ApprovalPresentation;
  expect(captured).toEqual({ kind: "example", Preview, canApprove });
  expect(Object.isFrozen(captured)).toBe(true);
});
