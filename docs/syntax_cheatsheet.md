# Syntax - Cheatsheet

Most needed first. Full version: [Syntax](syntax.md). First time here: the
[quickstart](syntax_quickstart.md).

## Structure

```text
# Document                 settings for the whole list
# Element: <Type>          one operation applied across the parts below it
- key: value               a default for every part in the element
## <Name>                  a part, or a container for deeper headers
### group:<identifier>     a part that joins the group with that identifier
- key: value               a property of the header above it
```

- Bullets may be `-`, `*` or `+`. Keys ignore case, spaces, hyphens and
  underscores.
- A header with deeper headers under it is a container: it is never built,
  and its properties are defaults for the parts under it.
- An empty value, `null` or `none` clears a value set by a header above.
- Lines starting with `()->`, `()=>` or `<!--` are comments.

## The properties used most

| Key | Value | Default |
| --- | --- | --- |
| `LayerName` | text, or a nested layer path | current layer |
| `LayerColor` | a color name, `#hex`, or `r, g, b` | layer default |
| `LayerMaterial` | the name of a material, for the layer `LayerName` names | none |
| `set-material` | the name of a material, for what the part builds | none |
| `orientation` | `top`, `bottom`, `front`, `back`, `right`, `left` | `top` |
| `shape` | `rectangle`, `square`, `circle`, `ellipse`, `polygon:N`, `hexagon`, `octagon`, `points`, `helix` | `rectangle` |
| `width`, `height` | number with optional unit | required unless `radius` is given |
| `radius` | number with optional unit | makes a circle when no shape is named |
| `depth` | number with optional unit, or `through` | required for `extrude` |
| `position` | two numbers, comma separated | `0, 0` |
| `positions` | pairs on one line, or one pair per nested line | |
| `offset` | number with optional unit | `0` |
| `actions` | `extrude`, `curve`, `pipe`, `revolve` or `select`, then `subtract`, `union` or `inlay` | `extrude` |

## Numbers

| Write | Meaning |
| --- | --- |
| `.84in`, `10 mm`, `2cm`, `1.5m`, `3ft` | A number with its unit. |
| `10` | In the units of the `# Document` block, or of the open model. |
| `1.25in/2`, `(40 + 2.5)mm` | Arithmetic with `+`, `-`, `*`, `/` and parentheses. One value, one unit. |

## Orientation

| Orientation | Width axis | Height axis | Depth axis | Position means |
| --- | --- | --- | --- | --- |
| `top` | X | Y | +Z | x, y |
| `bottom` | X | Y | -Z | x, y |
| `front` | X | Z | +Y | x, z |
| `back` | X | Z | -Y | x, z |
| `right` | Y | Z | +X | y, z |
| `left` / `side` | Y | Z | -X | y, z |

The profile is centered on the position. A negative `depth` extrudes the
other way.

## Actions

| Word | Effect |
| --- | --- |
| `extrude` | The profile extruded along the depth axis. The default. |
| `curve` | Only the profile curve. |
| `subtract` | The solid cuts into every kept solid it reaches in the element and is consumed. |
| `union` | The solid merges into the kept solids. |
| `inlay` | The solid cuts, then stays as its own object. |
| `pipe` | A round tube along a curve. |
| `revolve` | The outline turned a full turn around the depth axis. |

`subtract` alone is the same as `extrude, subtract`.

## Element types

| Type | Behavior |
| --- | --- |
| `Boolean`, `Solid` | Kept parts stay separate; union parts merge in; subtract parts cut. |
| `BooleanDifference`, `Difference` | Same as `Boolean`; the name documents intent. |
| `BooleanUnion`, `Union` | All extruded parts are unioned first, then cutters are applied. |

## The document block

```markdown
# Document

- units: mm
- tolerance: 0.01
- FileName: bracket
- layers:
  - Shop: #808080
    - Plate: #0000bf
```

| Line | Meaning |
| --- | --- |
| `units` | The unit of every number written without one. |
| `tolerance` | The absolute tolerance the run works at. The document's own setting is not changed. |
| `FileName` | The name of the Rhino model the list builds. `bracket` and `bracket.3dm` both name `bracket.3dm`. |
| `layers` | A tree of nested bullets, one layer each, made before anything is built. |
| `materials` | A tree of nested bullets, one render material each, made after the layers. |

