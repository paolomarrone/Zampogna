# Analog circuits

[Pluck](pluck.crm) sends two oscillators through the Buchla gate. Set `dry`
to 1 to hear the oscillators alone. The gate takes audio and a control
voltage (−10 to +10 V). Modes 1–3 select lowpass, VCA or both.

The circuit models use volts. For the common collector, drive the base
between 0 and 9 V. For the diode clipper, try a pair of 1 V sine waves
at 110 and 150 Hz.

| Circuit | Reference |
| --- | --- |
| [Inverting distortion](inv_distortion.crm) · [Non-inverting distortion](noninv_distortion.crm) | de Paiva, D’Angelo, Pakarinen & Välimäki, [Emulation of Operational Amplifiers and Diodes in Audio Distortion Circuits](https://doi.org/10.1109/TCSII.2012.2213358), 2012. [Corrections](https://dangelo.audio/assets/doc/errata_distortion.pdf) · [Octave](https://dangelo.audio/assets/code/distortion.zip) |
| [Buchla lowpass-gate](buchla_lpg.crm) | Parker & D’Angelo, [A Digital Model of the Buchla Lowpass-Gate](https://dafx.de/paper-archive/2013/papers/44.dafx2013_submission_56.pdf), DAFx-13. [Errata](https://dangelo.audio/assets/doc/errata_buchlalpg.pdf) · [Octave](https://dangelo.audio/assets/code/buchla_lp_gate.m) · [MIT](buchla_lpg.LICENSE) |
| [Diode clipper](diode_clipper.crm) · [Common collector](common_collector.crm) | D’Angelo, Gabrielli & Turchet, [Fast Approximation of the Lambert W Function for Virtual Analog Modelling](https://dangelo.audio/dafx19-omega), DAFx-19. |

The three diode circuits share a [parallel RC network](diodes.crm).
[Wright omega](omega.crm) uses the cubic approximation from equation 11
and three applications of equation 12 with the target's log and exp.
