# Type a Thud v2

The five numbered fixes follow the supplied first-time visitor and judge review, “§6. Top five fixes.”

| Fix | What changed | How it was verified | Status |
| --- | --- | --- | --- |
| 1. “Explain the type, draw, and play workflow in the intro.” | The intro tells visitors to type a sound word, draw a line to shape it, and press Play to hear the sound made in their browser. | The site test checks the three steps in order in the intro. | Done |
| 2. “Put the drawing instruction at the top of the grid where visitors first look.” | “Draw across the grid to shape the sound” now heads the grid. **Edit points** still opens the keyboard inputs immediately below. | A site test checks the heading is before the canvas. A simulated Enter key event sets a point using the existing keyboard inputs. | Done |
| 3. “Make the `THUD` the clearest peak in the default stroke and rendered waveform.” | The seven default points in `app.js` give `zwoosh-THUD` one main rise near the H. | The site test checks the stroke and rendered canvas peaks using the real preset and synthesis code. The maximum absolute audio sample is 0.947 at 72.9% of the waveform, 4.44 times the maximum in the first 55%. | Done |
| 4. “Explain when the variations appear and what tapping one does.” | The preview instructions explain that Play generates the previews and that choosing one both plays it and selects it for WAV download. | The site tests check the linked instructions, five previews after Play, playback and selection of a variation, and byte-for-byte WAV export of that variation. | Done |
| 5. “Give the variation previews enough room to compare on a 360 px screen.” | Five previews use two equal-width columns at widths up to 460 px. The waveform area is 33 px high in each card. | A site test checks the mobile breakpoint and shrinkable canvas styles. The rendered 360 px layout and horizontal scrolling are unverified in a browser. | Partial |
| Favicon | Both HTML entry points declare `<link rel="icon" href="data:,">`. | The site test checks the declarations. Browser requests are unverified. | Done |
| Product name | The product displays as **Type a Thud**. The package and MCP server use `type-a-thud`. The API description uses the new name and the tool identifier remains `synthesize_foley`. The three similarly named prior projects have standalone descriptions. | The site and MCP tests check the relevant names. A text search found the old name only in those prior-work citations outside `core/` and `bench/`. | Done |
| Preserve `core/`, `bench/`, and existing tests | All original cases are retained. The MCP test uses temporary file-backed streams for the subprocess and keeps its protocol and WAV assertions. | Recursive byte comparisons of the two directories against the input found no differences. All individual tests passed. | Done |
| Preserve static and accessible operation | The site uses relative local assets, the same direct-file module fallback, native keyboard controls, and the existing cool palette. The stylesheet has no animations or transitions. | Site tests check relative asset paths, embedded module parity, relevant WCAG 2.2 AA contrast thresholds, and keyboard point entry with simulated DOM events. Browser confirmation of direct-file and subfolder loading, keyboard navigation, and reduced motion is unverified. | Partial |

## Test results

Node.js v26.13.0 ran both commands. In this sandbox the default reporter counted one result per test file. The second run reported each individual case.

| Command | Tests | Suites | Pass | Fail | Cancelled | Skipped | Todo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `node --test` | 4 | 0 | 4 | 0 | 0 | 0 | 0 |
| `node --test --test-isolation=none` | 21 | 0 | 21 | 0 | 0 | 0 | 0 |

Chromium could not start in the sandbox. It reported “shutdown: Operation not permitted.” WebKit also failed during browser IPC setup. The Node site tests use simulated DOM, canvas, and audio APIs for interaction checks. No browser tests ran. Real audio playback and live GitHub Pages deployment are unverified.

[Site tests](test/site.test.js) · [MCP test](test/mcp.test.js)
