import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, vi, expect } from "vitest";
import { S3UploadDialog } from "./dialogs";
import { useS3Upload } from "./use-s3-upload";
import { connectorActionFixture } from "../../../test/connector-action-fixtures";

it("freezes the submitted queue and leaves only uncompleted files for retry", async () => {
  const user = userEvent.setup();
  let fail!: () => void;
  const runAction = vi
    .fn()
    .mockResolvedValue(connectorActionFixture())
    .mockResolvedValueOnce(connectorActionFixture())
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error("Upload interrupted"));
        }),
    );
  function Upload() {
    const upload = useS3Upload({
      scopeKey: "test",
      prefix: "",
      active: true,
      runAction,
      refreshObjects: vi.fn(),
      readObjectMetadata: vi.fn(),
      setState: vi.fn(),
    });
    return (
      <>
        <button onClick={upload.openUploadDialog}>Open</button>
        <S3UploadDialog
          theme="dark"
          inputClass=""
          borderClass=""
          mutedClass=""
          subtlePanelClass=""
          value={upload.uploadDialog}
          onChange={upload.setUploadDialog}
          onClose={upload.closeUploadDialog}
          onFiles={upload.addUploadFiles}
          onRemoveFile={upload.removeUploadFile}
          onUpdateFile={upload.updateUploadFile}
          onSubmit={upload.uploadObjects}
        />
      </>
    );
  }
  render(<Upload />);
  await user.click(screen.getByText("Open"));
  await user.upload(screen.getByLabelText("Add files"), [new File(["a"], "a.txt"), new File(["b"], "b.txt")]);
  await user.click(screen.getByRole("button", { name: /Upload 2 object/ }));
  await waitFor(() => expect(runAction).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText("Object prefix")).toBeDisabled();
  expect(screen.getByLabelText("Add files")).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  fail();
  expect(await screen.findByText("Upload interrupted")).toBeVisible();
  expect(screen.getByLabelText("Add files")).toBeEnabled();
  await user.click(screen.getByRole("button", { name: /Upload 1 object/ }));
  await waitFor(() => expect(runAction).toHaveBeenCalledTimes(3));
  expect(runAction.mock.calls.map(([action]) => action.input.key)).toEqual(["a.txt", "b.txt", "b.txt"]);
});
