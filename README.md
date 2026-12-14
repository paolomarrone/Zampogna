# Zampogna

Zampogna is a compiler for the [Ciaramella](https://ciaramella.dev) audio DSP language.

**Key traits**

- Declarative
- Synchronous data flow
- Minimalistic
- Modular

Here's a one-pole lowpass filter.

```text
y = lowpass(x, a) {
    y = a * x + (1 - a) * delay1(y)
    @y = 0
}
```

`delay1(y)` reads the previous output. `@y = 0` sets its initial value.

Zampogna determines the execution order at compile time, shares common
subexpressions and separates control updates from per-sample processing.

It generates C, C++, JavaScript (AudioWorklet), D and MATLAB code,
with wrappers for Tibia and VST2.

[Web IDE](https://ciaramella.dev/webide.html) · [Examples](examples/) · [DSP library](lib/README.md) · [Paper](https://zenodo.org/record/6573430)

## Installation

Requires Node.js 18 or later.

```sh
npm install -g zampogna
```

You can also run Zampogna from a clone.

```sh
git clone https://github.com/paolomarrone/Zampogna.git
cd Zampogna
npm ci
npm test
```

In that case, use `node src/zampogna-cli.js` in place of `zampogna`.

## Quick start

Save the filter above as `lowpass.crm` and compile it to C.

```sh
zampogna -i lowpass -c a -V a=0.25 -t C lowpass.crm
```

`-c a` makes `a` a control. Look in `build/C/lowpass.c` and you'll find
`1 - a` outside the sample loop. `-V a=0.25` sets the initial coefficient.
The first three samples of the impulse response are `0.25, 0.1875, 0.140625`.

The CLI defaults to C++. Use `-t` to select `C`, `cpp`, `js`, `d`, `MATLAB`,
`tibia` or `VST2`. Run `zampogna --help` for all options.

## DSP library and examples

The [DSP library](lib/README.md) includes wave digital elements and a free
reimplementation of selected [Orastron Brickworks](https://github.com/Orastron/brickworks)
modules in Ciaramella.

- [Examples](examples/) — start with a [stereo amplifier](examples/basic/stereo_amp) or a [sawtooth oscillator](examples/synth/saw).
- [Effects](examples/brickworks#effects) — phaser, cabinet, three-band EQ, compressor and noise gate.
- [Synths](examples/brickworks#synths) — two monophonic instruments you can play in the browser.
- [Wave digital filters](examples/wdf) — from an [RC highpass](examples/wdf/rc_highpass) to a [guitar pickup](examples/wdf/guitar_pickup).
- [wdf_compiler comparison](examples/wdf_comp) — four circuits, output checks and benchmarks.

### Using the library

For a gain control with 10 ms smoothing, save this as `main.crm`.

```text
include <control.crm>
include <mix.crm>

y = main(x, level) {
    y = gain(x, one_pole(level, 0.01))
}
```

```sh
zampogna -i main -c level -V level=1 main.crm
```

- `include "voice.crm"` reads a file relative to the including file.
- `include <mix.crm>` searches the `-I` directories in order, then the standard library.

To search `custom/` before `shared/`, run

```sh
zampogna -I custom -I shared -i main -c level -V level=1 main.crm
```

Relative `-I` paths start at the working directory. `include` is a reserved keyword.
Put each include on its own line outside blocks. Files share one global scope
and load once per compilation.

### Running the examples

To try the [WDF lowpass](examples/wdf/rc_lowpass) with a microphone, start a local server.

```sh
node src/zampogna-cli.js -t js -i rc_lowpass -c cutoff -V cutoff=0.5 examples/wdf/rc_lowpass/rc_lowpass.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html) and click **Start**.

`npm run plot:impulse` writes SVG impulse responses to `build/plots/`.

## Tibia

```sh
zampogna -t tibia -i eq3 -c bass,mid,treble,trim examples/filters/eq3/eq3.crm
```

Zampogna writes the C processor, `plugin.h` and a starter `product.json` to
`build/tibia/`. The wrapper includes the processor's `.c` file directly.

Use the generated JSON to try the effect. To customize labels, ranges and units,
keep your own [product.json](examples/filters/eq3/product.json) outside `build/`
and pass it directly to Tibia. Keep controls in block order.
See the [Tibia examples](examples/tibia) for plugins, apps and firmware.

## Math and external functions

Zampogna maps these functions to the target's math library.

- One argument — `abs`, `atan`, `ceil`, `cos`, `exp`, `floor`, `log`, `log2`, `log10`, `sin`, `sqrt`, `tan`, `tanh`.
- Two arguments — `atan2(y, x)`, `max(a, b)`, `min(a, b)`, `pow(x, y)`.

Use `-B` to bind a function to a target symbol with the same signature.
This [three-band EQ](examples/filters/eq3) uses Brickworks for `tan` and the C library for `pow`.

```sh
zampogna -t C -i eq3 -c bass,mid,treble,trim -B tan=bw_tanf -H bw_math.h examples/filters/eq3/eq3.crm
```

`-H` adds `#include <bw_math.h>` to the implementation. Pass the Brickworks
include directory to the C compiler with `-I`. Both options work independently.

Ciaramella blocks take precedence over bindings. Unbound calls outside the
standard set keep their original name and produce a warning.

## JavaScript API

`compile(source, entry, target, options)` returns an array of generated files.
Use `require('.')` when running this example from the repository root.

```js
const fs = require('node:fs')
const zampogna = require('zampogna')

const filename = 'lowpass.crm'
const source = fs.readFileSync(filename, 'utf8')
const files = zampogna.compile(source, 'lowpass', 'C', {
    filename,
    controls: ['a'],
    initial: { a: 0.25 }
})
for (const { name, str } of files)
    fs.writeFileSync(name, str)
```

The fourth argument is optional. Use `filename` for relative includes and
`includePaths` for additional search directories. For external functions,
pass `bindings` such as `{ tan: 'bw_tanf' }` and `headers` such as `['bw_math.h']`.
Set `debug: true` to print the syntax tree, scopes, graphs and schedules.

Run `npm run gen-web` to build `web/zampogna-web.js` for the current source.
It exposes `window.zampogna` and embeds `lib/*.crm` and the precompiled templates.
The checked-in bundle tracks the last release.

Standard includes work without a filename or callbacks.
For virtual files, supply `resolve(from, name)` to return a unique path and
`readFile(path)` to return the source text synchronously. Return `undefined`
for a missing file so the search can continue.

### Graphs

```js
const program = zampogna.buildGraph(source, { filename })
const flat = zampogna.flatten(program, 'lowpass')
const options = { controls: ['a'], initial: { a: 0.25 } }
const { prepared, optimized } = zampogna.inspect(flat, options)
const files = zampogna.compileGraph(flat, 'C', options)
```

All stages are plain JSON data. `buildGraph` stores each definition once.
`flatten` expands one entry, keeping each node's `origin` and `instance`.
Reuse the flat graph with different controls, initial values or targets.

Each node produces the signal IDs in `outputs` and reads those in `inputs`.
Removing an output leaves the other IDs unchanged.
An optional `guards` list records enclosing branches as pairs of condition
signal ID and arm (0 for then, 1 for else), outermost first.

`inspect` returns the graphs before and after the selected optimizations.
Each `if` output becomes a separate merge with three inputs (condition,
then, else). This lets the scheduler interleave independent outputs.
In both stages, `init.outputs[i]` initializes signal `state[i]` in `process`.
Look up a signal's rate in `rates[signalId]`. The optimized graphs also list
control dependencies in `controls[nodeId]` and execution order in `schedule`
(node IDs).

### Graph optimizations

All passes are enabled by default. Select a subset with `-O`, or use
`-O none` to compare with the prepared graph.

```sh
zampogna -i lowpass -c a -O foldConstants,cse lowpass.crm
```

| Pass | Effect |
|---|---|
| `foldConstants` | Evaluate constant expressions when float and double results agree at float precision |
| `simplifyAlgebra` | Simplify `-(-x)`, `1 * x`, `x * 1`, `x / 1` and `x - 0` |
| `copyPropagation` | Remove private aliases such as `t = x` |
| `constantBranches` | Select the live arm of an `if` with a known condition |
| `cse` | Share common expressions within a branch and rate |
| `sink` | Move pure audio-rate computations into the branch that uses them |

In the JavaScript API, use `optimizations: ['foldConstants', 'cse']` to select
passes, `optimizations: { cse: false }` to override a default, or
`optimizations: false` to disable all passes.

The compiler resolves conditional feedback before optimization. If a cycle
needs different orders in the two arms, only the operations in that cycle
are specialized. The scheduler then computes one static order for both arms.

## Execution model

In C, call `<block>_init` once per instance. C++ initializes the instance on
construction. Set the sample rate before processing the first buffer.
Changing it refreshes the coefficients and preserves delay state.
A reset initializes all live delays on the next buffer, including those in
inactive branches.

### Delays inside branches

Each `delay1` has its own memory. Inside an `if`, it advances only when its
branch runs, even if its input comes from outside. In nested conditionals,
every enclosing branch must be active.

```text
y = gatedDelay(x, enabled) {
    previous = delay1(x)
    y = if (enabled) {
        y = delay1(x)
    } else {
        y = previous
    }
}
```

With zero initialization, `x = [10, 20, 30, 40]` and `enabled = [1, 0, 1, 1]` give
`y = [0, 10, 10, 30]`. The inner delay skips the second sample.

### External calls

External functions with arguments must be pure. After expanding blocks,
Zampogna can share identical expressions within the same branch and update rate.

Each zero-argument external call runs on first use and keeps its value until
reset. A call inside an `if` waits for its branch to run unless a delay needs
it at reset. In `s = seed()`, `s` and the initial value of `delay1(s)` share the
same result unless `@s` overrides it.

## References and credits

[Language reference](https://ciaramella.dev) · [Technical paper](https://zenodo.org/record/6573430) · [ChangeLog](ChangeLog)

Ciaramella and Zampogna are developed by [Orastron](https://www.orastron.com)
in collaboration with the University of Udine.
