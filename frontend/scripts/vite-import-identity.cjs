const { join } = require("node:path");
const dataQuery = /(?:\?|&)(?:raw|url)(?:&|$)/;
const workerQuery = /(?:\?|&)(?:worker|sharedworker)(?:&|$)/;

function executableImportIdentity(specifier) {
  // Vite 6's worker loader precedes its asset loader; both match the full ID.
  // Keep their literal flag matching before cleanUrl-style suffix removal.
  if (dataQuery.test(specifier) && !workerQuery.test(specifier)) return null;
  return specifier.split(/[?#]/, 1)[0];
}

function sourceImportCandidates(base, extensions) {
  const candidates = [base];
  // Prefer the literal JavaScript file, then Vite's TypeScript substitutions.
  const match = base.match(/\.(js|jsx|mjs|cjs)$/);
  if (match) {
    const stem = base.slice(0, -match[0].length);
    if (match[1] === "js") candidates.push(stem + ".ts", stem + ".tsx");
    else candidates.push(stem + match[0].replace("j", "t"));
  }
  for (const extension of extensions) candidates.push(base + extension);
  for (const extension of extensions) candidates.push(join(base, "index" + extension));
  return candidates;
}
module.exports = { executableImportIdentity, sourceImportCandidates };
