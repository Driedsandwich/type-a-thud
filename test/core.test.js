import test from "node:test";
import assert from "node:assert/strict";
import {
  SAMPLE_RATE, prepareStroke, synthesizeV1, synthesizeV2, tokenize, variations
} from "../core/synth.js";
import { encodeWav } from "../core/wav.js";

const peak = samples => samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
const rms = samples => Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);

test("text maps sh, repeats, capitals, pauses, plosives, vowels and sharp attacks", () => {
  assert.deepEqual(tokenize("SHsh-ppI!"), [
    { key: "sh", kind: "fricative", repeat: 2, accent: true, sharp: false },
    { kind: "pause", seconds: 0.041 },
    { key: "p", kind: "plosive", repeat: 2, accent: false, sharp: false },
    { key: "i", kind: "vowel", repeat: 1, accent: true, sharp: true }
  ]);
});

test("repeats lengthen sound and a hyphen adds a dry pause", () => {
  const render = text => synthesizeV2({ text, tail: 0 });
  assert.ok(render("aaaa").length > render("aa").length);
  const first = render("aa");
  const spaced = render("aa-aa");
  const pauseEnd = first.length + Math.round(0.041 * SAMPLE_RATE);
  assert.equal(peak(spaced.subarray(first.length, pauseEnd)), 0);
  assert.ok(peak(spaced.subarray(pauseEnd)) > 0);
});

test("capitals raise level within a sound, and ! sharpens the onset", () => {
  const render = text => synthesizeV2({ text, tail: 0 });
  const parts = render("aa-AA");
  const segment = render("aa").length;
  assert.ok(rms(parts.subarray(-segment)) > 1.3 * rms(parts.subarray(0, segment)));
  assert.ok(rms(render("a!").subarray(0, 100)) > rms(render("a").subarray(0, 100)));
});

test("stroke data is sorted and bounded without mutation, and height controls pitch and level", () => {
  const stroke = [{ t: 1.7, y: 0.5 }, { t: -1, y: 1.5 }, { t: 1, y: -0.3 }, { t: NaN, y: 1 }];
  assert.deepEqual(prepareStroke(stroke), [{ t: 0, y: 1 }, { t: 1, y: 0 }]);
  assert.deepEqual(stroke[0], { t: 1.7, y: 0.5 });
  const render = y => synthesizeV1({ text: "oo", tail: 0, stroke: [{ t: 0, y }] });
  const high = render(0.1);
  const low = render(0.9);
  const risingCrossings = samples => samples.reduce((count, sample, index) =>
    count + Number(index > 0 && samples[index - 1] < 0 && sample >= 0), 0);
  assert.ok(peak(high) > peak(low));
  assert.ok(risingCrossings(high) > risingCrossings(low));
});

test("both versions produce deterministic Float32 mono samples at the specified length", () => {
  const settings = { text: "zwoosh-THUD", durationMs: 400, seed: 42 };
  for (const render of [synthesizeV1, synthesizeV2]) {
    const samples = render(settings);
    assert.ok(samples instanceof Float32Array);
    assert.equal(samples.length, 17640);
    assert.deepEqual(samples, render(settings));
    assert.notDeepEqual(samples, render({ ...settings, seed: 43 }));
  }
});

test("a loud plosive can peak above full scale in v1 and stays bounded in v2", () => {
  const settings = { text: "G!", hardness: 1, weight: 1, tail: 1, stroke: [{ t: 0, y: 0 }], seed: 42 };
  assert.ok(peak(synthesizeV1(settings)) >= 1);
  const samples = synthesizeV2(settings);
  assert.ok(samples.every(Number.isFinite));
  assert.ok(peak(samples) < 1);
  assert.ok(rms(samples) >= 0.025);
});

test("v2 handles extreme input values and rejects a string without letters", () => {
  const samples = synthesizeV2({
    text: "T".repeat(1000), durationMs: Number.MAX_VALUE, pitchSemitones: Number.MAX_VALUE,
    hardness: 20, tail: Infinity, weight: -10, stroke: [{ t: -2, y: 40 }, null, { t: 4, y: -50 }]
  });
  assert.equal(samples.length, 110250);
  assert.ok(samples.every(Number.isFinite));
  assert.ok(peak(samples) < 1);
  assert.throws(() => synthesizeV2({ text: "-!!" }), RangeError);
});

test("seeded variations have five distinct playable settings and keep a specified length", () => {
  const stroke = [{ t: 0, y: 0.2 }, { t: 1, y: 0.7 }];
  const make = seed => variations("pew!", stroke, 5, seed, { hardness: 1, durationMs: 200 });
  const batch = make(117);
  assert.equal(batch.length, 5);
  assert.equal(variations("pew!", stroke).length, 5);
  assert.deepEqual(batch, make(117));
  assert.notDeepEqual(batch, make(118));
  assert.equal(new Set(batch.map(settings => settings.seed)).size, 5);
  const audio = batch.map(settings => synthesizeV2(settings));
  for (const [index, samples] of audio.entries()) {
    assert.equal(samples.length, 8820);
    assert.ok(peak(samples) > 0 && peak(samples) < 1);
    if (index > 0) assert.notDeepEqual(samples, audio[index - 1]);
  }
});

test("WAV encoder writes a little-endian mono PCM file and clamps full scale", () => {
  const bytes = encodeWav(Float32Array.of(-2, -0.5, 0, 0.5, 2));
  const view = new DataView(bytes.buffer);
  const label = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
  assert.equal(label(0, 4), "RIFF");
  assert.equal(label(8, 8), "WAVEfmt ");
  assert.equal(label(36, 4), "data");
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(28, true), 88200);
  assert.equal(view.getUint16(32, true), 2);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 10);
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => view.getInt16(44 + 2 * i, true)),
    [-32768, -16384, 0, 16384, 32767]);
});
