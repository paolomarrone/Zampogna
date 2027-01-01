# Zampogna compiler reference

[Quick start](README.md#a-one-pole-lowpass) · [DSP library](lib/README.md) · [JavaScript API](#javascript-api) · [Graphs](#graphs)

## Command line

```sh
zampogna -i lowpass -c a -V a=0.25 -t C lowpass.crm
```

| Option | Meaning |
| --- | --- |
| `-i lowpass` | Entry block (required) |
| `-t C` | Target language or wrapper. Choose `cpp` (default), `C`, `js`, `d`, `MATLAB`, [`tibia`](examples/tibia) or `VST2`. |
| `-o build` | Write files to `build/<target>/` |
| `-c a,b` | Control inputs. Other inputs run at audio rate. |
| `-V a=0.25,b=1` | Initial input values for controls and delays (default 0) |
| `-I dir` | Append a directory to the [include search path](#includes) |
| `-B tan=bw_tanf` | Bind a function to a [target symbol](#math-and-external-functions). |
| `-H bw_math.h` | Include a header in the C or C++ implementation. |
| `-O foldConstants,cse` | [Optimization passes](#optimizations), `all` (default) or `none` |
| `-d true` | Print the syntax tree, scopes, graphs and schedules. |

## Includes

`include "voice.crm"` resolves relative to the file containing the directive.
`include <filters.crm>` searches the `-I` directories in order, then the
[DSP library](lib/README.md). Relative `-I` paths start at the working directory.

Put each include on its own line outside blocks. Files share one global scope
and load once per compilation.

## Types

An omitted type means `float` on inputs, outputs, local signals and constants.
Declare each type once. A block body uses the output types from its signature.
In an `if`, both branches use the types on the left of the `if`.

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

Arithmetic and ordered comparisons require two numbers of the same type.
Equality also accepts two booleans. Comparisons produce `bool`. Conditions
and the operands of `!`, `&&` and `||` must be boolean. For example, use
`float(x > 0.0)` to turn a positive sample into a gain of one.

Integer arithmetic wraps at 32 bits. Integer division truncates toward zero.
The remainder operator `%` takes integers and follows the dividend's sign.
Integer division and remainder return zero for a zero divisor.
`abs`, `min` and `max` accept integers as well as floats. The absolute value
of the most negative integer wraps to that same integer.

Conversions are explicit.

- `bool(x)` tests for a nonzero value.
- `int(x)` truncates a float toward zero, clamps to the signed 32-bit range
  and maps NaN to zero.
- `float(n)` rounds an integer to single precision.
- `int(b)` and `float(b)` convert false and true to zero and one.

C, C++ and D use single precision for float signals. JavaScript and MATLAB
keep their usual double precision for intermediate float arithmetic.
Audio buffers and parameter APIs stay numeric. Each audio input converts
to its declared type per sample. Native setters convert controls on write.
JavaScript and MATLAB convert controls once per buffer. Boolean outputs
produce zero or one. Integer defaults retain all 32 bits internally.
A float parameter API can lose precision for integers above 2²⁴.
For `-V`, use `0` or `1` for a boolean and an in-range integer for an
integer input. The JavaScript API also accepts boolean initial values.

### Migrating float-only code

Write `1.0 - a` and `@y = 0.0` for float signals. Scientific notation
already denotes a float. Declare flags as `bool` or convert a numeric
condition explicitly. Use `float(flag)` when a flag enters a numeric
expression. In particular, `1 / 2` now evaluates to zero. Write
`1.0 / 2.0` to obtain one half.

## Controls and state

Initialize each C instance once. C++ does this on construction.
Set the sample rate before the first buffer. Changing it updates the
coefficients and preserves delay state.

For the [lowpass example](README.md#a-one-pole-lowpass), include `lowpass.h`
and link with `lowpass.c`.

```c
lowpass filter;
lowpass_init(&filter);
lowpass_set_sample_rate(&filter, 48000.f);

lowpass_set_parameter(&filter, lowpass_param_a, 0.25f);
lowpass_process(&filter, input, output, n);
```

Pass new control values between buffers. Zampogna updates the coefficients
that depend on those controls before processing the next sample.
For in-place processing in C and C++, pass the same buffer as input and
output. Keep the processor's state separate from the audio buffers.

Each `delay1` has its own memory. A delay inside an `if` advances only
when its branch runs. Reset initializes all live delays on the next buffer,
including those in inactive branches.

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
`[0, 0, 10, 30]`. The delay skips the second input sample.

## Math and external functions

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

## Optimizations

| Pass | Effect |
| --- | --- |
| `foldConstants` | Evaluate integer constants, and fold float expressions and casts when target precisions agree |
| `simplifyAlgebra` | Simplify double negation, multiplication or division by one and subtraction of positive zero |
| `copyPropagation` | Remove private aliases such as `t = x` |
| `constantBranches` | Select the live arm of an `if` with a known condition |
| `cse` | Share common expressions within a branch and rate |
| `sink` | Move pure audio-rate computations into the branch that uses them |

## JavaScript API

Install locally with `npm install zampogna`. From the repository root you
can use `require('.')` instead.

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

Use `optimizations: ['foldConstants', 'cse']` to select passes,
`optimizations: { cse: false }` to override a default, or `optimizations: false`
to disable all passes.

### Browser

`web/zampogna-web.js` exposes `window.zampogna` and embeds the DSP library.
The bundle tracks the last release. Run `npm run gen-web` to build it from source.

For virtual files, pass `filename`, `resolve(from, name)` and `readFile(path)`.
The resolver returns a unique path. The reader returns source text
synchronously or `undefined` for a missing file.

## Graphs

Using `source` and `options` from the [API example](#javascript-api), inspect
the filter before and after optimization and generate C++ from the same graph.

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

### Source locations

Pass `sourceMap: true` to `buildGraph` to get `program.sourceMap`.
`definitions[id]` locates a block name. `nodes[id]` lists the occurrences
of a node, including references to a variable. Use the definition node ID
or a flat node's `origin`. Each location includes a one-based `line` and
a range that selects `files[file].slice(start, end)`.

With the same option, `inspect` returns a separate `sourceMap`.
For a shared expression, `sourceMap.process[id]` or `sourceMap.init[id]`
lists the prepared node IDs merged into optimized node `id`, including
the retained node. Each prepared node keeps its own `origin` and `instance`.
