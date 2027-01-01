# Zampogna

Zampogna compiles [Ciaramella](https://ciaramella.dev) audio DSP code to C,
C++, JavaScript (AudioWorklet), D and MATLAB. It also generates wrappers for
Tibia and VST2.

**Key traits**

- Declarative
- Synchronous data flow
- Minimalistic
- Modular

[Web IDE](https://ciaramella.dev/webide.html) · [Examples](examples/) · [DSP library](lib/README.md) · [Compiler reference](REFERENCE.md) · [JavaScript API](REFERENCE.md#javascript-api)

## A one-pole lowpass

Save this as `lowpass.crm`.

```text
y = lowpass(x, a) {
    y = a * x + (1.0 - a) * delay1(y)
    @y = 0.0
}
```

`delay1(y)` reads the previous output. `@y = 0.0` sets its initial value.

Signals default to `float`. Use `1.0` for a float and `1` for an integer.
See [Types](REFERENCE.md#types) for counters, flags and conversions.

With Node.js 18 or later, install Zampogna and compile the filter to C.

```sh
npm install -g zampogna
zampogna -i lowpass -c a -V a=0.25 -t C lowpass.crm
```

`-c a` makes `a` a control. Look in `build/C/lowpass.c` and you'll find
`1.0 - a` outside the sample loop. With `a` set to 0.25, the impulse response
starts with `0.25, 0.1875, 0.140625`.

Zampogna determines the execution order at compile time and shares common
subexpressions. See [how to run the filter in C](REFERENCE.md#controls-and-state).

## Using the library

The [DSP library](lib/README.md) includes wave digital elements and a free
reimplementation of selected [Orastron Brickworks](https://github.com/Orastron/brickworks)
modules in Ciaramella.

Here's a gain control with 10 ms of smoothing.

```text
include <control.crm>
include <mix.crm>

y = main(x, level) {
    y = gain(x, one_pole(level, 0.01))
}
```

Save it as `main.crm` and compile it to C++, the default target.

```sh
zampogna -i main -c level -V level=1 main.crm
```

## From source

```sh
git clone https://github.com/paolomarrone/Zampogna.git
cd Zampogna
npm ci
npm test
npm run examples -- -t js buchla
```

When `cc` or `c++` is available, `npm test` also compiles and runs a
processor with that compiler.

Use `node src/zampogna-cli.js` in place of `zampogna`.
Play the [Buchla patch](examples) in your browser,
explore the [wave digital filters](examples/wdf) or
[build a plugin with Tibia](examples/tibia).

## Credits

Ciaramella and Zampogna are developed by [Orastron](https://www.orastron.com)
in collaboration with the University of Udine.

[Technical paper](https://zenodo.org/record/6573430) · [ChangeLog](ChangeLog)
