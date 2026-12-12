# Zampogna

Zampogna is a compiler for the Ciaramella audio DSP language.

Ciaramella is designed around a small declarative, synchronous data-flow model for audio processing. Zampogna parses Ciaramella source files and generates code for multiple targets.

Key traits:
- Declarative
- Synchronous Data flow
- Minimalistic
- Modular

References:
- Getting started and syntax: https://ciaramella.dev
- Technical paper: https://zenodo.org/record/6573430

## Installation

Install from npm:

```bash
npm install -g zampogna
```

Or work from source:

```bash
git clone https://github.com/paolomarrone/Zampogna.git
cd Zampogna
npm install
```

## CLI Usage

If installed globally, use:

```text
Usage: zampogna [options] input_file

Options:
  -i, --initial-block <name>    Initial block name (required)
  -c, --controls <ids>          Control inputs, comma-separated
  -V, --initial-values <pairs>  Initial values, comma-separated key=value pairs
  -B, --bindings <pairs>        Function bindings, comma-separated name=symbol pairs
  -H, --headers <files>         C or C++ headers, comma-separated
  -t, --target <lang>           Target language (default: cpp)
  -o, --output <folder>         Output folder (default: build)
  -d, --debug <bool>            Debug mode: true/false (default: false)
  -h, --help                    Show this help
  -v, --version                 Show version
```

Supported targets: `C`, `cpp`, `VST2`, `yaaaeapa`, `MATLAB`, `js`, `d`.

Example:

```bash
zampogna -i test -t cpp examples/ifelseNormalize/ifelse.crm
```

If you are running from a local clone instead of a global install:

```bash
node src/zampogna-cli.js -i test examples/ifelseNormalize/ifelse.crm
```

Generated files are written under `build/<target>/` by default.

## Including Ciaramella files

The [DSP library](lib/README.md) is a free reimplementation of selected blocks
from [Orastron's Brickworks](https://github.com/Orastron/brickworks) in Ciaramella.
For example, save this as `main.crm` in the repository root.

```text
include "lib/control.crm"
include "lib/mix.crm"

y = main(x, level) {
    y = gain(x, one_pole(level, 0.01))
}
```

Run `zampogna -i main -c level -V level=1 main.crm`.
Each `include` goes on its own line outside blocks.
Paths are relative to the file containing the directive. Each file is included once
per compilation. All files share one global scope. Include cycles are errors.
With a local npm install, use paths such as `node_modules/zampogna/lib/eq.crm`.

The [three-band EQ](examples/eq3) combines three library files.
The [Brickworks examples](examples/brickworks) include five effects and two
monophonic synthesizers with browser presets.

In Node.js, pass `{ filename }` after the target in `zampogna.compile`.
For in-memory files or browser use, also provide `resolve(from, name)` to return
a unique path and `readFile(path)` to return the source text synchronously.

## Math and external functions

Zampogna maps these functions to the target's math library.

- One argument — `abs`, `atan`, `ceil`, `cos`, `exp`, `floor`, `log`, `log2`, `log10`, `sin`, `sqrt`, `tan`, `tanh`.
- Two arguments — `atan2(y, x)`, `max(a, b)`, `min(a, b)`, `pow(x, y)`.

Use `-B` to replace any external function with a target symbol of the same
signature. This example uses Brickworks for `tan` and the C library for `pow`.

```sh
zampogna -t C -i eq3 -c bass,mid,treble,trim -B tan=bw_tanf -H bw_math.h examples/eq3/eq3.crm
```

`-H` adds `#include <bw_math.h>` to the implementation. Pass the Brickworks
include directory to the C compiler with `-I`. Both options work independently.
In the JavaScript API, pass `{ filename, bindings: { tan: 'bw_tanf' }, headers: ['bw_math.h'] }`
as the last argument to `zampogna.compile`.

Ciaramella blocks take precedence over bindings. Unbound calls outside the
standard set keep their original name and produce a warning.

## Running generated code

In C, call `<block>_init` once per instance. C++ initializes the instance on construction.
Set the sample rate before processing the first buffer. Changing it refreshes the coefficients
and preserves delay state. Call `reset` to restore the initial state on the next buffer.

External functions with arguments must be pure. After expanding blocks, Zampogna
can share identical expressions within the same branch and update rate.

Each zero-argument external call runs at most once per reset. In `s = seed()`,
`s` and the initial value of `delay1(s)` share the same result unless `@s` overrides it.

## Delays inside branches

Reset initializes every live `delay1`, including those in inactive branches.
Each delay has its own memory. Inside an `if`, it advances only when its branch runs,
even if its input is defined outside. In nested conditionals, every enclosing branch must be active.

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

## Browser Usage

The web IDE is available at:

https://ciaramella.dev/webide.html

## Examples

Sample projects are available under `examples/`.

For example:

```bash
cd examples/lp_wdf
./build.sh
```

## Credits

Ciaramella and Zampogna are developed by [Orastron](http://orastron.com) in collaboration with the University of Udine.
