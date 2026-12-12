import { describe, expect, it } from "vitest";

import { displayTransferPath } from "./display-transfer-path";

describe("displayTransferPath", () => {
  it.each([undefined, "", "release.tar.gz", "folder/release package.tar.gz"])("preserves unambiguous paths: %s", (path) => {
    expect(displayTransferPath(path)).toBe(path);
  });

  it.each([
    [" release.tar.gz", '"\\u0020release.tar.gz"'],
    ["release.tar.gz ", '"release.tar.gz\\u0020"'],
    ["folder/ release.tar.gz", '"folder/\\u0020release.tar.gz"'],
    ["folder /release.tar.gz", '"folder\\u0020/release.tar.gz"'],
    ["release  package.tar.gz", '"release\\u0020\\u0020package.tar.gz"'],
    ["release\u00a0package.tar.gz", '"release\\u00a0package.tar.gz"'],
  ])("makes ambiguous whitespace visible without changing the input: %s", (path, expected) => {
    expect(displayTransferPath(path)).toBe(expected);
  });

  it.each(['folder/quoted"name', "folder\\name", "folder/line\nbreak", "folder/tab\tname"])(
    "JSON-escapes special characters: %s",
    (path) => {
      expect(displayTransferPath(path)).toBe(JSON.stringify(path));
    },
  );
});
