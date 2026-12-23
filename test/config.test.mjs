import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolveLspServer } from "../src/config.ts";

function fixture(version) {
  const root = mkdtempSync(path.join(os.tmpdir(), "ts-lsp-config-"));
  const binDir = path.join(root, "node_modules", ".bin");
  const packageDir = path.join(root, "node_modules", "typescript");
  const globalDir = path.join(root, "global");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(path.join(packageDir, "bin"), { recursive: true });
  mkdirSync(globalDir);
  writeFileSync(path.join(binDir, "tsc"), "#!/bin/sh\nexit 1\n");
  writeFileSync(path.join(binDir, "tsc.cmd"), "@exit /b 1\r\n");
  writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ bin: { tsc: "bin/compiler.js" } }));
  const entry = path.join(packageDir, "bin", "compiler.js");
  writeFileSync(entry, `console.log('Version ${version}');\n`);
  copyFileSync(process.execPath, path.join(globalDir, "tsc.exe"));
  return { root, entry, globalDir };
}

for (const version of ["7.1.2", "6.0.2"]) {
  test(`Windows npm shim: local TypeScript ${version} ${version.startsWith("7") ? "wins over" : "does not override"} PATH`, { skip: process.platform !== "win32" }, () => {
    const { root, entry, globalDir } = fixture(version);
    const originalPath = process.env.PATH;
    try {
      process.env.PATH = globalDir;
      const result = resolveLspServer({ projectRoot: root });
      if (version.startsWith("7")) {
        assert.equal(result.command, process.execPath);
        assert.deepEqual(result.args, [entry, "--lsp", "--stdio"]);
        assert.equal(result.version, version);
        assert.equal(result.source, "project-local node_modules/.bin/tsc");
      } else {
        assert.equal(result.command, "tsc");
        assert.equal(result.source, "tsc on PATH");
      }
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("explicit path takes precedence over a project-local package", { skip: process.platform !== "win32" }, () => {
  const { root } = fixture("7.1.2");
  try {
    const result = resolveLspServer({ projectRoot: root, explicitPath: process.execPath });
    assert.equal(result.command, process.execPath);
    assert.deepEqual(result.args, ["--lsp", "--stdio"]);
    assert.equal(result.source, "explicit path (--lsp-path / TS_LSP_SERVER_PATH)");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
