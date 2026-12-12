import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { defaultUploadDialog } from "./dialogs";
import { useS3Upload } from "./use-s3-upload";

function deferred() {
  let resolve!: (_value: object | null) => void;
  const promise = new Promise<object | null>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderTextUpload(runAction = vi.fn().mockResolvedValue({ output: {} })) {
  const refreshObjects = vi.fn().mockResolvedValue([]);
  const readObjectMetadata = vi.fn().mockResolvedValue(null);
  const setState = vi.fn();
  const hook = renderHook(
    ({ scopeKey, active }) => useS3Upload({ scopeKey, active, prefix: "", runAction, refreshObjects, readObjectMetadata, setState }),
    { initialProps: { scopeKey: "s3:1:1:now", active: true } },
  );
  act(() =>
    hook.result.current.setUploadDialog({
      ...defaultUploadDialog,
      open: true,
      mode: "text",
      textKey: "notes/readme.txt",
      textContent: "hello",
      textContentType: "",
    }),
  );
  return { ...hook, runAction, refreshObjects, readObjectMetadata, setState };
}

it.each([
  { overwrite: false, overwritten: false },
  { overwrite: true, overwritten: null },
  { overwrite: true, overwritten: true },
])("keeps overwrite permission separate from prior existence: %j", async ({ overwrite, overwritten }) => {
  const upload = renderTextUpload(vi.fn().mockResolvedValue({ output: { overwrite_allowed: overwrite, overwritten } }));
  act(() => upload.result.current.setUploadDialog((current) => ({ ...current, overwrite })));

  await act(async () => upload.result.current.uploadObjects({ preventDefault: vi.fn() }));

  expect(upload.runAction).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      actionName: "upload_object",
      input: { key: "notes/readme.txt", content_text: "hello", content_type: "text/plain", overwrite },
    }),
  );
  expect(upload.refreshObjects).toHaveBeenCalledExactlyOnceWith({ reset: true });
  expect(upload.readObjectMetadata).toHaveBeenCalledExactlyOnceWith("notes/readme.txt");
  expect(upload.setState).toHaveBeenCalledExactlyOnceWith({ state: "idle", error: "", message: "Uploaded 1 object(s)." });
  expect(upload.result.current.uploadDialog).toEqual(defaultUploadDialog);
});

it("retains the text draft after pending approval and prevents closing or resubmitting an in-flight upload", async () => {
  const pending = deferred();
  const upload = renderTextUpload(vi.fn().mockReturnValue(pending.promise));
  let submitted!: Promise<void>;
  act(() => {
    submitted = upload.result.current.uploadObjects({ preventDefault: vi.fn() });
  });
  expect(upload.result.current.uploadDialog.pending).toBe(true);
  act(() => upload.result.current.closeUploadDialog());
  await act(async () => upload.result.current.uploadObjects({ preventDefault: vi.fn() }));
  expect(upload.result.current.uploadDialog.open).toBe(true);
  expect(upload.runAction).toHaveBeenCalledOnce();

  await act(async () => {
    pending.resolve(null);
    await submitted;
  });
  expect(upload.result.current.uploadDialog).toMatchObject({
    open: true,
    pending: false,
    textKey: "notes/readme.txt",
    textContent: "hello",
  });
  expect(upload.refreshObjects).not.toHaveBeenCalled();
  expect(upload.readObjectMetadata).not.toHaveBeenCalled();
  expect(upload.setState).not.toHaveBeenCalled();
});

it.each(["refresh", "metadata"])("does not publish an upload completion after its scope changes during %s", async (stage) => {
  const pending = deferred();
  const upload = renderTextUpload();
  if (stage === "refresh") upload.refreshObjects.mockReturnValueOnce(pending.promise);
  else upload.readObjectMetadata.mockReturnValueOnce(pending.promise);
  let submitted!: Promise<void>;
  await act(async () => {
    submitted = upload.result.current.uploadObjects({ preventDefault: vi.fn() });
  });
  expect(upload.refreshObjects).toHaveBeenCalledOnce();
  expect(upload.readObjectMetadata).toHaveBeenCalledTimes(stage === "refresh" ? 0 : 1);

  upload.rerender({ scopeKey: "s3:2:2:now", active: true });
  await act(async () => {
    pending.resolve(null);
    await submitted;
  });

  expect(upload.result.current.uploadDialog).toEqual(defaultUploadDialog);
  expect(upload.readObjectMetadata).toHaveBeenCalledTimes(stage === "refresh" ? 0 : 1);
  expect(upload.setState).not.toHaveBeenCalled();
});
