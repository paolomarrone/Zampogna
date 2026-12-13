# Regalia EQ

Mix the input with an allpass in each band. The two shelves sit at 200 Hz
and 5 kHz. The peak is centered at 1 kHz with a bandwidth of 1789 Hz.
Each control spans −20 to +20 dB, with unity gain at 0.5.

```sh
node ../../../src/zampogna-cli.js -t cpp -i regalia_stereo -c low,high,peak \
    -V low=0.5,high=0.5,peak=0.5 regalia.crm
```

Use `-i regalia` for mono.
