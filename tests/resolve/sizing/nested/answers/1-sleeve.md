The sleeve is TPU over a rigid PLA shell, so the sleeve carries the fit, as "Who carries the fit" says: its opening grips the shell by 0.1 mm on each side.

<said>
- Sleeve: the opening is 0.1 mm (0.003937 in) smaller on each side than the shell, at the sides, the front and the top, so the TPU sleeve grips the shell; the sleeve carries the fit.
- The cable of the board is left out of the checks, as the report's note allows.
</said>
<list part="parts/sleeve.3dm">
<!-- The sleeve grips the shell: the opening is the shell's size less 0.1 mm (0.003937 in) on
     each side. Width 4 - 2 x 0.003937 = 3.992126. Front face at -1 + 0.003937 = -0.996063, back
     past the shell at 1.5: height 2.496063, centered at 0.2519685. Top at 3 - 0.003937 =
     2.996063 from -0.5: depth 3.496063. The sleeve carries the fit. -->

# Document

- units: in
- tolerance: 0.001
- FileName: sleeve
- layers:
  - Sleeve: #303030

# Element: BooleanDifference

## Sleeve

- LayerName: Sleeve
- width: 4.4
- height: 2.2
- depth: 3.2
- position: 0, -0.1
- z-position: 0

## Sleeve Opening

- width: 3.992126
- height: 2.496063
- depth: 3.496063
- position: 0, 0.2519685
- z-position: -0.5
- actions: subtract
</list>
<fits>
- parts/sleeve.3dm over parts/shell.3dm: grip, 0.1 mm a side, carried by parts/sleeve.3dm
</fits>
<leave_out>
- parts/board.3dm: Cable - "Ignore the cable of parts/board.3dm"
</leave_out>
