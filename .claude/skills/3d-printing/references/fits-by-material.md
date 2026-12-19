# Fits by Material

How the material of a printed part changes the fit it gets: the rigid
filaments (PLA, PETG, ABS, ASA, nylon), flexible TPU, and a TPU part that
must stretch over a rigid part and hold on. Every figure is per side unless
it says otherwise, for FDM with a 0.4 mm nozzle, and every figure is a
starting point: print the test the section names before the real part.

## Contents

1. What changes with the material
2. Rigid materials: PLA, PETG, ABS, ASA and nylon
3. TPU: how it prints
4. TPU fits
5. Who carries the fit
6. Worked example: a TPU sleeve that grips a PLA box
7. Heat-set inserts by material
8. Where the sources disagree, and what this file keeps
9. Sources

## 1. What changes with the material

- **The clearance of a rigid pair does not.** No filament maker and no lab
  test found gives PETG, ABS, ASA or nylon another clearance than PLA. The
  fit table of `rhino3d-modeling` (`references/3d-printing-fits.md`) holds
  for all of them.
- **Shrink does.** ABS, ASA and nylon come out smaller than their model by
  more than PLA and PETG, and over a long part that is more than any
  clearance. It is set in the slicer, not in the model (section 2).
- **TPU is another case.** It stretches, it prints oversize, and it can hold
  on to a rigid part by stretching over it, a fit no rigid pair has. It has
  its own table (section 4).

## 2. Rigid materials: PLA, PETG, ABS, ASA and nylon

The fit table, per side, FDM: press 0 to 0.05, snug 0.10 to 0.15, removable
0.20, sliding 0.30 to 0.40, printed in place 0.40 to 0.50 mm. Published PLA
figures sit inside the same spread: a university makerspace gives snug 0.15
to 0.20, sliding 0.20 to 0.25 and loose 0.30 to 0.40 for Prusa printers;
Snapmaker gives press 0 to 0.05 smaller, snug 0.1 to 0.2, sliding 0.3 to 0.5.

How much a printed part shrinks:

| Material | Shrink of a printed part | Molded test bars (data sheets) | Notes |
| --- | --- | --- | --- |
| PLA | 0.35% | 0.1 to 0.3% | Stable; the reference material |
| PETG | 0.4% | 0.2 to 0.5% | Strings: clean the strings off faces that meet |
| ABS | about 0.7% | 0.4 to 0.7% | Prusa gives 1 to 2%; warps on long parts |
| ASA | about 0.7% | 0.4 to 0.7% | As ABS |
| Nylon (PA6, CoPA) | no printed figure found | 0.3 to 0.8% | Grows again with moisture, see below |

The printed figures are the shrink factors CNC Kitchen had to set on one
printer to print parts to size. Model every part at its true size and set
the slicer's shrink factor for the material after a calibration print
(Cura and OrcaSlicer have one). Over 100 mm, 0.7% is 0.7 mm: more than a
sliding fit's whole gap, which is why a long ABS part that must fit a long
PLA part needs it.

Nylon takes up water from the air and grows: PA66 about 0.6% at 50%
relative humidity and about 2.6% at 100%, PA6 0.2 to 0.4% at 50% (DuPont's
design guide); printed nylon parts grow after conditioning (Polymaker).
Give a nylon part that slides along a long face the upper end of the
sliding fit, and measure it after it has stood in room air.

## 3. TPU: how it prints

TPU is flexible filament. 95A (Shore hardness) is the common grade and the
one this file means unless it names another; 85A is softer.

- **It prints oversize.** Measured 10 mm cubes of 95A came out 0.26 to
  0.42 mm large (0.6 mm nozzle), and a 0.2 mm layer measured 0.3 mm across a
  range of grades. Outsides come out large and openings small.
