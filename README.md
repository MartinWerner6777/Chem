# ChemLab Studio

A compact browser workspace for molecular visualization, lab setup design, spectroscopy and computational chemistry. Everything numeric runs locally, the only network calls go to the public PubChem API and, if you configure it, an AI provider of your choice.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest suite for the chemistry core
npm run build    # production build in dist/
```

Node 20 or newer is required.

## Modules

| Module | What it does |
| --- | --- |
| Molecular Studio | Ketcher 2D editor, 3Dmol.js viewer with distance and angle measurement, PubChem search by name, formula, SMILES, InChIKey or CID, exports to PNG, SVG, SDF, MOL and JSON |
| PyMolPredict | RDKit descriptors, ESOL solubility with a term by term breakdown, Lipinski and Veber checks, bioavailability radar, batch screening with CSV and Python export |
| Stoichiometry | Equation balancer on exact rational arithmetic, molar mass with hydrates and charges, molarity, dilution, limiting reagent, exact pH, ideal gas law, each with every intermediate step |
| Periodic Table | All 118 elements, shell diagrams, heatmaps for electronegativity, radius, ionization energy and more |

## Engineering notes

Equation balancing computes the null space of the element and charge matrix with BigInt fractions, so redox equations never pick up floating point drift. The weak acid pH solver uses the full cubic charge balance including water autoionization instead of the square root shortcut. RDKit runs as WebAssembly and is copied to `public/rdkit` on install. PubChem requests pass through a queue that keeps below the five requests per second that PubChem asks for, with caching and retry on busy responses. Fonts are bundled locally, so the app makes no request to Google Fonts.

## Data sources

Atomic weights follow the IUPAC 2021 conventional values. Further element properties come from the PubChem periodic table via the MIT licensed `periodic-table-data` package. Ketcher is Apache 2.0 by EPAM, RDKit is BSD licensed, 3Dmol.js is BSD licensed.
