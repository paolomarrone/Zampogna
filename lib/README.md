# Ciaramella DSP library

Wave digital elements and a free reimplementation of selected modules from
[Orastron's Brickworks](https://github.com/Orastron/brickworks).

[Filters](#filters) · [EQ](#eq) · [IIR](#iir) · [WDF](#wdf) · [Oscillators](#oscillators) · [Noise](#noise) · [Envelope](#envelope) · [Control](#control) · [Mixing](#mixing)

From the repository root, compile the state variable filter into `build/C/`.

```sh
node src/zampogna-cli.js -t C -i svf -c fc,q -V fc=1000,q=0.707 lib/filters.crm
```

The three outputs of `svf` share two integrators. Use `_` to discard the
bandpass output.

```text
include <filters.crm>

low, high = split(x, fc, q) {
    low, _, high = svf(x, fc, q)
}
```

Use [`-I`](../README.md#using-the-library) to search your own modules first.

## Filters

![SVF at 1 kHz, Q = 0.707. Lowpass, bandpass and highpass magnitude responses.](plots/svf.svg)

For filters and EQs, use `0 < fc < fs / 2` (Hz) and `q > 0`.

| [filters.crm](filters.crm) | Response |
| --- | --- |
| `lp1(x, fc)` | First-order lowpass |
| `hp1(x, fc)` | First-order highpass |
| `ap1(x, fc)` | First-order allpass |
| `mm1(x, fc, cx, clp)` | Weighted sum of input and lowpass |
| `lp, bp, hp = svf(x, fc, q)` | Lowpass, bandpass and highpass. Bandpass gain at cutoff is `q`. |
| `lp2(x, fc, q)` | Second-order lowpass |
| `bp2(x, fc, q)` | Second-order bandpass |
| `hp2(x, fc, q)` | Second-order highpass |
| `notch(x, fc, q)` | Notch at `fc` |
| `ap2(x, fc, q)` | Second-order allpass |
| `mm2(x, fc, q, cx, clp, cbp, chp)` | Weighted sum of input, lowpass, bandpass and highpass |

`prewarp(fc)` returns `g = tan(π fc / fs)`. If you already have `g`, use
`lp1_g(x, g)` or `lp, bp, hp = svf_g(x, g, k)` with `k = 1 / q`.

## EQ

![Second-order low and high shelves with a peak cut at 1 kHz.](plots/eq.svg)

| [eq.crm](eq.crm) | Response |
| --- | --- |
| `ls1(x, fc, db)` | First-order low shelf |
| `hs1(x, fc, db)` | First-order high shelf |
| `ls2(x, fc, q, db)` | Second-order low shelf |
| `hs2(x, fc, q, db)` | Second-order high shelf |
| `peak(x, fc, q, db)` | Peak gain of `db` at `fc` |
| `db_to_lin(db)` | Linear amplitude gain, `10^(db / 20)` |

Shelves reach half the specified dB gain at `fc`. To undo a fixed boost
`y = peak(x, fc, q, db)`, use `peak(y, fc, q / db_to_lin(db), -db)`.
See the [three-band EQ](https://github.com/paolomarrone/Zampogna/blob/main/examples/brickworks/fx_eq_3band/fx_eq_3band.crm) for bandwidth in octaves.

## IIR

[iir.crm](iir.crm) takes normalized coefficients. For a denominator
`1 + a1 z⁻¹ + a2 z⁻²`, pass `a1` and `a2` with their original signs.

```text
iir1(x, b0, b1, a1)
iir2(x, b0, b1, b2, a1, a2)
```

## WDF

[wdf.crm](wdf.crm) uses voltage waves. `a` is the incident wave, `b` the
reflected wave and `R0` the port resistance. The port voltage is `(a + b) / 2`.

| Element | Parameter |
| --- | --- |
| `b, R0 = wdf_resistor(a, R)` | Resistance in Ω |
| `b, R0 = wdf_capacitor(a, C)` | Capacitance in F |
| `b, R0 = wdf_inductor(a, L)` | Inductance in H |
| `b = wdf_voltage_source_root(a, voltage)` | Source voltage in V |

Adaptors take the parent wave first, then the child waves and their port
resistances. They return the outgoing waves in the same order and the
resistance seen by the parent.

```text
bu, bl, br, R0 = wdf_3port_series(au, al, ar, Rl, Rr)
bu, bl, br, R0 = wdf_3port_parallel(au, al, ar, Rl, Rr)
bu, b1, b2, b3, R0 = wdf_4port_series(au, a1, a2, a3, R1, R2, R3)
bu, b1, b2, b3, R0 = wdf_4port_parallel(au, a1, a2, a3, R1, R2, R3)
```

See the [RC lowpass](https://github.com/paolomarrone/Zampogna/blob/main/examples/wdf/rc_lowpass/rc_lowpass.crm)
for a complete circuit.

## Oscillators

![Saw, 25% pulse and triangle at 500 Hz.](plots/osc.svg)

| [osc.crm](osc.crm) | Output |
| --- | --- |
| `phase, step = phase_gen(hz)` | Phase in cycles and increment in cycles per sample. Frequency clamped to [0, fs / 2]. |
| `phase_accum(step)` | Phase wrapped to [0, 1) |
| `osc_saw(phase, step)` | Rising sawtooth |
| `osc_pulse(phase, step, width)` | Pulse with duty cycle `width` from 0 to 1 |
| `osc_tri(phase, step, slope)` | Triangle with its peak at `slope`, clamped to [0.001, 0.999] |
| `osc_filt(x)` | High-frequency compensation. Apply once after mixing oscillators. |

Pass both outputs of `phase_gen` to the oscillator for antialiasing.

```text
include <osc.crm>

y = pulse(hz, width) {
    phase, step = phase_gen(hz)
    y = osc_filt(osc_pulse(phase, step, width))
}
```

## Noise

[noise.crm](noise.crm) · `white_noise()` produces bipolar white noise.
Pass it through `pink_filt(x)` for pink noise. Two generators running
in sync from reset produce identical samples.

## Envelope

![An ADSR retriggered halfway through release.](plots/adsr.svg)

[env.crm](env.crm) · `adsr(gate, attack, decay, sustain, release)`

Times are in seconds. Sustain ranges from 0 to 1. A positive gate starts
a linear attack from the current level, even during release.
Release time is measured from sustain to zero. With zero sustain, closing
the gate silences the envelope immediately.

See the [synth examples](https://github.com/paolomarrone/Zampogna/tree/main/examples/brickworks#synths).

## Control

![A one-pole smoother and a slew limiter driven by the same step.](plots/control.svg)

| [control.crm](control.crm) | Behavior |
| --- | --- |
| `one_pole(x, tau)` | Smooth with time constant `tau` |
| `one_pole_asym(x, up, down)` | Separate rise and fall times |
| `env_follow(x, attack, release)` | Smooth the absolute value of `x` |
| `slew_lim(x, up, down)` | Limit rise and fall in units per second |

Times are in seconds. Use `one_pole(level, 0.01)` for 10 ms of smoothing.
Times and slew limits must be nonnegative. A zero time constant passes
the input through. A zero slew limit prevents movement in that direction.

## Mixing

| [mix.crm](mix.crm) | Output |
| --- | --- |
| `gain(x, level)` | Linear gain |
| `dry_wet(dry, wet, mix)` | Linear blend from dry (0) to wet (1) |
| `l, r = pan(x, position)` | Mono to stereo, −3 dB per channel at center |
| `l, r = balance(xl, xr, position)` | Stereo balance, unity gain at center |

`position` runs from −1 (left) to +1 (right).

---

**Helpers** · `blep(distance, step)` and `blamp(distance, step)` in
[osc.crm](osc.crm), `y, error = adsr_ramp(level, carry, step, target)` in [env.crm](env.crm).

Link C programs with `-lm` where required. See [custom math functions](../README.md#math-and-external-functions)
and [Brickworks algorithms](https://www.orastron.com/algorithms).

Run `npm run plot:library` from the repository root to regenerate the plots at 48 kHz.
