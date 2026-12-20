# Synths

[Sawtooth](saw.crm) lets you compare a raw saw with a PolyBLEP saw at the
same phase. Raise `frequency` and switch `antialias` on and off.

| Source | Browser patch | Full synth |
| --- | --- | --- |
| [Simple lead](synth_simple.crm) | `simple_lead` | `synth_simple` uses a pulse oscillator, resonant lowpass and ADSR. |
| [Mono bass](synth_mono.crm) | `mono_bass` | `synth_mono` mixes three oscillators and noise. VCO 3 and noise can modulate pitch and cutoff. |

For legato in the browser, change `key` while holding `gate` above 0.5.
The full synths take MIDI note numbers and a 0/1 gate. Split buffers at
note events and hold the last note through release. Times are in ms,
frequencies in Hz and levels in percent.

[Orastron Brickworks synths](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples)
