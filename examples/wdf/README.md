# Wave digital filters

Start with the [RC lowpass](rc_lowpass/rc_lowpass.crm). The circuit connects
a voltage source, a resistor and a capacitor through a series adaptor from
[the WDF library](../../lib/README.md#wdf).

| | Examples |
| --- | --- |
| First order | [RC lowpass](rc_lowpass) · [RC highpass](rc_highpass) · [RL split](rl_split) · [Allpass](allpass) |
| Resonators | [Series RLC](series_rlc) · [Parallel RLC](parallel_rlc) · [LC ladder](lc_ladder) |
| Physical models | [Guitar pickup](guitar_pickup) · [Mass–spring–damper](mass_spring_damper) |

Controls run from 0 to 1. Frequencies refer to the analog prototype.
An analog frequency `f` maps to `fs / π × atan(π f / fs)` after discretization.
