# Wave digital filters

Start with the [RC lowpass](rc_lowpass.crm). It connects a voltage source,
a resistor and a capacitor through a [series adaptor](../../lib/README.md#wdf).
Use `rc_lowpass3` for three stages in cascade.

| Circuit | Output |
| --- | --- |
| [RC lowpass](rc_lowpass.crm) · [RC highpass](rc_highpass.crm) | Inverted capacitor voltage or resistor voltage. Cutoff sweeps 80 Hz–8 kHz. |
| [RL split](rl_split.crm) | The lowpass and highpass outputs sum to the input. |
| [Allpass](allpass.crm) | Cutoff moves the phase transition at unity magnitude. |
| [Series RLC](series_rlc.crm) | Lowpass, bandpass and highpass across C, R and L. |
| [Parallel RLC](parallel_rlc.crm) | Bandpass and complementary notch. |
| [LC ladder](lc_ladder.crm) | Third-order Butterworth. Matched terminations halve the DC voltage. |
| [Guitar pickup](guitar_pickup.crm) | The coil drives a 570 pF cable and a 333 kΩ load. |
| [Mass–spring–damper](mass_spring_damper.crm) | Displacement of a 10 g mass in metres. Use `spring` for percussion. |

The circuit controls run from 0 to 1. An analog frequency `f` maps to
`fs / π × atan(π f / fs)` after discretization.

In `spring`, `rate` sets hits per second. Each hit sets the pitch in Hz.
Reduce `damping` for a longer ring.

[Elements](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [Adaptors](https://www.dsprelated.com/freebooks/pasp/Adaptors_Wave_Digital_Elements.html) · [PyWDF allpass](https://www.dafx.de/paper-archive/2023/DAFx23_paper_23.pdf) · [Pickups](https://macalisterelectronics.com/guitar-pickup-equivalent-circuits.html) · [Mass–spring model](https://www.dsprelated.com/freebooks/pasp/Wave_Digital_Mass_Spring_Oscillator.html)
