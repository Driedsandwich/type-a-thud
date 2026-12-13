import { writeFileSync } from "node:fs";
import * as core from "../core/synth.js";
import { FFT_SIZE, HOP_SIZE, HIGH_HZ, highFrequencyShare } from "./spectrum.js";

const SEED = 7_262_026;
const CASES = 1000;
const CLIP = 1;
const QUIET_RMS = 0.025;
const HARSH_SHARE = 0.12;

function makeInputs() {
  const random = core.seededRandom(SEED);
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return Array.from({ length: CASES }, () => {
    const letters = 1 + Math.floor(20 * random());
    let text = "";
    for (let i = 0; i < letters; i++) {
      const letter = alphabet[Math.floor(random() * alphabet.length)];
      const cased = random() < 0.24 ? letter.toUpperCase() : letter;
      text += random() < 0.13 ? cased.repeat(2 + Math.floor(3 * random())) : cased;
      if (i + 1 < letters && random() < 0.12) text += "-";
    }
    if (random() < 0.23) text += "!";

    const pointCount = random() < 0.2 ? 0 : 1 + Math.floor(8 * random());
    const center = random();
    const movement = 0.04 + random() * 0.76;
    const stroke = Array.from({ length: pointCount }, () => ({
      t: random(),
      y: Math.max(0, Math.min(1, center + (random() - 0.5) * movement))
    }));
    return {
      text, stroke, hardness: random(), weight: random(), tail: random(),
      seed: Math.floor(random() * 4294967296)
    };
  });
}

const rounded = value => Number(value.toFixed(6));
const fraction = count => ({ count, rate: count / CASES });
const db = amplitude => 20 * Math.log10(amplitude);

function measure(inputs, synthesize) {
  let clipped = 0;
  let quiet = 0;
  let harsh = 0;
  let lowest = Infinity;
  let highest = 0;

  for (const input of inputs) {
    const samples = synthesize(input);
    let peak = 0;
    let squares = 0;
    for (const sample of samples) {
      if (!Number.isFinite(sample)) throw new Error("Non-finite sample in benchmark.");
      peak = Math.max(peak, Math.abs(sample));
      squares += sample * sample;
    }
    if (peak >= CLIP) clipped++;
    if (Math.sqrt(squares / samples.length) < QUIET_RMS) quiet++;
    if (highFrequencyShare(samples) > HARSH_SHARE) harsh++;
    lowest = Math.min(lowest, peak);
    highest = Math.max(highest, peak);
  }

  return {
    clipping: fraction(clipped),
    nearSilence: fraction(quiet),
    harshHighFrequency: fraction(harsh),
    peakLevelDbFS: {
      min: lowest > 0 ? rounded(db(lowest)) : null,
      max: rounded(db(highest)),
      spread: lowest > 0 ? rounded(db(highest) - db(lowest)) : null
    }
  };
}

const inputs = makeInputs();
const results = {
  seed: SEED,
  cases: CASES,
  sampleRateHz: core.SAMPLE_RATE,
  thresholds: {
    clippingAbsoluteSampleAtLeast: CLIP,
    nearSilenceRmsBelow: QUIET_RMS,
    harshAboveHz: HIGH_HZ,
    harshEnergyShareAbove: HARSH_SHARE
  },
  fft: { window: "periodic Hann", size: FFT_SIZE, hop: HOP_SIZE },
  v1: measure(inputs, core.synthesizeV1)
};
const v1Only = process.argv.includes("--v1-only");
if (!v1Only) results.v2 = measure(inputs, core.synthesizeV2);
const json = JSON.stringify(results, null, 2) + "\n";
process.stdout.write(json);
if (!v1Only) writeFileSync(new URL("./RESULTS_v1_v2.json", import.meta.url), json);
