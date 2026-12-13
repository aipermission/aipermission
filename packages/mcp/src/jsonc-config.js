import { applyEdits, getNodeValue, modify, parseTree } from "jsonc-parser";

export function parseJSONCConfig(source, jsonc = true, rootKey, name) {
  const errors = [];
  const tree = parseTree(source, errors, { allowTrailingComma: jsonc, disallowComments: !jsonc });
  if (errors.length || tree?.type !== "object") {
    throw new Error("Could not parse VS Code JSONC config.");
  }
  if (rootKey) {
    const matches = (node, key) => node?.children?.filter((item) => item.children?.[0]?.value === key) || [];
    const containers = matches(tree, rootKey);
    if (containers.length > 1 || matches(containers[0]?.children[1], name).length > 1) {
      throw new Error("Ambiguous MCP config path.");
    }
  }
  return getNodeValue(tree);
}

export function updateJSONCServer(content, rootKey, name, config, jsonc = true) {
  const format = jsonc ? "VS Code JSONC" : "JSON";
  const source = content.trim() ? content : "{}\n";
  let root;
  try {
    root = parseJSONCConfig(source, jsonc, rootKey, name);
  } catch {
    throw new Error(`Could not parse ${format} config; the existing file was left unchanged.`);
  }
  const servers = root[rootKey];
  const emptyArray = !jsonc && Array.isArray(servers) && servers.length === 0;
  if (!emptyArray && servers !== undefined && (!servers || typeof servers !== "object" || Array.isArray(servers))) {
    throw new Error("MCP servers must be an object; the existing file was left unchanged.");
  }
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  let next;
  try {
    next = applyEdits(
      source,
      modify(source, emptyArray ? [rootKey] : [rootKey, name], emptyArray ? { [name]: config } : config, {
        getInsertionIndex: () => 0,
        formattingOptions: { insertSpaces: true, tabSize: 2, eol },
      }),
    );
  } catch {
    throw new Error(`Could not safely update ${format} config; the existing file was left unchanged.`);
  }
  let updated;
  try {
    updated = parseJSONCConfig(next, jsonc, rootKey, name);
  } catch {
    throw new Error(`Could not safely update ${format} config; the existing file was left unchanged.`);
  }
  if (JSON.stringify(updated?.[rootKey]?.[name]) !== JSON.stringify(config)) {
    throw new Error(`Could not safely update ${format} config; the existing file was left unchanged.`);
  }
  return next;
}
