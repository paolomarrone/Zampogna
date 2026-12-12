# Ciaramella DSP library

A free reimplementation of selected blocks from [Orastron's Brickworks](https://github.com/Orastron/brickworks),
written from scratch in Ciaramella. See [Orastron's algorithm documentation](https://www.orastron.com/algorithms).

| File | Blocks | Parameters |
| --- | --- | --- |
| [control.crm](control.crm) | `one_pole`, `one_pole_asym`, `env_follow`, `slew_lim` | Time constants in seconds. Slew limits in units per second. |
| [mix.crm](mix.crm) | `gain`, `dry_wet`, `pan`, `balance` | Linear gain, wet fraction 0–1, position −1 (left) to +1 (right). |
| [iir.crm](iir.crm) | `iir1`, `iir2` | Numerator first, then denominator coefficients with `a0 = 1` omitted. |
| [filters.crm](filters.crm) | `lp1`, `hp1`, `ap1`, `mm1`, `svf`, `lp2`, `bp2`, `hp2`, `notch`, `ap2`, `mm2`, `prewarp`, `lp1_g`, `svf_g` | Cutoff in Hz, positive Q. |
| [eq.crm](eq.crm) | `ls1`, `hs1`, `ls2`, `hs2`, `peak`, `db_to_lin` | Gain in dB. Shelves reach half the specified dB at cutoff. |
| [osc.crm](osc.crm) | `phase_gen`, `phase_accum`, `osc_saw`, `osc_pulse`, `osc_tri`, `osc_filt` | `phase_gen(hz)` returns phase and step in cycles. Pulse width and triangle slope in [0, 1]. |
| [env.crm](env.crm) | `adsr` | Gate, attack, decay, sustain, release. Times in seconds, sustain in [0, 1]. |
| [noise.crm](noise.crm) | `white_noise`, `pink_filt` | Wichmann–Hill generator with fixed seeds. Pass the bipolar output through `pink_filt` for pink noise. |

```text
include "lib/filters.crm"

low, high = split(x, fc, q) {
    low, _, high = svf(x, fc, q)
}
```

Set the controls before processing, for example with `-c fc,q -V fc=1000,q=0.707`.
`svf` returns lowpass, bandpass and highpass from one pair of integrators.
The bandpass gain at cutoff is Q. Use `0 < fc < fs / 2`.
To avoid external math calls, pass `g = tan(π fc / fs)` directly to
`lp1_g(x, g)` or `svf_g(x, g, 1 / q)`.

Smoothing is explicit. Use `one_pole(level, 0.01)` for a 10 ms time constant.
Time constants and slew limits must be nonnegative. A zero time constant
disables smoothing. Filter states start at zero.

`phase_gen` limits frequency to 0–Nyquist. Pass both outputs to the oscillator
for antialiasing. Apply `osc_filt` once after mixing oscillators.

```text
include "lib/osc.crm"

y = pulse(hz, width) {
    phase, step = phase_gen(hz)
    y = osc_filt(osc_pulse(phase, step, width))
}
```

`adsr` uses linear slopes. Release time is measured from the sustain level.
Raising the gate during release starts a new attack from the current level.
See the [synth examples](../examples/brickworks#synths).

`prewarp` uses `tan` and `db_to_lin` uses `pow`. The JavaScript target calls
`Math.tan` and `Math.pow` directly. Link C programs with `-lm` where required.
See [function bindings](../README.md#math-and-external-functions) for custom implementations.
