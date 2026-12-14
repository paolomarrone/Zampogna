# Three-band EQ

Low shelf at 120 Hz, peak at 1 kHz (Q = 1), high shelf at 8 kHz.
All four controls are in dB. Output trim has a 10 ms smoothing time.

```sh
node ../../../src/zampogna-cli.js -t C -i eq3 -c bass,mid,treble,trim eq3.crm
cc -std=c99 -O3 -c build/C/eq3.c -o build/C/eq3.o
```

Link with `-lm`. See the [DSP library](../../../lib/README.md).

The [Tibia examples](../../tibia) use [product.json](product.json) for the gain ranges in dB.
