# Basics

| Example | Try |
| --- | --- |
| [Amplifier](amp.crm) | `level = 0.5` gives unity gain. |
| [Stereo balance](stereo_amp.crm) | Sweep `position` from left (0) to right (1). Both controls use 10 ms smoothing. |
| [Sample rate reducer](sample_hold.crm) | At 48 kHz, `period = 16` updates the output at 3 kHz. Bypass freezes the counter and held value. |
| [Tremolo](tremolo.crm) | Turning off `enabled` pauses the oscillator. Move `phase_gen` above the `if` to keep it running. |
