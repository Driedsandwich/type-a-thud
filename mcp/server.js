import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { SAMPLE_RATE, synthesizeV2 } from "../core/synth.js";
import { encodeWav } from "../core/wav.js";

const schema = JSON.parse(readFileSync(new URL("../api/synthesize_foley.json", import.meta.url), "utf8"));
const tool = {
  name: schema.title,
  description: schema.description,
  inputSchema: schema.$defs.input,
  outputSchema: schema.$defs.output
};
const protocolVersions = ["2025-11-25", "2025-06-18"];
let initialized = false;
let negotiated = false;

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const textResult = text => [{ type: "text", text }];

function inputError(value, rule, path = "arguments") {
  switch (rule.type) {
    case "object": {
      if (!object(value)) return path + " must be an object.";
      for (const key of rule.required ?? []) {
        if (!Object.hasOwn(value, key)) return path + "." + key + " is required.";
      }
      for (const [key, item] of Object.entries(value)) {
        if (!Object.hasOwn(rule.properties, key)) return path + " has an unknown field " + key + ".";
        const problem = inputError(item, rule.properties[key], path + "." + key);
        if (problem) return problem;
      }
      break;
    }
    case "array": {
      if (!Array.isArray(value) || value.length > rule.maxItems) {
        return path + " must be an array with at most " + rule.maxItems + " entries.";
      }
      for (const [index, item] of value.entries()) {
        const problem = inputError(item, rule.items, path + "[" + index + "]");
        if (problem) return problem;
      }
      break;
    }
    case "string":
      if (typeof value !== "string" || value.length < rule.minLength || value.length > rule.maxLength
        || !new RegExp(rule.pattern).test(value)) {
        return path + " must be " + rule.minLength + "–" + rule.maxLength
          + " characters from A–Z, spaces, hyphens and exclamation marks, including a letter.";
      }
      break;
    case "number":
    case "integer":
      if (!Number.isFinite(value) || (rule.type === "integer" && !Number.isInteger(value))
        || value < rule.minimum || value > rule.maximum) {
        return path + " must be a " + rule.type + " from " + rule.minimum + " to " + rule.maximum + ".";
      }
      break;
  }
  return null;
}

function callTool(args) {
  const problem = inputError(args, tool.inputSchema);
  if (problem) return { isError: true, content: textResult(problem) };
  const samples = synthesizeV2(args);
  const output = {
    mimeType: "audio/wav",
    sampleRate: SAMPLE_RATE,
    channels: 1,
    bitsPerSample: 16,
    sampleCount: samples.length,
    durationMs: samples.length * 1000 / SAMPLE_RATE,
    wavBase64: Buffer.from(encodeWav(samples)).toString("base64")
  };
  return { structuredContent: output, content: textResult(JSON.stringify(output)) };
}

const result = (id, value) => ({ jsonrpc: "2.0", id, result: value });
const error = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

function handle(line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return error(null, -32700, "Invalid JSON.");
  }
  const id = request?.id;
  const validId = typeof id === "string" || Number.isFinite(id);
  if (!object(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string"
    || (id !== undefined && !validId)) {
    return error(validId ? id : null, -32600, "Invalid request.");
  }

  if (id === undefined) {
    if (request.method === "notifications/initialized" && negotiated) initialized = true;
    return;
  }
  const { method, params } = request;
  if (params !== undefined && !object(params)) return error(id, -32602, "Expected an object for params.");

  if (method === "initialize") {
    if (negotiated || typeof params?.protocolVersion !== "string") {
      return error(id, -32602, "Expected an initial protocol version.");
    }
    negotiated = true;
    const protocolVersion = protocolVersions.includes(params.protocolVersion)
      ? params.protocolVersion : protocolVersions[0];
    return result(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "type-a-thud", version: "0.1.0" }
    });
  }
  if (method === "ping") return result(id, {});
  if (method !== "tools/list" && method !== "tools/call") return error(id, -32601, "Method not found.");
  if (!initialized) return error(id, -32002, "Initialize the server first.");
  if (method === "tools/list") return result(id, { tools: [tool] });
  if (params?.name !== tool.name) return error(id, -32602, "Expected tool " + tool.name + ".");

  try {
    return result(id, callTool(params.arguments ?? {}));
  } catch {
    return error(id, -32603, "Could not synthesize the WAV.");
  }
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const response = handle(line);
  if (response && !process.stdout.write(JSON.stringify(response) + "\n")) {
    await once(process.stdout, "drain");
  }
}
