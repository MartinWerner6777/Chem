# CHEMLAB X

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

## Pages

| Page | What it does |
| --- | --- |
| Start | The compound you work on, saved experiments and a list of tasks that lead straight to the right page |
| Structure | Search PubChem by name, formula, SMILES, InChIKey or CID, draw a structure in Ketcher, look at it in 2D and 3D, mark functional groups, export to PNG, SVG, SDF, MOL and JSON |
| Properties | RDKit descriptors, solubility with a term by term breakdown, the rule of five and Veber, the typical ranges of an oral drug, and the same for a whole list of structures with CSV and Python export |
| Spectra | Import CSV, TSV and TXT with decimal commas, smooth, correct the baseline, find peaks with height, width and area, assign IR and ¹H NMR bands against the known structure and mark the bands it cannot explain, fit curves, read a titration endpoint, kinetics and a calibration line |
| Calculations | Balance equations on exact rational arithmetic, molar mass with hydrates and charges, weighing in, concentration, dilution, dilution series, yield, pH and the ideal gas law, each with every intermediate step |
| Apparatus | 18 pieces of glassware on a canvas with pan, zoom, rotation, tubing and labels, layered liquids, five ready setups, undo and redo, export to PNG, SVG and a file that can be reopened |
| Report | Printable A4 page with compound, apparatus drawing, peak table, cost scenario and your own observations, saved as PDF through the print dialog or as Markdown |
| Elements | All 118 elements with shell diagrams and maps of electronegativity, radius, ionisation energy and more |
| Process cost | Levelized cost of green hydrogen and ammonia against the fossil route, cost structure, the electricity price at which it breaks even, the CO₂ price at parity and a sensitivity of every assumption |

The compound you pick on Start or Structure stays visible above the navigation and every other page works with it.

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl K or ⌘ K | Search and commands |
| Alt 0 to Alt 8 | Switch page |
| Delete, Ctrl Z, Ctrl Shift Z, Ctrl D | Remove, undo, redo and duplicate on the apparatus canvas |

## Design

The interface follows one design system, written down in [docs/design-system.md](docs/design-system.md) and defined in `src/index.css`. Light and dark theme, contrast to WCAG AA, and a layout that works from a phone to a wide screen.

## Engineering notes

Equation balancing computes the null space of the element and charge matrix with BigInt fractions, so redox equations never pick up floating point drift. The weak acid pH solver uses the full cubic charge balance including water autoionization instead of the square root shortcut. The asymmetric least squares baseline solves its pentadiagonal system with an LDLᵀ factorisation in linear time. Peak areas integrate down to the valley on each side, so overlapping bands are not counted twice. Levelized costs use the capital recovery factor with a discounted mid life stack replacement.

RDKit runs as WebAssembly. PubChem requests pass through a queue that keeps below the five requests per second that PubChem asks for, with caching and retry on busy responses. Fonts are bundled locally, so the app makes no request to Google Fonts. Your work stays in the browser and nothing is uploaded. The Ketcher editor is large and loads only when the 2D editor is opened.

## Tests

`npm test` runs 80 Vitest cases covering formula and ion notation, CSV import,, molar mass, equation balancing, dilution, pH, ESOL against RDKit in Node, Savitzky Golay, baselines, peak areas, regression and the cost models.

## Limits

ESOL is the original Delaney regression and is least reliable for small polar molecules and salts. IR and NMR assignments are correlation table candidates, not a structure elucidation. Spectra in the sample set are simulated from literature band positions. Cost figures are screening estimates in real terms without subsidies, grid fees or taxes.

## Data sources and licences

Atomic weights follow the IUPAC 2021 conventional values. Further element properties come from the PubChem periodic table via the MIT licensed `periodic-table-data` package. Ketcher is Apache 2.0 by EPAM, RDKit is BSD licensed, 3Dmol.js is BSD licensed, Recharts is MIT licensed.
