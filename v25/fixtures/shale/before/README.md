# Offcut shop

The shop cuts rectangular backing panels from plain, unmarked stock. Either
orientation is acceptable. Each length is a whole number of millimetres.
Panels are rectangular even if the frame has an asymmetric rebate.

* `blanks.dimensions` takes an opening width and height (100–2400 each)
  and two net allowances [across, down] in the range −20 to 80. It returns
  the two finished edge lengths.
* A job is [opening, lips, clearance]. The opening is [width, height] as
  above. Lips are [left, top, right, bottom] in the range 0–40. Fitting
  clearance is 0–10 on each side and is deducted after the lips are added.
* For storage, each bay is [width, depth] in the range 100–3000. Bay lists
  contain 1–12 bays in order of preference. A panel must lie flat.
* For cutting runs, a sheet is [width, length] in the range 100–5000 and
  a blade takes 0–6 per interior cut. Count only grids of identical pieces
  oriented alike. No cut loss is charged at a sheet edge.
* Packing pads add 0–25 per edge. Hanging wire stock and edge tape are
  measured without pads. A reel holds 1000–50000 of tape and a joint
  needs 0–30 of overlap per panel.

All bounds are inclusive. Bay numbering starts at one.
