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
y = gated(x, enabled) {
    y = if (enabled) {
        y = delay1(x)
    } else {
        y = 0
    }
}
```

For `x = [10, 20, 30, 40]` and `enabled = [1, 0, 1, 1]`, the output is
`[0, 0, 10, 30]`. The delay skips the second input sample.

## Math and external functions

Zampogna maps these calls to the target's math library.

- One argument — `abs`, `atan`, `ceil`, `cos`, `exp`, `floor`, `log`, `log2`, `log10`, `sin`, `sqrt`, `tan`, `tanh`.
- Two arguments — `atan2(y, x)`, `max(a, b)`, `min(a, b)`, `pow(x, y)`.

To use Brickworks for `tan` in the [three-band EQ](examples/filters/eq3),
run this from the repository root.

```sh
node src/zampogna-cli.js -t C -i eq3 -c bass,mid,treble,trim \
    -B tan=bw_tanf -H bw_math.h examples/filters/eq3/eq3.crm
```

Pass the Brickworks include directory to the C compiler. Link with `-lm`
where required.

Ciaramella blocks take precedence over bindings. Unknown calls retain their
name and produce a warning. Supply a matching function in the target language.

External functions with arguments must be pure. Zampogna may share identical
calls. A zero-argument external call such as `seed()` runs on first use and
keeps its value until reset. Initializing a delay counts as a use.
Independent calls can run in either order.

## Optimizations

| Pass | Effect |
| --- | --- |
| `foldConstants` | Evaluate constants when float and double results agree at float precision |
| `simplifyAlgebra` | Simplify `-(-x)`, `1 * x`, `x * 1`, `x / 1` and `x - 0` |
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
| `node.guards` | Optional enclosing branches, outermost first. Each pair is `[conditionSignal, arm]`, with 0 for then and 1 for else. |
| `rates[signalId]` | `constant`, `sampleRate`, `control` or `audio` |
| `controls[nodeId]` | Control dependencies in the optimized graph |
| `schedule` | Node IDs in dataflow order (`prepared`) or execution order after branch reconstruction (`optimized`) |

### Source locations

Pass `sourceMap: true` to `buildGraph` to get `program.sourceMap`.
`definitions[id]` locates a block name. `nodes[id]` lists the occurrences
of a node, including references to a variable. Use the definition node ID
or a flat node's `origin`. Each range selects `files[file].slice(start, end)`.

With the same option, `inspect` returns a separate `sourceMap`.
For a shared expression, `sourceMap.process[id]` or `sourceMap.init[id]`
lists the prepared node IDs merged into optimized node `id`, including
the retained node. Each prepared node keeps its own `origin` and `instance`.
