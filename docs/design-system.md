# CHEMLAB X design system

Every colour, size and radius in the app comes from `src/index.css`. Components live in `src/components/ui.tsx`. Nothing in a module defines its own colour or type size.

## The idea

A workbench, not a dashboard. A cool grey frame holds the navigation, the work itself sits on a white sheet. Regions are separated by hairlines and space rather than by stacked cards, so a page reads as one surface. The compound you work on sits above the navigation and stays visible everywhere, because Properties, Spectra, Calculations and Report all read from it.

Two directions were rejected. A print like white page with a plum accent looked like a paper and left no room for controls. A docked instrument layout in graphite with amber was too close to the old near black with cyan that was turned down.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| frame | #e6eaef | #1a1f27 | area around the sheet |
| panel | #ffffff | #232a33 | the sheet itself |
| sunken | #f4f6f9 | #1d232b | results, quiet blocks |
| line | #dce2e9 | #37414d | hairlines between regions |
| control | #8391a2 | #738191 | border of a control |
| fg | #16202c | #e8ecf1 | text |
| muted | #526070 | #aab5c2 | secondary text |
| accent | #12406e | #93bdea | links, selection, the one primary button |

Contrast on its own background, measured against WCAG AA, which asks for 4.5 for text and 3 for a control or a graphical mark.

| Pair | Light | Dark |
|---|---|---|
| fg on panel | 15.5 | 12.8 |
| muted on panel | 7.2 | 7.5 |
| accent on panel | 10.1 | 8.0 |
| white on accent | 10.1 | n/a, dark mode writes #10233a on the accent, 8.0 |
| control on panel | 3.1 | 3.4 |
| ok, warn, err on panel | 4.6 to 6.9 | 5.9 to 8.6 |

## Charts

Five series colours, in this order, from a palette checked with a colour vision simulator for all adjacent pairs.

| Slot | Light | Dark |
|---|---|---|
| s1 | #1f66b0 | #4f93db |
| s2 | #c27803 | #c98a1b |
| s3 | #a3407f | #b067b5 |
| s4 | #1a8f5a | #6e9a2f |
| s5 | #6a56b8 | #d8658a |

Rules. One axis per chart, never two scales. A legend as soon as there are two series, plus direct labels where they fit. Lines are 2 px, fills keep a 2 px gap so neighbours stay apart. Axis and label text uses the text tokens, never the colour of a series. Every chart carries a short description for screen readers and the same numbers appear as a table below it.

## Type

IBM Plex Sans throughout, IBM Plex Mono only for structure codes. Seven sizes, nothing below 12 px, with tabular figures so columns of numbers line up.

## Controls

Height 36 px, 44 px on a touch screen. One primary button per page at most. Inputs carry a visible label, never a placeholder as the label. Focus is a 2 px accent outline with an offset, and it is never removed.

## Layout

A page is a header with title, actions and optional tabs, then one scrolling area. Wide screens put the working area left and a column of facts or settings right. Below 1024 px that column moves under the content, below 768 px the navigation becomes a tab bar at the bottom with the rest under More.
