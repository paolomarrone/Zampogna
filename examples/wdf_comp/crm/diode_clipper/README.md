# Diode clipper

A [1 kΩ / 1 µF clipper](diode_clipper.crm) with an antiparallel diode pair
at the root. [externals.h](externals.h) supplies `wdf_sign`, `wdf_log` and
the reference implementation of `wdf_omega4`.

[Paper](https://dafx26.mit.edu/assets/papers/DAFx26_paper_23.pdf) · [Reference netlist](https://github.com/Chowdhury-DSP/wdf_compiler/blob/b358f22e27902840adc7f04783d3a21e8386ec66/tests/diode_clipper/diode_clipper.net) · [Diode model](https://www.researchgate.net/publication/299514713_An_Improved_and_Generalized_Diode_Clipper_Model_for_Wave_Digital_Filters) · [Wright Omega approximation](https://www.dafx.de/paper-archive/2019/DAFx2019_paper_5.pdf)
