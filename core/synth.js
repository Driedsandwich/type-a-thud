export const SAMPLE_RATE = 44_100;
export const MAX_TEXT_LENGTH = 48;
export const MAX_STROKE_POINTS = 256;
export const MIN_DURATION_MS = 120;
export const MAX_DURATION_MS = 2500;
export const DEFAULT_SEED = 2026;

const TAU = 2 * Math.PI;
const FRICATIVES = { s: 2400, sh: 1350, z: 1600, f: 2000, h: 700, w: 430 };
const PLOSIVES = { p: 145, t: 380, k: 275, b: 95, d: 125, g: 105 };
const VOWELS = { a: [165, 850], o: [140, 620], u: [135, 440], e: [205, 1800], i: [245, 2450] };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const between = (value, min, max, fallback) =>
  Number.isFinite(value) ? clamp(value, min, max) : fallback;

export function seededRandom(seed = DEFAULT_SEED) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

export function prepareStroke(stroke) {
  if (!Array.isArray(stroke)) return [];
  const points = stroke.slice(0, MAX_STROKE_POINTS)
    .filter(point => Number.isFinite(point?.t) && Number.isFinite(point?.y))
    .map(({ t, y }) => ({ t: clamp(t, 0, 1), y: clamp(y, 0, 1) }))
    .sort((first, second) => first.t - second.t);
  return points.filter((point, index) => point.t !== points[index + 1]?.t);
}

export function tokenize(text) {
  const source = typeof text === "string" ? text.slice(0, MAX_TEXT_LENGTH).trim() : "";
  const tokens = [];
  let lastSound;
  for (let i = 0; i < source.length; i++) {
    const character = source[i];
    if (character === "!") {
      if (lastSound) lastSound.sharp = true;
      continue;
    }
    const previous = tokens.at(-1);
    if (character === "-" || /\s/.test(character)) {
      if (previous && previous.kind !== "pause") tokens.push({ kind: "pause", seconds: 0.041 });
      continue;
    }
    if (!/[a-z]/i.test(character)) continue;

    let letters = character;
    if (character.toLowerCase() === "s" && source[i + 1]?.toLowerCase() === "h") {
      letters += source[++i];
    }
    const key = letters.toLowerCase();
    const accent = letters !== key;
    if (previous?.key === key) {
      previous.repeat++;
      previous.accent ||= accent;
      lastSound = previous;
      continue;
    }
    let kind = "voiced";
    if (Object.hasOwn(FRICATIVES, key)) kind = "fricative";
    if (Object.hasOwn(PLOSIVES, key)) kind = "plosive";
    if (Object.hasOwn(VOWELS, key)) kind = "vowel";
    lastSound = { key, kind, accent, sharp: false, repeat: 1 };
    tokens.push(lastSound);
  }
  return tokens;
}

function cleanKnobs(knobs = {}) {
  return {
    hardness: between(knobs?.hardness, 0, 1, 0.5),
    weight: between(knobs?.weight, 0, 1, 0.5),
    tail: between(knobs?.tail, 0, 1, 0.3)
  };
}

export function variations(text, stroke, n = 5, seed = DEFAULT_SEED, settings = {}) {
  const random = seededRandom(seed);
  const knobs = cleanKnobs(settings);
  const points = prepareStroke(stroke);
  const count = Math.round(between(n, 0, 20, 5));
  const jitter = (value, span) => clamp(value + span * (2 * random() - 1), 0, 1);
  return Array.from({ length: count }, () => ({
    text,
    stroke: points.map(point => ({ ...point })),
    hardness: jitter(knobs.hardness, 0.14),
    weight: jitter(knobs.weight, 0.13),
    tail: jitter(knobs.tail, 0.15),
    durationMs: settings?.durationMs,
    pitchSemitones: (random() - 0.5) * 3,
    seed: Math.floor(random() * 4294967296)
  }));
}

function durationOf(token, weight) {
  const base = { plosive: 0.057, fricative: 0.105, vowel: 0.116, voiced: 0.073 };
  return token.seconds ?? base[token.kind] * (0.86 + weight * 0.32)
    * (1 + (token.repeat - 1) * 0.48);
}

function envelopeReader(points) {
  if (points.length === 0) return () => 0.43;
  let index = 0;
  return time => {
    while (index + 1 < points.length && time >= points[index + 1].t) index++;
    const first = points[index];
    const second = points[index + 1];
    if (time <= first.t || !second) return first.y;
    const blend = (time - first.t) / (second.t - first.t);
    return first.y + (second.y - first.y) * blend;
  };
}

function bandPass(center, q) {
  const frequency = TAU * center / SAMPLE_RATE;
  const alpha = Math.sin(frequency) / (2 * q);
  const b0 = alpha / (1 + alpha);
  const a1 = -2 * Math.cos(frequency) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let state1 = 0;
  let state2 = 0;
  return value => {
    const output = b0 * value + state1;
    state1 = state2 - a1 * output;
    state2 = -b0 * value - a2 * output;
    return output;
  };
}

const filterStep = hz => 1 - Math.exp(-TAU * hz / SAMPLE_RATE);

