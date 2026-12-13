# Signal benchmark

From the `files` folder, run `node bench/run.js`. It prints the results and rewrites [RESULTS_v1_v2.json](RESULTS_v1_v2.json). The recorded run used Node v26.13.0, seed `7262026`, and `1000` identical inputs per version.

| Signal measurement | v1 | v2 |
| --- | ---: | ---: |
| Clipping count (rate) | 587 (0.587) | 0 (0) |
| Near-silence count (rate) | 65 (0.065) | 0 (0) |
| High-frequency flag count (rate) | 470 (0.47) | 18 (0.018) |
| Minimum peak (dBFS) | -33.485505 | -11.86998 |
| Maximum peak (dBFS) | 14.713365 | -0.44553 |
| Peak level spread (dB) | 48.19887 | 11.42445 |

The generator draws letter strings with occasional capitals, repeats, pauses and sharp attacks, zero or more random stroke points, random knob values, and per-sound seeds. It uses natural durations. The metrics operate on the float samples before WAV encoding.

- Clipping means at least one absolute sample of `1` or above.
- Near-silence means whole-file RMS below `0.025`.
- The high-frequency flag means more than `0.12` of spectral energy above `8000` Hz. The in-house radix-2 FFT sums one-sided energies across zero-padded, periodic Hann windows of `1024` frames with a `512`-frame hop. Energy is summed before calculating the share.
- Peak spread is the maximum minus minimum of each sound's peak level in dBFS. A positive float peak in dBFS exceeds full scale.

These are automated signal measurements. Listening quality and user preference are unmeasured.
