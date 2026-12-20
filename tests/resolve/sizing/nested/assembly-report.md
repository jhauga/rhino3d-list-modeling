# Assembly Report

- do: 3d-printing
- process: fdm
- assembly: assembly.3dm
- goal: Every printed part fits the parts it touches once printed; bought parts keep their true size.
- printed parts:
  - parts/sleeve.3dm: tpu
    - NOTE: Ignore the cable of parts/board.3dm
    - NOTE: Ignore the screws of parts/board.3dm
    - Fits:
      - parts/shell.3dm: pla
        - Fits:
          - parts/tray.3dm: pla
            - Post Process: holes for the screws of parts/board.3dm
