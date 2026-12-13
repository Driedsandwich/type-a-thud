import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";
import { encodeWav } from "../core/wav.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../index.html");
const css = read("../style.css");
const app = new URL("../app.js", import.meta.url);

test("the intro presents type, draw, and play in order", () => {
  assert.match(page, /<p class="first-step">Type a sound word, draw a line to shape it, then press Play to hear the sound made from scratch in your browser\.<\/p>/);
});

test("the drawing instruction heads the grid before the canvas and Edit points", () => {
  assert.match(page, /<section class="wave-panel" aria-labelledby="wave-title"[^>]*>\s*<div class="wave-head">\s*<h3 id="wave-title">Draw across the grid to shape the sound<\/h3>[\s\S]*?<canvas id="waveform"[\s\S]*?<summary>\s*<span class="edit-label">Edit points<\/span>/);
});

test("the entry points use Type a Thud and declare a data favicon", () => {
  const mcp = read("../mcp/index.html");
  for (const html of [page, mcp]) {
    assert.match(html, /<title>[^<]*Type a Thud<\/title>/);
    assert.match(html, /<link rel="icon" href="data:,">/);
  }
  assert.match(page, /<h1>Type a Thud<\/h1>/);
  assert.match(mcp, />Back to Type a Thud<\/a>/);
  assert.equal(JSON.parse(read("../package.json")).name, "type-a-thud");
  assert.match(read("../README.md"), /^# Type a Thud\n/);
  assert.match(read("../llms.txt"), /^# Type a Thud\n/);
});

test("file mode embeds the original modules and the hosted assets use relative paths", () => {
  for (const [id, path] of [["local-synth", "../core/synth.js"], ["local-wav", "../core/wav.js"]]) {
    const opening = '<script type="text/plain" id="' + id + '">';
    assert.ok(page.includes(opening));
    assert.equal(page.split(opening)[1].split("</script>")[0], read(path));
  }
  assert.match(page, /href="style\.css"/);
  assert.match(page, /app\.src = "\.\/app\.js";/);
  assert.match(read("../app.js"), /import\("\.\/core\/synth\.js"\), import\("\.\/core\/wav\.js"\)/);
});

test("the page associates the Play and WAV instructions with the variation previews", () => {
  assert.match(page, /id="variations"[^>]*aria-describedby="variation-help"/);
  assert.match(page, /<p id="variation-help">Press Play to generate previews\. Choose one to hear it and select it for WAV download\.<\/p>/);
  assert.equal([...page.matchAll(/aria-label="Play variation [1-5]" aria-pressed="false" disabled/g)].length, 5);
});

test("at 360 px the stylesheet calls for two equal, shrinkable preview columns", () => {
  assert.match(css, /@media \(max-width: 460px\)\s*{\s*\.take-list\s*{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.take canvas\s*{[^}]*flex: 1;[^}]*min-width: 0;[^}]*height: 33px;/);
});

test("the updated instruction and waveform colors meet their contrast thresholds", () => {
  function luminance(name) {
    const [, hex] = css.match(new RegExp("--" + name + ": #([0-9a-f]{6});"));
    const weights = [0.2126, 0.7152, 0.0722];
    return hex.match(/../g).reduce((sum, byte, index) => {
      const channel = Number.parseInt(byte, 16) / 255;
      const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      return sum + weights[index] * linear;
    }, 0);
  }
  for (const [a, b, minimum] of [
    ["muted", "page", 4.5], ["ink", "surface", 4.5], ["muted", "surface", 4.5],
    ["surface", "accent", 4.5], ["accent", "plot", 3], ["ink", "plot", 3],
    ["muted", "plot", 4.5], ["control-border", "surface", 3], ["focus", "surface", 3]
  ]) {
    const colors = [luminance(a), luminance(b)];
    const contrast = (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05);
    assert.ok(contrast >= minimum, a + " on " + b + " has contrast " + contrast);
  }
});

function element() {
  const events = new Map();
  const attributes = new Map();
  return {
    value: "",
    get valueAsNumber() { return Number(this.value); },
    dataset: {},
    validity: { valid: true },
    previousElementSibling: { style: { setProperty() {} } },
    addEventListener(name, handler) { events.set(name, handler); },
    dispatch(name, extra = {}) {
      return events.get(name)({ target: this, preventDefault() {}, ...extra });
    },
    click() { return this.dispatch("click"); },
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name); },
    removeAttribute(name) { attributes.delete(name); }
  };
}

