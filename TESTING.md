# Testing and iteration

The builder ran these automated signal tests. No human user tests were conducted.

1. **v1.** Implemented direct letter, stroke and knob mapping, including room reflections. The raw float samples went straight to measurement.
2. **Baseline.** Ran `node bench/run.js --v1-only` on `1000` generated inputs at seed `7262026`. It printed clipping `587` (`0.587`), near-silence `65` (`0.065`), the high-frequency flag `470` (`0.47`), and peak spread `48.19887` dB. The run showed that direct mapping could produce both quiet and over-full-scale effects and that substantial energy above `8000` Hz was common by this threshold.
3. **v2.** Added whole-sound RMS normalisation towards `0.14` with a bounded gain and a soft limiter. Narrowed pre-limiter level and accent ranges and constrained the fricative and transient noise path with extra low-pass filtering and less unfiltered noise.
4. **Paired retest.** Ran `node bench/run.js` with the same inputs. The v1 row reproduced the baseline. The v2 row printed clipping `0` (`0`), near-silence `0` (`0`), the high-frequency flag `18` (`0.018`), and peak spread `11.42445` dB. Some sounds still crossed the high-frequency threshold. The changes were measured together, so their individual effects are unknown. [Benchmark results and thresholds](bench/RESULTS.md)

`node --test` passed the known-case tests for synthesis, WAV encoding, FFT energy placement, and the MCP subprocess. A separate Node smoke check passed the demo flow with stubs for DOM, canvas, audio, and download. Browser rendering and human listening were unverified.

## Re-check on the builder's Mac (Claude Code, 2026-12-13)

The coding agents' sandbox could not start Chromium, so Claude Code re-ran the checks on the builder's Mac.

`node --test`: 21 tests, 21 passed, 0 failed, 0 skipped. Pages were served locally and also opened directly from the files (file://). At 1440 px and 360 px wide, Chromium reported no console errors and no horizontal overflow, and the main button worked in both widths. The button checked was **Play**. After Play the audio context was running, and the downloaded WAV was RIFF/WAVE, 44.1 kHz, 16-bit mono, 1.051 s long, with RMS 0.136.
