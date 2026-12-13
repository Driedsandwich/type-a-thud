# Notes

## How to open the demo

Publish the contents of this folder on a static host such as GitHub Pages, keeping the relative directory layout, or open `index.html` directly from the complete local folder. The hosted demo imports the two core ES modules from relative paths. The direct-file entry uses the same module sources embedded in `index.html`, imported through Blob URLs. If the core sources are updated, refresh the matching embedded copies.

The sample loads as editable settings and a stroke. Press Play to generate and hear it, then choose a variation to play it and select it for WAV download. Download WAV exports the sound shown in the waveform, or renders the updated original if settings have changed since playback. Use Edit points for keyboard entry and optional duration.

See the [v2 change log](CHANGES_v2.md) for verification of the current demo.

## Core and benchmark limits

- The UI and MCP accept up to 48 characters using A–Z, spaces, hyphens and exclamation marks. The letter mapping is heuristic. Other letters within A–Z use a generic voiced sound. The stroke is represented as height over time, with linear interpolation and one height per timestamp. Caps and stroke height shape local dynamics, while v2 adjusts the overall level.
- Sound lengths are 120–2500 ms, rounded to the nearest sample, including room reflections. Tight requested lengths can compress several sounds or pauses into a small window. The room is a short synthetic delay network. Rendering runs on the browser's main thread. Latency and performance on devices are unknown.
- The browser and Node use the same core, random number generator and WAV encoder. Same-engine deterministic output was tested in Node. Floating-point equality across browsers and Node is unverified. An audio device can resample for playback.
- The synthetic corpus is for regression measurement. The thresholds are heuristic, and the high-frequency flag can include intentional brightness. Corpus results alone cannot establish perceived quality, real-world input coverage, or the effect of each bundled v2 change.
- The MCP server is a small dependency-free stdio implementation for protocol revisions 2025-11-25 and 2025-06-18. The subprocess test exercised the 2025-11-25 handshake, listing, successful call and validation error. Behaviour in a third-party MCP client and negotiation of 2025-06-18 are unverified. The base64 WAV travels inline. [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#stdio) · [MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)

## Libraries and assets

- No third-party runtime packages, audio samples, fonts, images, or other asset files are included. Synthesis, the FFT, and WAV encoding are implemented in this project. All presets are authored here.
- The Node tooling uses platform built-ins only. Node.js is MIT-licensed and its distribution lists the licences of bundled components in its licence file. The browser uses native Web APIs. [Node.js licence](https://github.com/nodejs/node/blob/main/LICENSE)
- The project code is distributed under the [MIT licence](LICENSE).