## Materials

```markdown
# Document

- materials:
  - Brushed Steel
    - color: #b0b5b9
    - metallic: 1
    - roughness: 0.35
  - Red ABS: #c0392b

# Element: Boolean

- LayerName: Foot
- LayerMaterial: Brushed Steel

## Foot

- radius: 40
- depth: 12

## Knob

- radius: 8
- z-position: 12
- depth: 10
- set-material: Red ABS
```

| Write | Does |
| --- | --- |
| `- materials:` in `# Document` | Declares render materials, one for each nested line. |
| `- Red ABS: #c0392b` | A material of that color. |
| `color`, `metallic`, `roughness`, `opacity`, `ior`, `clearcoat`, `emission` under a material | Its values. Numbers run from 0 to 1; `ior` is 1 or more. |
| `- Oak: finishes/oak.rmtl` | A material loaded from a Rhino material file. |
| `- LayerMaterial: <name>` beside `LayerName` | The material of that layer. |
| `- set-material: <name>` on a part | The material of what the part builds. |
| `- select: <target>`, then `- set-material: <name>` | A step: the material of what is selected. |

- A material that is in the model under that name is used and not made again.
  Written values are set on it again.
- A material that is not in the model when it is set is an error. The part is
  still built.
- A saved model keeps only the materials a layer or an object uses.
- A render material is how a part looks, not what it is printed from.

## Import

```markdown
## Screws

- Import: parts/screw.stl
- orientation: front
- rotation: 90
- positions: (-30, 8), (30, 8)
```

| File | Becomes |
| --- | --- |
| `.3dm` | A block linked to the Rhino model. |
| `.stl`, `.obj` | A block of the mesh, its numbers read in the list's `units`. |
| `.step`, `.stp` | A block of the STEP file, at its own size. |
| `.md`, `.txt` | A block of what that list builds. |

- The center of the box around the file lands on the place the position
  lines name. `positions` places one instance at each pair.
- `orientation` turns the file, and `rotation: <degrees>` spins it about the
  depth axis.
- A relative path starts at the folder of the list file. For the panel's
  embedded list it starts at the folder of the saved model.
- An import builds no shape and cuts nothing. A shape, a size or a role on
  it is not used.
- Running the list again brings the block up to date and adds no second one.
- `- actions: select` beside the `Import` of a `.3dm` reads its closed solids
  as kept solids instead, for the element's other parts to cut and join. No
  block is made.

## Threads

```markdown
## Tapped Hole

- thread: M3
- depth: through
- actions: subtract
```

| Write | Makes |
| --- | --- |
| `- thread: M3` on a kept or `union` part | A threaded shank: the outside of a screw. |
| `- thread: M3` on a `subtract` part | The cutter of a threaded hole. |
| `- thread clearance: 0.6mm` | A hole that much larger across, or a shank that much smaller. A hole takes 0.3 mm without it. |

- Sizes: ISO `M1.6` to `M12`, any ISO size with its pitch (`M3x0.35`), and
  inch `#0` to `1/2` (`#4-40`, `4-40`, `1/4-20`).
- The part becomes a circle with the thread's radius, along its depth axis.

## One-liners

| Want | Write |
| --- | --- |
| A file placed as a block | `- Import: parts/shelf.3dm` |
| A model's solids, to cut into | `- Import: kept/shell.3dm` and `- actions: select` |
| A threaded hole | `- thread: M3`, `- depth: through` and `- actions: subtract` |
| A hole all the way through | `- depth: through` on a `subtract` part |
| The same part at several places | `- positions: (10, 10), (30, 10), (50, 10)` |
| A circle | `- radius: .05in` |
| A hexagon | `- radius: 2` and `- shape: hexagon` |
| A pocket cut down from a top face | `- z-position: 1` and `- depth: -.1` |
| A layer inside a layer | `- LayerName: Shop::Plate` |
| A layer in steel | `- LayerName: Foot` and `- LayerMaterial: Brushed Steel` |
| One part in another material | `- set-material: Red ABS` |
| A material on what is in the model | `- select: Shop::Feet`, then `- set-material: Black Rubber` |
