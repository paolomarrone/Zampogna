# RC lowpass

Both [Ciaramella blocks](rc_lowpass.crm) model 1 kΩ in series with 1 µF.
They use the reference polarity across the capacitor, so a +1 step settles at −1.

- `paper_rc_lowpass` connects the ideal voltage source, resistor and capacitor
  through a series adaptor.
- `paper_rc_lowpass_reduced` combines the source and resistor into one
  resistive source, as in the reference netlist.

The reduced source computes `ce = 2 * RC / (R + RC)` and `ca = 1 - ce`
when the sample rate changes. Here `RC = 1 / (2 * C * fs)` is the capacitor's
port resistance. Each sample updates the incident wave with
`aC = ca * bC - ce * x`, where `bC` is the previous incident wave.
Both versions return `(aC + bC) / 2`.

[Paper, fig. 1](https://dafx26.mit.edu/assets/papers/DAFx26_paper_23.pdf) · [Reference netlist](https://github.com/Chowdhury-DSP/wdf_compiler/blob/b358f22e27902840adc7f04783d3a21e8386ec66/tests/rc_lowpass/rc_lowpass.net)
