import test from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_RATE } from "../core/synth.js";
import { highFrequencyShare } from "../bench/spectrum.js";

test("FFT puts known low and high tones on the expected side of 8 kHz", () => {
  const tone = (low, high) => Float32Array.from({ length: 8192 }, (_, i) =>
    low * Math.sin(2 * Math.PI * 1000 * i / SAMPLE_RATE)
    + high * Math.sin(2 * Math.PI * 12000 * i / SAMPLE_RATE));
  assert.equal(highFrequencyShare(new Float32Array(8192)), 0);
  assert.ok(highFrequencyShare(tone(1, 0)) < 0.001);
  assert.ok(highFrequencyShare(tone(0, 1)) > 0.999);
  assert.ok(Math.abs(highFrequencyShare(tone(1, 1)) - 0.5) < 0.001);
});
