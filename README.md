# ChemLab Studio

[![CI](https://github.com/MartinWerner6777/Chem/actions/workflows/ci.yml/badge.svg)](https://github.com/MartinWerner6777/Chem/actions/workflows/ci.yml) [![Live demo](https://img.shields.io/badge/demo-134252.vercel.app-0b0b0b?logo=vercel)](https://134252.vercel.app)

A compact browser workspace for molecular visualization, lab setup design, spectroscopy, stoichiometry and process economics. Every calculation runs locally in the browser. The only network calls go to the public PubChem API and, if you connect it, the Claude API.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest suite
npm run build    # production build in dist/
```

Node 20 or newer is required. The first `npm run dev` copies the RDKit WebAssembly build into `public/rdkit`.

## Modules

| Module | What it does |
| --- | --- |
| Molecular Studio | Ketcher 2D editor, 3Dmol.js viewer with distance and angle measurement, PubChem search by name, formula, SMILES, InChIKey or CID, functional group highlighting, exports to PNG, SVG, SDF, MOL and JSON |
| PyMolPredict | RDKit descriptors, ESOL solubility with a term by term breakdown, Lipinski and Veber checks, bioavailability radar, batch screening with CSV and Python export |
| Lab Designer | 18 apparatus types on an SVG canvas with pan, zoom, rotation, tubing and labels, layered liquids with free colours, five ready setups (titration, reflux, vacuum filtration, gas absorption, extraction), undo and redo, export to SVG, PNG at 4x and JSON |
| SpectraMatch | CSV, TSV and TXT import with German decimal commas, Savitzky Golay and moving average smoothing, asymmetric least squares and polynomial baselines, peak picking with prominence, FWHM and area, IR and ¹H NMR assignment from correlation tables ranked by the groups present in the structure, linear and polynomial regression with standard errors, titration endpoint, kinetics and Beer Lambert calibration |
| Stoichiometry | Equation balancer on exact rational arithmetic, molar mass with hydrates and charges, molarity, dilution, limiting reagent, exact pH, ideal gas law, each with every intermediate step |
| Periodic Table | All 118 elements, shell diagrams, heatmaps for electronegativity, radius, ionization energy and more |
| Process Economics | Levelized cost of green hydrogen and green ammonia against a grey SMR benchmark with CO₂ price, cost structure, electricity price sweep with break even point, CO₂ parity price and a ±20 % tornado sensitivity, CSV and JSON export |
| Lab Report | Printable A4 summary of the session with compound data, structure, peak table, apparatus diagram, cost scenario and free observations, export to PDF via the print dialog or to Markdown |
| Assistant | Side panel backed by Claude that sees the active molecule, spectrum peaks and module state, streams answers and shows exactly which context it sends |

The active molecule travels between modules. Send it to PyMolPredict for descriptors, to Stoichiometry as a formula, to the Lab Designer as a flask label or to the assistant as context.

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl K or ⌘ K | Command palette |
| Ctrl J or ⌘ J | Assistant |
| Alt 1 to Alt 8 | Switch module |
| Delete, Ctrl Z, Ctrl Shift Z, Ctrl D | Remove, undo, redo and duplicate in the Lab Designer |

## Assistant and privacy

The assistant is off until you connect it. There are two ways.

1. **Own API key.** Paste an Anthropic key in the panel settings. It stays in `sessionStorage` and is gone when the tab closes, unless you tick "Remember on this device", which moves it to `localStorage`. Requests go straight from the browser to the Anthropic API.
2. **Backend proxy.** Point the panel at any endpoint that speaks the Anthropic Messages API and adds the key on the server. The browser never holds a key. This is the right choice for any shared or public deployment.

Default model is Claude Opus 5.5, Sonnet 5.5 and Haiku 5.5 are selectable. Direct requests enable server side refusal fallback, a refusal is shown as such and never replaced with a made up answer. The panel lists the context it attaches and lets you switch each part off. Messages and that context are processed by Anthropic in the USA, so do not send personal data or confidential results. Without a configured key or proxy the panel explains the setup and shows no answers at all.

## Engineering notes

Equation balancing computes the null space of the element and charge matrix with BigInt fractions, so redox equations never pick up floating point drift. The weak acid pH solver uses the full cubic charge balance including water autoionization instead of the square root shortcut. The asymmetric least squares baseline solves its pentadiagonal system with an LDLᵀ factorisation in linear time. Peak areas integrate down to the valley on each side, so overlapping bands are not counted twice. Levelized costs use the capital recovery factor with a discounted mid life stack replacement.

RDKit runs as WebAssembly. PubChem requests pass through a queue that keeps below the five requests per second that PubChem asks for, with caching and retry on busy responses. Fonts are bundled locally, so the app makes no request to Google Fonts. The Ketcher editor is large and loads only when the 2D editor is opened.

## Tests

`npm test` runs 44 Vitest cases covering formula parsing, molar mass, equation balancing, dilution, pH, ESOL against RDKit in Node, Savitzky Golay, baselines, peak areas, regression and the cost models.

## Limits

ESOL is the original Delaney regression and is least reliable for small polar molecules and salts. IR and NMR assignments are correlation table candidates, not a structure elucidation. Spectra in the sample set are simulated from literature band positions. Cost figures are screening estimates in real terms without subsidies, grid fees or taxes.

## Data sources and licences

Atomic weights follow the IUPAC 2021 conventional values. Further element properties come from the PubChem periodic table via the MIT licensed `periodic-table-data` package. Ketcher is Apache 2.0 by EPAM, RDKit is BSD licensed, 3Dmol.js is BSD licensed, Recharts is MIT licensed.
