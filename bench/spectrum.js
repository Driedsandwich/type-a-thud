import { SAMPLE_RATE } from "../core/synth.js";

export const FFT_SIZE = 1024;
export const HOP_SIZE = FFT_SIZE / 2;
export const HIGH_HZ = 8000;

const window = Float64Array.from({ length: FFT_SIZE }, (_, i) =>
  0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT_SIZE));
const cosine = Float64Array.from({ length: HOP_SIZE }, (_, i) =>
  Math.cos(-2 * Math.PI * i / FFT_SIZE));
const sine = Float64Array.from({ length: HOP_SIZE }, (_, i) =>
  Math.sin(-2 * Math.PI * i / FFT_SIZE));
const reverse = Uint16Array.from({ length: FFT_SIZE }, (_, i) => {
  let result = 0;
  for (let mask = FFT_SIZE / 2; mask >= 1; mask >>= 1) {
    result = (result << 1) | (i & 1);
    i >>= 1;
  }
  return result;
});

function fft(real, imaginary) {
  for (let width = 2; width <= FFT_SIZE; width *= 2) {
    const half = width / 2;
    const step = FFT_SIZE / width;
    for (let start = 0; start < FFT_SIZE; start += width) {
      for (let i = 0; i < half; i++) {
        const low = start + i;
        const high = low + half;
        const twiddle = i * step;
        const x = real[high] * cosine[twiddle] - imaginary[high] * sine[twiddle];
        const y = real[high] * sine[twiddle] + imaginary[high] * cosine[twiddle];
        real[high] = real[low] - x;
        imaginary[high] = imaginary[low] - y;
        real[low] += x;
        imaginary[low] += y;
      }
    }
  }
}

export function highFrequencyShare(samples) {
  const real = new Float64Array(FFT_SIZE);
  const imaginary = new Float64Array(FFT_SIZE);
  let total = 0;
  let high = 0;
  for (let start = -HOP_SIZE; start < samples.length; start += HOP_SIZE) {
    for (let i = 0; i < FFT_SIZE; i++) {
      real[reverse[i]] = (samples[start + i] ?? 0) * window[i];
    }
    imaginary.fill(0);
    fft(real, imaginary);
    for (let bin = 0; bin <= HOP_SIZE; bin++) {
      const multiplicity = bin === 0 || bin === HOP_SIZE ? 1 : 2;
      const power = multiplicity * (real[bin] ** 2 + imaginary[bin] ** 2);
      total += power;
      if (bin * SAMPLE_RATE / FFT_SIZE > HIGH_HZ) high += power;
    }
  }
  return total > 0 ? high / total : 0;
}
