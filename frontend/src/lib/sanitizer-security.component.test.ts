import DOMPurify from "dompurify";
import { describe, expect, it } from "vitest";

describe("pinned sanitizer security", () => {
  it("sanitizes each nested shadow root once and removes every handler", () => {
    const purifier = DOMPurify(window);
    const root = document.createElement("div");
    const descendants: HTMLElement[] = [];
    let host = root;
    for (let depth = 0; depth < 4; depth++) {
      const child = document.createElement("div");
      child.setAttribute("onclick", "UNTRUSTED()");
      host.attachShadow({ mode: "open" }).appendChild(child);
      descendants.push(child);
      host = child;
    }
    let visited = 0;
    purifier.addHook("uponSanitizeShadowNode", () => {
      visited++;
    });
    try {
      purifier.sanitize(root, { IN_PLACE: true });
      expect(visited).toBe(descendants.length);
      for (const child of descendants) expect(child.hasAttribute("onclick")).toBe(false);
    } finally {
      purifier.removeAllHooks();
    }
  });

  it("preserves surrounding HTML when parsing consecutive low surrogates", () => {
    const source = "<p>before\uDC00\uDC00after</p>";
    const parsed = new DOMParser().parseFromString(source, "text/html");
    expect(parsed.querySelector("p")?.textContent).toMatch(/^before.*after$/u);
    expect(DOMPurify.sanitize(source)).toMatch(/<p>before.*after<\/p>/u);
  });

  it.each(["afterSanitizeElements", "afterSanitizeAttributes"] as const)("neutralizes descendants detached by %s", (hook) => {
    const purifier = DOMPurify(window);
    const root = document.createElement("div");
    root.innerHTML = '<section id="detached"><img src="x" onerror="UNTRUSTED()"></section>';
    const descendant = root.querySelector("img")!;
    document.body.append(root);
    try {
      const detach = (node: Node) => {
        if (node instanceof Element && node.id === "detached") node.remove();
      };
      if (hook === "afterSanitizeElements") purifier.addHook(hook, detach);
      else purifier.addHook(hook, detach);
      purifier.sanitize(root, { IN_PLACE: true });
      expect(root.querySelector("section")).toBeNull();
      expect(descendant.hasAttribute("onerror")).toBe(false);
    } finally {
      purifier.removeAllHooks();
      root.remove();
    }
  });
});
