// Escape ambiguous whitespace without changing the submitted path.
export function displayTransferPath(path?: string) {
  if (!path || !/(?:^|\/)\s|\s(?:$|\/|\s)|[^\S ]|["\\]/u.test(path)) return path;
  return JSON.stringify(path).replace(/\s/gu, (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
}
