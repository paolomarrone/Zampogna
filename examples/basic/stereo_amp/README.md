# Stereo amplifier

Gain is `2 * level`. `position` runs from left (0) to right (1).
Both controls use 10 ms smoothing.

```sh
node ../../../src/zampogna-cli.js -t C -i stereo_amp -c level,position -V level=0.5,position=0.5 stereo_amp.crm
```
