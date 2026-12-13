import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { synthesizeV2 } from "../core/synth.js";
import { encodeWav } from "../core/wav.js";

test("MCP subprocess lists one schema-matched tool and returns the shared core's WAV", t => {
  const schema = JSON.parse(readFileSync(new URL("../api/synthesize_foley.json", import.meta.url), "utf8"));
  const instance = fileURLToPath(new URL("../mcp/server.js", import.meta.url));
  const args = { text: "pew!", durationMs: 250, seed: 42, hardness: 0.7, tail: 0.15 };
  const client = { name: "node-test", version: "1.0.0" };
  const messages = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: client } },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/list" },
    { id: 3, method: "tools/call", params: { name: schema.title, arguments: args } },
    { id: 4, method: "tools/call", params: { name: schema.title, arguments: { text: "pew!", tail: 2 } } }
  ];

  const directory = mkdtempSync(join(tmpdir(), "type-a-thud-mcp-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const input = join(directory, "input");
  const stdoutPath = join(directory, "output");
  const errors = join(directory, "errors");
  writeFileSync(input, messages.map(message => JSON.stringify({ jsonrpc: "2.0", ...message })).join("\n") + "\n");

  // File-backed streams also work where subprocess socket shutdown is restricted.
  const stdio = [];
  let child;
  try {
    stdio.push(openSync(input, "r"));
    stdio.push(openSync(stdoutPath, "w"));
    stdio.push(openSync(errors, "w"));
    child = spawnSync(process.execPath, [instance], { stdio, timeout: 5000 });
  } finally {
    stdio.forEach(closeSync);
  }
  const { status, error } = child;
  const stdout = readFileSync(stdoutPath, "utf8");
  const stderr = readFileSync(errors, "utf8");
  assert.ifError(error);
  assert.equal(status, 0, stderr);
  assert.equal(stderr, "");
  const rows = stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(rows.map(row => row.id), [1, 2, 3, 4]);
  assert.equal(rows[0].result.protocolVersion, "2025-11-25");
  assert.equal(rows[0].result.serverInfo.name, "type-a-thud");
  const [tool] = rows[1].result.tools;
  assert.equal(rows[1].result.tools.length, 1);
  assert.equal(tool.name, schema.title);
  assert.match(tool.description, /Type a Thud/);
  assert.deepEqual(tool.inputSchema, schema.$defs.input);
  assert.deepEqual(tool.outputSchema, schema.$defs.output);
  const { structuredContent: output, content } = rows[2].result;
  assert.deepEqual(JSON.parse(content[0].text), output);
  assert.equal(output.mimeType, "audio/wav");
  assert.equal(output.sampleCount, 11025);
  assert.equal(output.durationMs, 250);
  assert.equal(output.sampleRate, 44100);
  assert.equal(output.channels, 1);
  assert.equal(output.bitsPerSample, 16);
  assert.deepEqual(Buffer.from(output.wavBase64, "base64"), Buffer.from(encodeWav(synthesizeV2(args))));
  assert.equal(rows[3].result.isError, true);
  assert.match(rows[3].result.content[0].text, /arguments\.tail/);
});