- **It hardly shrinks** (Prusa: little to no shrinking or warping), though
  large flat prints can still warp (Prusa's own TPU article).
- **It is hard to print exactly.** A print service gives +/-0.5 mm plus
  0.2% of the longest axis for FDM TPU 95A; Hubs calls TPU difficult to
  print accurately. Expect to tune a fit with a test print.
- **Walls.** 0.8 mm supported and 1 mm free standing at the least (a print
  service); 1.2 to 2.0 mm in a flexible materials guide; 2 mm for 85A to
  stand up; 1.5 to 2.5 mm for the walls of a phone case, 3 to 4 mm at its
  corners. Keep 1.2 mm at the least, and 1.5 to 2.5 mm for a part that must
  grip.
- **Tuning a fit.** The slicer's horizontal expansion moves every wall: take
  0.1 mm off when a test is too tight, add 0.1 mm when it is too loose
  (QIDI). One TPU settings guide starts flow at 95%, and takes 10 to 15%
  more off when walls print that much thick.

## 4. TPU fits

Per side, TPU 95A, FDM. "Smaller" means the TPU part's opening is smaller
than the rigid part by that much on each side: the TPU stretches over it.

| Parts | Fit | Each side, mm | How it holds |
| --- | --- | --- | --- |
| TPU sleeve or cover over a rigid part, no lip | grip | 0.1 smaller (0 to 0.15 smaller) | The TPU stretches over the rigid part |
| TPU case whose lip wraps past the rigid part's widest line | snap | 0.2 to 0.3 | The lip holds it on |
| TPU walls that hug a rigid part, no lip | snug | 0.3 to 0.5 | Friction only |
| TPU part that goes on and off freely, or slides on a rigid part | loose | 0.6 or more | Barely holds |
| TPU with TPU | tight, normal, loose | 0.25, 0.40, 0.50 | As named |

- **Grip.** Forum reports from Prusa users print a stretched TPU part at
  true size to 0.1 mm smaller per side, and keep the softer 85A at true size
  because it flexes so much; a printed TPU tire is 0.15 mm a side smaller
  than its rim (about 1%). This file keeps 0.1 mm smaller for 95A and true
  size for 85A. No source ties the figure to the wall or the size of the
  part, so test it (section 6).
- **Snap, snug and loose** come from a printer maker's phone case guide; a
  phone case tutorial uses 0.25 mm a side for the same snap fit.
- **TPU with TPU** comes from one print service's minimum clearances for
  FDM TPU 95A, which do not say per side or total; take them per side.
- **A bought or rigid part that pokes through a TPU part** (a screw head, a
  button) gets the loose fit in the TPU part, so it is not squeezed.

## 5. Who carries the fit

- **A bought part keeps its size.** All the clearance goes on the printed
  part, whatever its material.
- **Between two rigid printed parts**, the part that receives the other
  (the hole, the slot, the pocket) carries the clearance, unless the other
  one is easier to print again; `rhino3d-modeling`'s procedure decides.
- **A TPU part with a rigid part: the TPU part carries the fit**, the grip
  as well as a clearance. The rigid part keeps the size its other fits gave
  it. Size the rigid part first, then the TPU part from the rigid part's
  new size.
- **Shrink is not a fit.** Every part is modeled at its true size; the
  slicer's shrink factor makes up for the material (section 2).
- **Say which part carries each fit**, with the amount per side, in the
  list's opening comment or a note, as for any fit.

## 6. Worked example: a TPU sleeve that grips a PLA box

A PLA box, 80.0 x 50.0 mm across, 30 mm tall, its upright edges rounded to
5.0 mm, gets a TPU 95A band around its sides that must stay on by grip. Two
pan head screws on one long side stand 2.0 mm out, heads 5.5 mm across.

| Feature | Arithmetic | Size to model |
| --- | --- | --- |
| Box | nominal, fitted to its other parts first | 80.0 x 50.0, rounds 5.0 |
| Band inside | 80.0 - 2 x 0.1 by 50.0 - 2 x 0.1 | 79.8 x 49.8 |
| Band inside rounds | 5.0 - 0.1, so the band follows the box | 4.9 |
| Band wall | 1.5 to 2.5 for a part that grips | 2.0 |
| Band outside | 79.8 + 2 x 2.0 by 49.8 + 2 x 2.0 | 83.8 x 53.8, rounds 6.9 |
| Holes for the screw heads | loose fit: 5.5 + 2 x 0.6 | 6.7 across |
| Band height | no fit; it ends free | 28.0, 1 mm short of each edge |

- The band's inside is 2 x pi x 0.1 = 0.63 mm shorter around than the box,
  about 0.25% of its 251 mm: easy to pull on, since TPU stretches far more
  than that, and printing oversize adds a little more grip.
- **Test ring.** Print a 5 mm tall slice of the band first and pull it onto
  the box. Too loose: take 0.1 mm more off each side. Too tight to pull on:
  give 0.1 mm back. Then print the band.
- No insert and no screw thread goes into the TPU (section 7); a screw that
  must hold the band passes through a clearance hole into the box.

## 7. Heat-set inserts by material

| Material | Hole | Setting | Notes |
| --- | --- | --- | --- |
| PLA | The maker's hole: CNC Kitchen M3 4.0 mm; `rhino3d-modeling`'s fit-calc models 4.1 | Iron at about 225 C | CNC Kitchen's own test found printed holes about 0.25 mm small and suggests 4.2 mm in CAD for M3 |
| PETG | As PLA | Iron at about 245 C | The same hole can be a little tight in PETG (one guide, no test) |
| ABS | As PLA | Iron at about 265 C | |
| ASA | As PLA | No figure found; start as ABS | |
| TPU | No insert | | Too soft to hold an insert; use a clearance hole and put the thread in a rigid part, or a captive nut |

The hole depth (insert length + 1 mm at least) and the wall around it
(1.6 mm for M3) do not change with the material; see
`fasteners-and-threads.md`.

## 8. Where the sources disagree, and what this file keeps

- **ABS shrink.** Prusa gives 1 to 2%; CNC Kitchen measured about 0.7% on
  prints; data sheets give 0.4 to 0.7% for molded bars. Kept: about 0.7%,
  the figure measured on printed parts, with a calibration print.
- **TPU grip.** Prusa forum users print stretch fits at 0 to 0.1 mm a side
  smaller; a TPU tire is 0.15 mm a side smaller; QIDI's phone case guide uses
  0.2 to 0.5 mm of clearance and still has the case hug the phone, because
  its case wraps and TPU prints oversize. Kept: 0.1 mm smaller for a sleeve
  with no lip, QIDI's figures when a lip wraps, and a test ring either way.
- **Does TPU shrink?** Prusa says little to none, its TPU article says
  large prints warp, and both measured studies found TPU oversize. Kept: no
  shrink factor for TPU; tune with horizontal expansion.
- **PLA press fit.** One university wiki gives 0.2 mm a side for one
  printer and 0 to 0.05 for another. Kept: 0 to 0.05, with the fit coupon of
  `rhino3d-modeling`.
- **M3 insert hole.** Insert charts say 4.0 mm, CNC Kitchen's test 4.2 mm
  in CAD. Kept: 4.1 mm, the figure both skills and fit-calc share; open it
  to 4.2 if the insert needs force.
- **PETG needs more clearance.** Said on calculator sites and forums only;
  no maker or lab source. Kept: the PLA figures.
- **One source only:** the loose TPU fit (0.6 mm), TPU with TPU, and the
  setting temperatures of inserts.

## 9. Sources

Read on 2026-12-19.

- Rigid fits: <https://makerspace.uflib.ufl.edu/services/3dprocess/recommended-software-for-3d-printing/designing-for-3d-printing-tolerances-on-the-mk4-and-xl/>, <https://wiki.cci.arts.ac.uk/books/digital-fabrication-lab/page/design-the-clearance-and-tolerance-readme>, <https://www.snapmaker.com/blog/3d-printing-tolerances>
- Shrink of printed parts: <https://www.cnckitchen.com/blog/calibration-cubes-are-bad-this-is-how-you-calibrate-your-3d-printer>, <https://help.prusa3d.com/article/abs_2058>, <https://help.prusa3d.com/article/petg_2059>
- Shrink of molded bars: <https://electronilab.co/wp-content/uploads/2024/06/PLA_Data_Sheet_Sunlu_Electronilab.pdf>, <https://cdn.shopify.com/s/files/1/0919/6571/8867/files/purefil_PETG_Material_data_sheet.pdf>, <https://cdn.shopify.com/s/files/1/0919/6571/8867/files/purefil_ABS_Material_data_sheet.pdf>, <https://cdn.shopify.com/s/files/1/0919/6571/8867/files/purefil_ASA_Material_data_sheet.pdf>, <https://spectrumfilaments.com/wp-content/uploads/2022/05/en_tds_pa6_neat_nt.pdf>, <https://cdn.shopify.com/s/files/1/0765/4369/files/Kodak_TECHNICAL_DATA_SHEET_NYLON_6.pdf>
- Nylon and moisture: <https://formerra.com/sites/default/files/2021-07/minlon-and-zytel-design-info.pdf>, <https://hpp.arkema.com/en/product-families/rilsan-polyamide-11-resins/key-properties/>, <https://wiki.polymaker.com/printing-tips/post-processing/moisture-conditioning>
- TPU size and shrink: <https://pmc.ncbi.nlm.nih.gov/articles/PMC12899694/>, <https://www.frontiersin.org/journals/robotics-and-ai/articles/10.3389/frobt.2021.615991/full>, <https://help.prusa3d.com/article/flexible-materials_2057>, <https://blog.prusa3d.com/prusament-tpu-95a-now-thats-a-flex_115316/>, <https://www.hubs.com/knowledge-base/how-design-parts-fdm-3d-printing/>
- TPU fits and walls: <https://www.shapeways.com/materials/tpu95a>, <https://qidi3d.com/blogs/print-lab/tpu-phone-cases>, <https://www.instructables.com/Design-a-Flexible-3D-Printable-Phone-Case-in-Fusio/>, <https://community.prusa3d.com/forum/english-forum-general-discussion-announcements-and-releases/question-about-designing-for-tpu>, <https://makerworld.com/models/586356>, <https://learn.adafruit.com/3d-printing-with-ninjaflex>, <https://www.fictiv.com/flexible-materials-for-3d-printing-guide>, <https://harktech.co.uk/help/tpu-filament-print-settings>
- Heat-set inserts: <https://www.cnckitchen.com/s/CNCKitchen_Heat-Set-Insert-Dimensions-and-Design-Guidelines.pdf>, <https://www.cnckitchen.com/blog/are-our-heat-set-insert-datasheets-wrong>, <https://www.cnckitchen.com/blog/tipps-amp-tricks-fr-gewindeeinstze-im-3d-druck-3awey>, <https://loftsmith.com/guides/heat-set-insert-hole-size>, <https://anandbrass.com/heat-set-inserts-3d-printing-sizes-hole-chart/>