function renderToken(samples, start, end, dryLength, token, random, readStroke, knobs, pitch, bounded) {
  const { hardness, weight } = knobs;
  const { kind, key, accent, sharp } = token;
  const length = end - start;
  const [root, colour] = VOWELS[key] ?? [PLOSIVES[key] ?? 160, 1050];
  const voiced = kind === "vowel" || kind === "voiced";
  const attack = Math.max(1, Math.min(length * 0.24, SAMPLE_RATE * (sharp ? 0.0008 : 0.005)));
  const release = Math.max(1, Math.min(length * 0.31, SAMPLE_RATE * 0.014));
  const body = root * (1.45 - weight * 0.81) * pitch;
  const gain = (accent ? (bounded ? 1.45 : 1.65) : 1) * (sharp ? (bounded ? 1.18 : 1.32) : 1);
  const noiseStep = filterStep(bounded ? 1700 + hardness * 5100 : 2000 + hardness * 14_000);
  const secondStep = filterStep(2600 + hardness * 4300);
  const slowStep = filterStep(FRICATIVES[key] ?? 310);
  const dryNoise = hardness * hardness * (bounded ? 0.045 : 0.55);
  const floor = bounded ? 0.09 : 0.025;
  const levelRange = bounded ? 1.03 : 1.45;
  const colourFilter = voiced ? bandPass(colour * (0.81 + hardness * 0.56), 2.4) : null;
  let low = 0;
  let smoothed = 0;
  let slow = 0;
  let phase = 0;

  for (let frame = start; frame < end; frame++) {
    const offset = frame - start;
    const position = offset / length;
    const height = 1 - readStroke(frame / Math.max(1, dryLength - 1));
    const level = floor + levelRange * height ** 1.65;
    const slope = kind === "plosive" ? 1.65 - position * 1.12 : 1.08 - position * 0.16;
    phase += body * (0.67 + height * 1.04) * slope / SAMPLE_RATE;
    phase -= Math.floor(phase);
    const sine = Math.sin(TAU * phase);
    let sound;

    if (voiced) {
      const colourTone = colourFilter(2 * phase - 1);
      sound = sine * 0.68 + colourTone * (0.6 + hardness * 0.74);
    } else {
      const noise = 2 * random() - 1;
      low += noiseStep * (noise - low);
      smoothed = bounded ? smoothed + secondStep * (low - smoothed) : low;
      slow += slowStep * (smoothed - slow);
      const shapedNoise = (smoothed - slow * 0.78) * (1 - dryNoise) + noise * dryNoise;
      if (kind === "fricative") {
        sound = shapedNoise * 1.37 + sine * (key === "z" || key === "w" ? 0.32 : 0.06);
      } else {
        const burst = Math.exp(-position * (5.4 + hardness * 6));
        sound = (sine * (0.72 + weight * 0.52) + shapedNoise * (0.85 + hardness * 0.75)) * burst;
      }
    }

    const fade = Math.min(1, offset / attack, (length - 1 - offset) / release);
    samples[frame] = sound * level * gain * fade;
  }
}

function room(samples, dryLength, tail) {
  const tailFrames = samples.length - dryLength;
  if (tailFrames < 2) return;
  const delays = [0.019, 0.031, 0.047].map(seconds =>
    Math.max(1, Math.min(Math.round(seconds * SAMPLE_RATE), Math.floor(tailFrames / 2))));
  const reflection = 0.092 + tail * 0.13;
  const fadeFrames = Math.min(tailFrames, Math.round(SAMPLE_RATE * 0.016));
  for (let frame = delays[0]; frame < samples.length; frame++) {
    let wet = 0;
    for (const delay of delays) {
      if (frame >= delay) wet += samples[frame - delay];
    }
    const endFade = Math.min(1, (samples.length - 1 - frame) / fadeFrames);
    samples[frame] = (samples[frame] + wet * reflection) * endFade;
  }
}

function render(settings, bounded = false) {
  const tokens = tokenize(settings.text);
  if (!tokens.length) throw new RangeError("Enter at least one letter from A to Z.");
  const knobs = cleanKnobs(settings);
  const units = tokens.map(token => durationOf(token, knobs.weight));
  const drySeconds = units.reduce((total, seconds) => total + seconds, 0);
  const tailSeconds = knobs.tail * (0.085 + knobs.tail * 0.48);
  const naturalSeconds = drySeconds + tailSeconds;
  const durationMs = between(settings.durationMs, MIN_DURATION_MS, MAX_DURATION_MS,
    clamp(naturalSeconds * 1000, MIN_DURATION_MS, MAX_DURATION_MS));
  const samples = new Float32Array(Math.round(durationMs * SAMPLE_RATE / 1000));
  const dryLength = Math.round(samples.length * drySeconds / naturalSeconds);
  const random = seededRandom(settings.seed);
  const readStroke = envelopeReader(prepareStroke(settings.stroke));
  const pitch = 2 ** (between(settings.pitchSemitones, -3, 3, 0) / 12);

  let time = 0;
  let start = 0;
  for (const [index, token] of tokens.entries()) {
    time += units[index];
    const end = Math.round(dryLength * time / drySeconds);
    if (token.kind !== "pause") {
      renderToken(samples, start, end, dryLength, token, random, readStroke, knobs, pitch, bounded);
    }
    start = end;
  }
  room(samples, dryLength, knobs.tail);
  return samples;
}

export function synthesizeV1(settings) {
  return render(settings);
}

export function synthesizeV2(settings) {
  const samples = render(settings, true);
  let squares = 0;
  for (const sample of samples) squares += sample * sample;
  const rms = Math.sqrt(squares / samples.length);
  if (rms === 0) return samples;

  const gain = Math.min(32, 0.14 / rms);
  const knee = 0.70;
  const headroom = 0.25;
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] * gain;
    const magnitude = Math.abs(sample);
    samples[i] = magnitude <= knee ? sample
      : Math.sign(sample) * (knee + headroom * Math.tanh((magnitude - knee) / headroom));
  }
  return samples;
}
