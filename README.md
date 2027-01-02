# Zampogna

[**Ciaramella**](https://ciaramella.dev) is a small declarative language for
audio DSP. **Zampogna** is its compiler.

Write a [filter](#a-one-pole-lowpass) as a difference equation, patch
oscillators and envelopes into a [synthesizer](examples/synth/synth_simple.crm),
or connect circuit elements and adaptors to build a
[wave digital filter](examples/wdf/rc_lowpass.crm) (WDF).

All three designs reduce to equations between signals. Zampogna derives
the execution order from those equations, manages the state of each block
and separates coefficient updates from per-sample processing.

**Key traits**

- Declarative
- Synchronous data flow
- Minimalistic
- Modular

Zampogna generates C, C++, JavaScript (AudioWorklet), D and MATLAB,
as well as wrappers for Tibia and VST2.

[Web IDE](https://ciaramella.dev/webide.html) · [Examples](examples/) · [DSP library](lib/README.md) · [Language](#ciaramella) · [Command line](#command-line) · [JavaScript API](#javascript-api) · [From source](#working-from-source)

## A one-pole lowpass

```text
y = lowpass(x, a) {
    y = a * x + (1.0 - a) * delay1(y)
    @y = 0.0
}
```

`delay1(y)` is the previous output and `@y` is its initial value.
The same equation works whether `a` comes from a knob or an audio signal.
You make that choice at [compile time](#command-line).

## Ciaramella

### Blocks and signals

Each signal has one definition per scope. Dependencies determine execution
order, so forward references are legal. Blocks can nest and use lexical
scope. The two calls below share `a` and have independent delay state.

```text
l, r = stereo(xl, xr, a) {
    l = lowpass(xl, a)
    r = lowpass(xr, a)
}
```

Bind multiple outputs in order. Use `_` to discard an output. The built-in
`fs` is the sample rate in Hz. A newline or semicolon ends an equation,
`...` continues it on the next line and `#` starts a comment.

### Feedback and conditions

`delay1` breaks a feedback loop by reading stored state. An apparent
cycle can also arise from two mutually exclusive dependencies.

```text
a, b = route(x, bool forward) {
    a = if (forward) { a = x; } else { a = 0.5 * b; }
    b = if (forward) { b = 0.5 * a; } else { b = x; }
}
```

The graph contains edges in both directions between `a` and `b`. When
`forward` is true, Zampogna schedules `a` first. Otherwise it schedules
`b` first. Negating just the second condition creates an instantaneous
loop when `forward` is false.

A delay inside a branch advances only on samples that take that branch.

```text
y = gated(x, bool enabled) {
    y = if (enabled) {
        y = delay1(x)
    } else {
        y = 0.0
    }
}
```

For `x = [10, 20, 30, 40]` and `enabled = [1, 0, 1, 1]`, the output is
`[0, 0, 10, 30]`. Computing `delay1(x)` outside the `if` gives
`[0, 0, 20, 30]`. Reset initializes delays in both branches.

### Types

Inputs, outputs, locals and constants default to `float`. A block declares
output types in its signature. Both arms of an `if` inherit the types on
the left of the assignment.

| Type | Literals | Meaning |
| --- | --- | --- |
| `float` | `0.0`, `1.5`, `1e-6` | Floating point, also the type of `fs` |
| `int` | `0`, `-1`, `48000` | Signed 32-bit integer |
| `bool` | `true`, `false` | Logical value |

```text
int index, bool wrap = counter(int length) {
    int prev = delay1(index)
    index = (prev + 1) % length
    wrap = index == 0
    @index = -1
}
```

`delay1` preserves its input type. An initializer such as `@index` must have
the same type as its signal. A block may have several definitions with
different input types or arities. Calls select an exact match. An entry
selected by name must have a single definition.

Arithmetic and ordered comparisons require matching numeric types.
`1 / 2` evaluates to `0`, `1.0 / 2.0` to `0.5`, and `1 / 2.0` is a type
error. Equality also accepts booleans. Comparisons return `bool`, the
required type for conditions and the operands of `!`, `&&` and `||`.

Integer addition, subtraction, negation and multiplication wrap at 32 bits.
Integer division truncates toward zero. The remainder operator `%` takes
integers and follows the dividend's sign.
`abs`, `min` and `max` accept integers as well as floats. The absolute value
of the most negative integer wraps to that same integer.

Integer `/` and `%` follow C. The divisor must be nonzero and the quotient
must fit in a signed 32-bit integer. This excludes `-2147483648 / -1`
and `-2147483648 % -1`.

Conversions are explicit.

- `bool(x)` tests for a nonzero value.
- `int(x)` truncates toward zero. The input must be finite and the truncated
  value must fit in a signed 32-bit integer.
- `float(n)` rounds an integer to single precision.
- `int(b)` and `float(b)` convert false and true to zero and one.

Zampogna diagnoses invalid constant operands where possible. Generated
code performs no range or divisor checks. Violating these preconditions
at runtime gives undefined behavior.

C, C++ and D use single precision for `float`. JavaScript and MATLAB use
double precision for intermediate arithmetic. Audio inputs convert per
sample. Native setters convert controls on write. JavaScript and MATLAB
convert them once per buffer. Boolean outputs produce zero or one. Integer defaults
retain all 32 bits internally. A float parameter can lose precision
for integers above 2²⁴.

For `-V`, use `0` or `1` for a boolean and an in-range integer for an
integer input. The JavaScript API also accepts boolean initial values.

### Includes

`include "voice.crm"` resolves relative to the file containing the directive.
`include <filters.crm>` searches the `-I` directories in order, then the
[DSP library](lib/README.md). Relative `-I` paths start at the working directory.

Put each include on its own line outside blocks. Files share one global scope
and load once per compilation.

In `volume.crm`, a one-pole filter smooths gain changes with a 10 ms time
constant. Its feedback runs at audio rate even when `level` is a control.

```text
include <control.crm>
include <mix.crm>

y = volume(x, level) {
    y = gain(x, one_pole(level, 0.01))
}
```

## Command line

With Node.js 18 or later, compile the [lowpass](#a-one-pole-lowpass)
and [gain stage](#includes) saved as `lowpass.crm` and `volume.crm`.

```sh
npm install -g zampogna
zampogna -i lowpass -c a -V a=0.25 -t C lowpass.crm
zampogna -i volume -c level -V level=1 volume.crm
```

With `-c a`, the lowpass caches `1.0 - a` across buffers
and recomputes it when the control changes. Omit `-c a` and `a` becomes
a second audio input. The subtraction moves into the sample loop.

The same choice applies to a whole circuit. In the [RC lowpass](examples/wdf/rc_lowpass.crm),
making `cutoff` a control moves the exponential, the resistance calculation
and the adaptor coefficients out of the loop.

`zampogna -i <entry> [options] input.crm`

| Option | Meaning |
| --- | --- |
| `-i lowpass` | Entry block (required) |
| `-t C` | Target language or wrapper. Choose `cpp` (default), `C`, `js`, `d`, `MATLAB`, [`tibia`](examples/tibia/) or `VST2`. |
| `-o build` | Write files to `build/<target>/` |
| `-c a,b` | Control inputs. Other inputs run at audio rate. |
| `-V a=0.25,b=1` | Initial input values for controls and delays (default 0) |
| `-I dir` | Append a directory to the [include search path](#includes) |
| `-B tan=bw_tanf` | Bind a function to a [target symbol](#math-and-external-functions). |
| `-H bw_math.h` | Include a header in the C or C++ implementation. |
| `-O foldConstants,cse` | [Optimization passes](#optimizations), `all` (default) or `none` |
| `-d true` | Print the syntax tree, scopes, graphs and schedules. |
| `-h`, `-v` | Print help (including long option names) or the compiler version |

For `-t js`, the compiler writes `main.html` and `processor.js`. The
[examples](examples/) show how to run them on localhost.

The CLI writes diagnostics to standard error. Each source diagnostic names
the file where the problem occurs, even for nested includes. Lines start at one.

```text
osc.crm:4: warning: unused variable phase
filter.crm:12: error: type mismatch in +: expected float, got int
```

### Math and external functions

Zampogna maps these calls to the target's math library.

- One argument — `abs`, `atan`, `ceil`, `cos`, `exp`, `floor`, `log`, `log2`, `log10`, `sin`, `sqrt`, `tan`, `tanh`.
- Two arguments — `atan2(y, x)`, `max(a, b)`, `min(a, b)`, `pow(x, y)`.

To use Brickworks for `tan` in the [three-band EQ](examples/filters/eq3.crm),
run this from the repository root.

```sh
node src/zampogna-cli.js -t C -i eq3 -c bass,mid,treble,trim \
    -B tan=bw_tanf -H bw_math.h examples/filters/eq3.crm
```

Pass the Brickworks include directory to the C compiler. Link with `-lm`
where required.

External functions accept and return floats. Bindings for `abs`, `min` and
`max` apply to their float signatures. Ciaramella blocks take precedence
over bindings. Unknown calls retain their name and produce a warning.
Supply a matching function in the target language.

External functions with arguments must be pure. Zampogna may share identical
calls. A zero-argument external call such as `seed()` runs on first use and
keeps its value until reset. Initializing a delay counts as a use.
Independent calls can run in either order.

### Optimizations

| Pass | Effect |
| --- | --- |
| `foldConstants` | Evaluate integer constants, and fold float expressions and casts when target precisions agree |
| `simplifyAlgebra` | Simplify double negation, multiplication or division by one and subtraction of positive zero |
| `copyPropagation` | Remove private aliases such as `t = x` |
| `constantBranches` | Select the live arm of an `if` with a known condition |
| `cse` | Share common expressions within a branch and rate |
| `sink` | Move pure audio-rate computations into the branch that uses them |

## Using the generated C code

The [lowpass command](#command-line) writes `build/C/lowpass.h` and
`build/C/lowpass.c`. The test in `impulse.c` splits an impulse response
across two buffers. The first sample of the second buffer should be
`a * (1 - a)²`.

```c
#include <assert.h>
#include "lowpass.h"

int main(void) {
    lowpass filter;
    float x[] = { 1, 0, 0, 0 };
    float y[4];

    lowpass_init(&filter);
    lowpass_set_sample_rate(&filter, 48000.f);
    lowpass_process(&filter, x, y, 2);
    lowpass_process(&filter, x + 2, y + 2, 2);
    assert(y[2] == 0.140625f);
    return 0;
}
```

```sh
cc -Ibuild/C impulse.c build/C/lowpass.c -o impulse
./impulse
```

### Controls and state

Initialize each instance once. C++ does this in the constructor. Set the
sample rate before the first buffer. C and C++ support in-place processing.

- `lowpass_set_parameter(&filter, lowpass_param_a, 0.5f)` sets the coefficient for the next buffer.
- `lowpass_set_sample_rate` updates rate-dependent coefficients and preserves delay state.
- `lowpass_reset` initializes delays on the next buffer and preserves control values.

## JavaScript API

Install with `npm install zampogna` or use `require('.')` from the repository
root. `compile` returns an array of `{ name, str }` pairs, one per output file.

```js
const fs = require('node:fs')
const zampogna = require('zampogna')

const filename = 'lowpass.crm'
const source = fs.readFileSync(filename, 'utf8')
const options = { filename, controls: ['a'], initial: { a: 0.25 } }

for (const { name, str } of zampogna.compile(source, 'lowpass', 'C', options))
    fs.writeFileSync(name, str)
```

The fourth argument is optional. Use `filename` for relative includes and
`includePaths` for additional search directories. The API also accepts
`bindings: { tan: 'bw_tanf' }`, `headers: ['bw_math.h']` and `debug: true`.

The API throws an `Error` on failure. When a source location is available,
`error.loc.file` and `error.loc.line` identify it without parsing the message.
Warnings go to `console.warn`.

Use `optimizations: ['foldConstants', 'cse']` to select passes,
`optimizations: { cse: false }` to override a default, or `optimizations: false`
to disable all passes.

### Browser

`web/zampogna-web.js` exposes `window.zampogna` and embeds the DSP library.
Run `npm run gen-web` to bundle the compiler and library from the checkout.

For virtual files, pass `filename`, `resolve(from, name)` and `readFile(path)`.
The resolver returns a unique path. The reader returns source text
synchronously or `undefined` for a missing file.

### Graphs

The [lowpass](#a-one-pole-lowpass) graph can be inspected, serialized and
compiled for several targets without parsing the source again.

```js
const program = zampogna.buildGraph(source, options)
const flat = zampogna.flatten(program, 'lowpass')
const { prepared, optimized } = zampogna.inspect(flat, options)
const files = zampogna.compileGraph(flat, 'cpp', options)
```

`buildGraph` stores each definition once. `flatten` expands calls for one
entry and records each node's `origin` and `instance`. Both `inspect` and
`compileGraph` leave the flat graph unchanged. All graphs are JSON-serializable.

`prepared` and `optimized` each contain `process`, `init` and `state`.
Use `schedule` for execution order. Surviving nodes keep their IDs and
relative order in `nodes` across both stages.
Each output of an `if` has its own node with inputs `[condition, then, else]`.
`init.outputs[i]` initializes signal `state[i]` in `process`.

| Field | Meaning |
| --- | --- |
| `node.inputs`, `node.outputs` | Signal IDs read and produced by a node |
| `node.types` | In `buildGraph` and `flatten`, one type per output in `node.outputs` order. |
| `node.type` | In `inspect`, each node has one output and a single type. |
| `node.guards` | Optional enclosing branches, outermost first. Each pair is `[conditionSignal, arm]`, with 0 for then and 1 for else. |
| `rates[signalId]` | `constant`, `sampleRate`, `control` or `audio` |
| `controls[nodeId]` | Control dependencies in the optimized graph |
| `schedule` | Node IDs in dataflow order (`prepared`) or execution order after branch reconstruction (`optimized`) |

#### Source locations

Pass `sourceMap: true` to `buildGraph` to get `program.sourceMap`.
`definitions[id]` locates a block name. `nodes[id]` lists the occurrences
of a node, including references to a variable. Use the definition node ID
or a flat node's `origin`. Each location includes a one-based `line` and
a range that selects `files[file].slice(start, end)`.

With the same option, `inspect` returns a separate `sourceMap`.
For a shared expression, `sourceMap.process[id]` or `sourceMap.init[id]`
lists the prepared node IDs merged into optimized node `id`, including
the retained node. Each prepared node keeps its own `origin` and `instance`.

## Working from source

```sh
git clone https://github.com/paolomarrone/Zampogna.git
cd Zampogna
npm ci
npm test
```

Use `node src/zampogna-cli.js` in place of `zampogna`. Run repository
commands from the root directory. When `cc` or `c++` is available the
tests also compile and run a generated processor.

`npm run gen-grammar` regenerates [the parser](src/parser.js) from the
[grammar](src/grammar.jison) and [lexer](src/lexer.jisonflex).
`npm run plot:library` regenerates the [library plots](lib/plots).

[Buchla patch](examples/) · [Wave digital filters](examples/wdf/) · [Tibia plugins](examples/tibia/) · [WDF benchmarks](examples/wdf_comp/)

## Credits

Ciaramella and Zampogna are developed by [Orastron](https://www.orastron.com)
in collaboration with the University of Udine.

[Technical paper](https://zenodo.org/record/6573430) · [ChangeLog](ChangeLog) · [ISC license](LICENSE)
