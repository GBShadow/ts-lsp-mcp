import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { resolveTarget } from "../src/resolve.ts";

const root = path.resolve("resolver-fixture");
const uri = (file) => pathToFileURL(path.join(root, file)).href;
const range = (line, character = 0) => ({ start: { line, character }, end: { line, character: character + 4 } });
const workspaceSymbol = (name, file, line = 0) => ({ name, kind: 12, location: { uri: uri(file), range: range(line) } });
const documentSymbol = (name, line, children) => ({ name, kind: 12, range: range(line), selectionRange: range(line, 9), children });

function session(workspace, document = []) {
  const calls = [];
  return {
    root,
    calls,
    resolveFile: (file) => path.resolve(root, file),
    async ensure() {
      return {
        docs: { ensureOpen: async (abs) => ({ uri: pathToFileURL(abs).href }) },
        client: { request: async (method) => {
          calls.push(method);
          return method === "workspace/symbol" ? workspace : document;
        } },
      };
    },
  };
}

test("cold file lookup resolves nested document symbols at their selection range", async () => {
  const s = session([], [documentSymbol("Container", 0, [documentSymbol("greet", 2)])]);
  const result = await resolveTarget(s, { symbol: "greet", file: "example.ts" });
  assert.equal(result.ok, true);
  assert.equal(result.abs, path.join(root, "example.ts"));
  assert.deepEqual(result.position, { line: 2, character: 9 });
});

test("file lookup does not return a matching symbol from another file", async () => {
  const s = session([workspaceSymbol("greet", "other.ts")], []);
  const result = await resolveTarget(s, { symbol: "greet", file: "example.ts" });
  assert.equal(result.ok, false);
  assert.match(result.message, /example\.ts/);
});

test("file lookup reports ambiguity and supports flat document symbol responses", async () => {
  const s = session([], [workspaceSymbol("greet", "example.ts", 1), workspaceSymbol("greet", "example.ts", 3)]);
  const result = await resolveTarget(s, { symbol: "greet", file: "example.ts" });
  assert.equal(result.ok, false);
  assert.match(result.message, /Multiple symbols/);
  assert.match(result.message, /example\.ts:2:1/);
  assert.match(result.message, /example\.ts:4:1/);
});

test("symbol-only lookup preserves unique results and ambiguity", async () => {
  const unique = await resolveTarget(session([workspaceSymbol("greet", "one.ts")]), { symbol: "greet" });
  assert.equal(unique.ok, true);
  assert.equal(unique.abs, path.join(root, "one.ts"));
  const ambiguous = await resolveTarget(session([workspaceSymbol("greet", "one.ts"), workspaceSymbol("greet", "two.ts")]), { symbol: "greet" });
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.message, /Multiple symbols/);
});

test("empty workspace lookup does not claim the symbol is absent", async () => {
  const result = await resolveTarget(session([]), { symbol: "missing" });
  assert.equal(result.ok, false);
  assert.match(result.message, /index.*(?:incomplete|ready)/i);
  assert.match(result.message, /file/i);
});

test("file lookup prefers exact names and reports absent names in that file", async () => {
  const s = session([], [documentSymbol("Greet", 1), documentSymbol("greet", 2)]);
  const exact = await resolveTarget(s, { symbol: "greet", file: "example.ts" });
  assert.equal(exact.ok, true);
  assert.deepEqual(exact.position, { line: 2, character: 9 });
  const missing = await resolveTarget(s, { symbol: "missing", file: "example.ts" });
  assert.equal(missing.ok, false);
  assert.match(missing.message, /missing.*example\.ts/);
});

test("symbol-only near matches do not imply a complete workspace index", async () => {
  const result = await resolveTarget(session([workspaceSymbol("greeting", "one.ts")]), { symbol: "greet" });
  assert.equal(result.ok, false);
  assert.match(result.message, /index.*(?:incomplete|ready)/i);
  assert.match(result.message, /greeting/);
});
