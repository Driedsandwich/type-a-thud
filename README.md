# Type a Thud

## About

Type a Thud turns sound words and optional drawn contours into short, synthesized effects for games, animations, or audio sketches. It plays the original and five variations in the browser and exports the selected sound as a WAV.

## Try it

Keep the folder together and open `index.html` directly. Press **Play** to hear the loaded example and see its waveform. Choose a variation preview to hear it and select it for WAV download.

To deploy on GitHub Pages, publish the contents of this folder from the repository’s publishing source. The site uses relative links and needs no build step or dependencies.

## How it works

Type a sound word using A–Z. Repeat letters to stretch a sound, use capitals for emphasis, add a space or hyphen for a pause, or add ! for a sharper attack. Draw a line to change pitch and loudness over time, or use **Edit points** to enter points with the keyboard. Type a Thud builds the sound from scratch in your browser and exports mono PCM WAV files.

## How testing shaped it

| Signal measurement | v1 | v2 |
| --- | ---: | ---: |
| Clipping count (rate) | 587 (0.587) | 0 (0) |
| Near-silence count (rate) | 65 (0.065) | 0 (0) |
| High-frequency flag count (rate) | 470 (0.47) | 18 (0.018) |
| Minimum peak (dBFS) | -33.485505 | -11.86998 |
| Maximum peak (dBFS) | 14.713365 | -0.44553 |
| Peak level spread (dB) | 48.19887 | 11.42445 |

- A soft limiter and lower maximum gain on accents helped keep peaks below full scale.
- Bounded whole-sound gain raised quiet effects toward a target level.
- Extra filtering and less unfiltered noise reduced the number of high-frequency flags.
- The quietest peak rose after v2 lifted low-level sounds.
- The loudest peak fell below full scale with the v2 dynamics changes.
- The combined changes narrowed the span between the quietest and loudest peaks.

The builder ran these automated signal tests on generated inputs. No user studies were conducted for the benchmark, and the changes were measured together. [Testing notes](TESTING.md)

## For AI agents

- Find invocation instructions and an example in [llms.txt](llms.txt).
- Read the tool’s input and output definitions in the [API JSON Schema](api/synthesize_foley.json).
- Run the local Node.js stdio server from the [MCP folder](mcp/).

## Prior work

Sound Sketchpad is the closest earlier workflow. It synthesizes effects from natural-language descriptions in the browser and exports WAVs. Type a Thud maps sound-word spelling and a drawn stroke to audio. [Sound Sketchpad repository](https://github.com/pisan-labs/sound-sketchpad)

- Beepscript synthesizes sounds with a dedicated text notation. Type a Thud accepts a sound word and a sketch. [Beepscript](https://beepscript.com/)
- SketchSynth maps drawing features to audio controls and demonstrated them in Ableton Live. Type a Thud uses a stroke to shape a typed sound word and exports the result in-browser. [SketchSynth paper](https://nime.org/proceedings/2023/nime2023_95.pdf#page=1)
- SkAT-VG used vocal imitation and gestures to create synthetic sounds. Type a Thud starts with typed imitation and a drawn contour. [SkAT-VG project summary](https://cordis.europa.eu/article/id/197533-audio-sketching-goes-high-tech)
- The FoleyForge research project edits existing sound effects from instructions. [FoleyForge research paper](https://arxiv.org/abs/2611.08695)
- FOLEY//FORGE MK-I offers a downloadable workstation and asset pack. [FOLEY//FORGE MK-I](https://signaldeck.itch.io/foleyforge-mk-i-procedural-foley-sfx-workstation-96-audio-assets)
- Foley Forge offers custom audio production services and sample packs. [Foley Forge services](https://ckim6411.wixsite.com/foley-forge)

## Credits

Built by a solo student entrant. AI coding agents (OpenAI Codex) wrote the code and screen mock-ups under the entrant's direction. Claude Code (Anthropic) coordinated the agents, re-ran and reviewed the tests and screenshots, and recorded the demo video.

The browser uses native Web APIs, and the command-line tools use Node.js built-ins. Node.js is MIT-licensed and lists its bundled components’ licences. [Node.js licence](https://github.com/nodejs/node/blob/main/LICENSE)

## License

[MIT](LICENSE)
