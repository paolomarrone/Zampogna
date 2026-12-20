# Patches

| Patch | Controls |
| --- | --- |
| [Guitar rig](guitar_rig.crm) | Select overdrive (1), distortion (2) or fuzz (3). Set `amount` in percent and `cabinet` to 0 or 1. |
| [Auto-wah](auto_wah.crm) | Start at `position=0.1,sensitivity=2`. Set sensitivity to zero to sweep position by hand from 0 to 1. |
| [Diode clipper](clipper.crm) | Try `drive=6`. Switch `diodes` between 1 for the [circuit](../analog/diode_clipper.crm) and 0 for tanh. |
| [Sidechain](sidechain.crm) | Match `bpm` to the input. Each beat triggers the compressor. Try a 120 ms `release`. |
| [Spring percussion](spring.crm) | `rate` sets hits per second. Each hit sets the [spring](../wdf/mass_spring_damper.crm) pitch in Hz. Reduce `damping` for a longer ring. |
