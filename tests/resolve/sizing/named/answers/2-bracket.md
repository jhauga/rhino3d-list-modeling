The sensor is bought and keeps its size, so the bracket carries the fit: its pocket grows by 0.2 mm on each side and at the top, a snug fit that a pocket printed small still takes.

<said>
- Bracket: the sensor pocket is 0.2 mm (0.007874 in) larger on each side and at its top, 1.015748 by 0.615748 in and 0.307874 in deep, so the sensor goes in; the bracket carries the fit, as the sensor is bought.
</said>
<list part="bracket.3dm">
<!-- The pocket grows 0.007874 in a side: 1 + 2 x 0.007874 = 1.015748, 0.6 + 2 x 0.007874 =
     0.615748; its top rises by 0.007874: depth 0.3 + 0.007874 = 0.307874. -->

# Document

- units: in
- tolerance: 0.001
- FileName: bracket
- layers:
  - Bracket: #d58a3a

# Element: BooleanDifference

## Bracket

- LayerName: Bracket
- width: 2
- height: 1.2
- depth: 0.5
- position: 2, 0
- z-position: -0.5

## Sensor Pocket

- width: 1.015748
- height: 0.615748
- depth: 0.307874
- position: 2, 0
- z-position: -0.6
- actions: subtract
</list>
<fits>
- sensor.3dm in bracket.3dm: snug, 0.2 mm a side, carried by bracket.3dm
</fits>
