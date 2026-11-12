# RC lowpass

The RC lowpass used in the `wdf_compiler` paper: 1 kΩ in series with 1 µF, output across the capacitor.

Ciaramella uses the generic series adaptor. The benchmark reference merges the resistor and voltage source into a resistive source, as in the paper's optimized measurements.

References: [paper, fig. 1](https://dafx26.mit.edu/assets/papers/DAFx26_paper_23.pdf), [`wdf_compiler` circuit](https://github.com/Chowdhury-DSP/wdf_compiler/blob/main/tests/rc_lowpass/rc_lowpass.wdf).
