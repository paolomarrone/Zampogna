# Ciaramella examples

| Group | Try |
| --- | --- |
| [basic](basic) | [Tremolo](basic/tremolo.crm) · [Sample rate reducer](basic/sample_hold.crm) |
| [synth](synth) | [Sawtooth](synth/saw.crm) · [Mono bass](synth/synth_mono.crm) |
| [filters](filters) | [Three-band EQ](filters/eq3.crm) · [Parametric EQ](filters/fx_eq_3band.crm) |
| [effects](effects) | [Phaser](effects/fx_phaser.crm) · [Compressor](effects/fx_comp.crm) |
| [guitar](guitar) | [Overdrive](guitar/fx_drive.crm) · [Fuzz](guitar/fx_fuzz.crm) |
| [analog](analog) | [Buchla lowpass-gate](analog/pluck.crm) · [Diode clipper](analog/diode_clipper.crm) |
| [wdf](wdf) | [RC lowpass](wdf/rc_lowpass.crm) · [Guitar pickup](wdf/guitar_pickup.crm) |
| [patches](patches) | [Guitar rig](patches/guitar_rig.crm) · [Sidechain](patches/sidechain.crm) · [Spring percussion](patches/spring.crm) |

## Compile from the repository root

Run `npm ci` once.

```sh
node src/zampogna-cli.js -t C -i rc_lowpass3 -c cutoff -V cutoff=0.5 \
    -o build/examples/rc_lowpass3 examples/wdf/rc_lowpass.crm
```

In [index.js](index.js), `entry` selects the block (`-i`), `controls` lists
its control inputs (`-c`) and `initial` sets their starting values (`-V`).

## Other tools

Run `npm run plot:impulse` to write impulse responses to `build/plots/`.

[Building plugins with Tibia](tibia) and [benchmarking wdf_compiler](wdf_comp)
have separate build instructions.