function canvas(width, height) {
  const paths = [];
  const dots = [];
  let path;
  const context = {
    setTransform() {},
    clearRect() { paths.length = 0; dots.length = 0; },
    beginPath() { path = []; },
    moveTo(x, y) { path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    stroke() { paths.push({ color: this.strokeStyle, path }); },
    arc(x, y) { dots.push([x, y]); },
    fill() {},
    fillText() {}
  };
  return {
    ...element(), width, height, paths, dots,
    getBoundingClientRect: () => ({ width, height }),
    getContext: () => context
  };
}

async function openStudio() {
  const nodes = new Map();
  const byId = id => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  const pad = canvas(800, 240);
  const clips = [];
  const downloads = [];
  const presets = Array.from({ length: 3 }, element);
  const takes = Array.from({ length: 5 }, () => {
    const preview = canvas(110, 33);
    return { ...element(), querySelector: () => preview };
  });
  nodes.set("waveform", pad);
  byId("presets").querySelectorAll = () => presets;
  byId("variations").querySelectorAll = () => takes;

  class AudioContext {
    state = "running";
    createBuffer(channels, length) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    }
    createBufferSource() {
      return {
        connect() {},
        disconnect() {},
        stop() {},
        start() { clips.push(this.buffer.getChannelData(0)); }
      };
    }
  }

  let blob;
  await vm.runInNewContext(read("../app.js"), {
    document: {
      getElementById: byId,
      createElement: () => ({ click() { downloads.push({ filename: this.download, blob }); }, remove() {} }),
      body: { append() {} }
    },
    location: { protocol: "https:" },
    window: { AudioContext },
    getComputedStyle: () => ({ getPropertyValue: name => name }),
    ResizeObserver: class { observe() {} },
    URL: { createObjectURL(value) { blob = value; return "blob:test"; }, revokeObjectURL() {} },
    Blob,
    setTimeout() {}
  }, {
    filename: fileURLToPath(app),
    importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER
  });
  assert.equal(byId("play").disabled, false, byId("status").textContent);
  return { byId, pad, takes, clips, downloads };
}

test("the default stroke peaks near H and the rendered THUD dominates the lead-in", async () => {
  const { byId, pad, clips } = await openStudio();
  assert.equal(byId("sound-text").value, "zwoosh-THUD");
  const edge = 18;
  const span = pad.width - 2 * edge;
  const [strokePeakX] = pad.dots.reduce((peak, dot) => dot[1] < peak[1] ? dot : peak);
  const strokePeakTime = (strokePeakX - edge) / span;
  const hCenter = 8.5 / 11;
  assert.ok(Math.abs(strokePeakTime - hCenter) < 0.04, "stroke peak at " + strokePeakTime);

  await byId("settings").dispatch("submit");
  const [samples] = clips;
  const peak = (start, end) => samples.subarray(start * samples.length, end * samples.length)
    .reduce((loudest, value) => Math.max(loudest, Math.abs(value)), 0);
  assert.ok(peak(0.66, 0.83) >= 3 * peak(0, 0.55));
  assert.equal(peak(0.66, 0.83), peak(0, 1));
  const waveform = pad.paths.find(line => line.color === "--accent").path;
  const [wavePeakX] = waveform.reduce((largest, point) => point[1] < largest[1] ? point : largest);
  const wavePeakTime = (wavePeakX - edge) / span;
  assert.ok(wavePeakTime >= 0.66 && wavePeakTime <= 0.83, "canvas peak at " + wavePeakTime);
});

test("Play populates five previews and choosing one plays and exports that variation", async () => {
  const { byId, takes, clips, downloads } = await openStudio();
  assert.ok(takes.every(button => button.disabled));
  assert.ok(takes.every(button => button.querySelector("canvas").paths.length === 1));
  await byId("settings").dispatch("submit");
  assert.ok(takes.every(button => !button.disabled));
  assert.ok(takes.every(button => button.querySelector("canvas").paths.length === 2));
  await takes[1].click();
  assert.match(byId("wave-meta").textContent, /^Variation 2 · \d+ ms$/);
  assert.match(byId("status").textContent, /^Playing zwoosh-THUD variation 2/);
  assert.deepEqual(takes.map(button => button.getAttribute("aria-pressed")),
    ["false", "true", "false", "false", "false"]);
  assert.equal(clips.length, 2);
  assert.notDeepEqual(clips[0], clips[1]);
  byId("download").click();
  const [{ filename, blob }] = downloads;
  assert.equal(filename, "zwoosh-thud-variation-2.wav");
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), encodeWav(clips[1]));

  byId("sound-text").value = "clink";
  byId("sound-text").dispatch("input");
  assert.ok(takes.every(button => button.disabled));
  assert.ok(takes.every(button => button.querySelector("canvas").paths.length === 1));
});

test("the Edit points inputs can set a stroke point using Enter", async () => {
  const { byId, pad } = await openStudio();
  byId("point-time").value = "0.50";
  const height = byId("point-height");
  height.value = "0.25";
  let submitted = false;
  height.dispatch("keydown", { key: "Enter", preventDefault() { submitted = true; } });
  assert.ok(submitted);
  assert.equal(pad.dots.length, 8);
  assert.match(byId("status").textContent, /^Point set\. 8 stroke points\.$/);
});
