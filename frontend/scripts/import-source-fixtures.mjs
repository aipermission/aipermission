import { build } from "vite";
import fixtures from "./import-fixtures.cjs";
import { analyzeSourceTree } from "./architecture-graph.mjs";

export const { data, createFixture } = fixtures;

export function createSourceFixture(context, name, values) {
  const fixture = createFixture(context, name, values);
  const result = analyzeSourceTree(fixture.sourceRoot || fixture.root, data.trees[name].options);
  return { ...fixture, result };
}

export async function viteTraversesSource(frontendRoot, owner) {
  const result = await build({
    ...data.viteBuild,
    root: frontendRoot,
    build: {
      ...data.viteBuild.build,
      rollupOptions: { input: owner },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) => bundle.output);
  // Raw source/URL assets contain the import text, but not this dependency's side effect.
  return outputs.some((output) => String(output.type === "chunk" ? output.code : output.source).includes("__viteContractExecuted"));
}
