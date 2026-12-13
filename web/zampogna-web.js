var zampogna = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // src/preprocessor.js
  var require_preprocessor = __commonJS({
    "src/preprocessor.js"(exports) {
      "use strict";
      var directive = /^[ \t]*include[ \t]*["']/m;
      var node = typeof process !== "undefined" && process.versions?.node;
      var EOF = 1;
      function parseSource(parser, code, { filename, resolve, readFile } = {}) {
        if (!directive.test(code))
          return parser.parse(code);
        if (node && filename && !resolve && !readFile) {
          const path = __require("path");
          const fs = __require("fs");
          filename = fs.existsSync(filename) ? fs.realpathSync(filename) : path.resolve(filename);
          resolve = (from, name) => fs.realpathSync(path.resolve(path.dirname(from), name));
          readFile = (file) => fs.readFileSync(file, "utf8");
        }
        const active = /* @__PURE__ */ new Set();
        const done = /* @__PURE__ */ new Set();
        const stmts = [];
        visit(filename || "<input>", code);
        return { name: "PROGRAM", stmts };
        function visit(file, source) {
          active.add(file);
          const lines = source.split(/\r\n?|\n/);
          let start = 0;
          for (const [i, line] of lines.entries()) {
            if (!directive.test(line))
              continue;
            parse(file, lines, start, i);
            include(file, line, i + 1);
            start = i + 1;
          }
          parse(file, lines, start, lines.length);
          active.delete(file);
          done.add(file);
        }
        function include(from, line, number) {
          const where = from + ":" + number;
          const match = /^\s*include\s+"([^"]+)"\s*;?\s*(?:#.*)?$/.exec(line);
          if (!match)
            throw new Error(where + ': expected include "file.crm" on its own line');
          if (!filename)
            throw new Error(where + ": include requires a source filename");
          if (!resolve || !readFile)
            throw new Error(where + ": provide resolve and readFile to load includes");
          const name = match[1];
          let file, source;
          try {
            file = resolve(from, name);
            if (active.has(file))
              throw new Error("Circular include: " + [...active, file].join(" -> "));
            if (done.has(file))
              return;
            source = readFile(file);
            if (typeof source !== "string")
              throw new Error("Source file not found");
          } catch (err) {
            throw new Error(where + ': include "' + name + '": ' + err.message);
          }
          visit(file, source);
        }
        function parse(file, lines, start, end) {
          if (start === end)
            return;
          try {
            const part = parser.parse(lines.slice(start, end).join("\n"));
            stmts.push(...part.stmts);
          } catch (err) {
            if (end < lines.length && err.hash?.token === EOF)
              throw new Error(file + ":" + (end + 1) + ": include is only allowed at file scope");
            err.message = err.message.replace(
              /^(.+) on line (\d+)/,
              (_, message, line) => file + ":" + (start + Number(line)) + ": " + message
            );
            throw err;
          }
        }
      }
      exports.parseSource = parseSource;
    }
  });

  // src/functions.js
  var require_functions = __commonJS({
    "src/functions.js"(exports, module) {
      "use strict";
      var arity = /* @__PURE__ */ new Map([
        ["sin", 1],
        ["cos", 1],
        ["tan", 1],
        ["atan", 1],
        ["atan2", 2],
        ["tanh", 1],
        ["exp", 1],
        ["log", 1],
        ["log2", 1],
        ["log10", 1],
        ["pow", 2],
        ["sqrt", 1],
        ["abs", 1],
        ["floor", 1],
        ["ceil", 1],
        ["min", 2],
        ["max", 2]
      ]);
      var identifier = /^[a-zA-Z_]\w*$/;
      var qualified = /^(::)?[a-zA-Z_]\w*(::[a-zA-Z_]\w*)*$/;
      var dotted = /^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/;
      function floatName(id) {
        return id === "min" || id === "max" ? "f" + id : id;
      }
      var c = { symbol: identifier, header: "math.h", math: (id) => id === "abs" ? "fabsf" : floatName(id) + "f" };
      var cpp = { symbol: qualified, header: "cmath", math: (id) => "std::" + floatName(id) };
      var targets = {
        C: c,
        yaaaeapa: c,
        cpp,
        VST2: cpp,
        d: { symbol: dotted, math: (id) => "std.math." + floatName(id) },
        js: { symbol: dotted, math: (id) => "Math." + id },
        MATLAB: { symbol: dotted, math: (id) => id === "pow" ? "power" : id }
      };
      function checkOptions(target, { bindings = {}, headers = [] } = {}) {
        if (!Object.hasOwn(targets, target))
          throw new Error("Unsupported target: " + target);
        const { symbol, header } = targets[target];
        if (!bindings || typeof bindings !== "object" || Array.isArray(bindings))
          throw new Error("Expected bindings to be an object");
        for (const [key, name] of Object.entries(bindings))
          if (!identifier.test(key) || typeof name !== "string" || !symbol.test(name))
            throw new Error("Invalid function binding: " + key + "=" + name);
        if (!Array.isArray(headers) || headers.some((h) => typeof h !== "string" || !h.trim() || /[<>"\r\n\0]/.test(h)))
          throw new Error("Invalid header list");
        if (headers.length && !header)
          throw new Error("Headers require a C or C++ target");
      }
      function resolve(target, blocks, { bindings = {}, headers = [] } = {}) {
        const { math: mathName, header } = targets[target];
        const symbols = /* @__PURE__ */ new Map();
        let math = false;
        for (const { operation, id } of blocks) {
          if (operation !== "EXTERNAL_FUNC_CALL" || symbols.has(id))
            continue;
          if (Object.hasOwn(bindings, id))
            symbols.set(id, bindings[id]);
          else if (arity.has(id)) {
            symbols.set(id, mathName(id));
            math = true;
          } else
            symbols.set(id, id);
        }
        if (math && header)
          headers = [header, ...headers];
        return { symbols, headers: [...new Set(headers)], math };
      }
      module.exports = { arity, checkOptions, resolve };
    }
  });

  // src/grammar.js
  var require_grammar = __commonJS({
    "src/grammar.js"(exports, module) {
      var grammar = (function() {
        var o = function(k, v, o2, l) {
          for (o2 = o2 || {}, l = k.length; l--; o2[k[l]] = v) ;
          return o2;
        }, $V0 = [1, 8, 25, 52], $V1 = [1, 10], $V2 = [1, 11], $V3 = [1, 30], $V4 = [1, 26], $V5 = [1, 25], $V6 = [1, 27], $V7 = [1, 29], $V8 = [1, 32], $V9 = [1, 8, 25, 30, 32, 34, 35, 37, 38, 39, 40, 42, 43, 45, 46, 52], $Va = [2, 48], $Vb = [1, 8, 15, 25, 26, 30, 52], $Vc = [1, 36], $Vd = [1, 8, 15, 25, 26, 30, 32, 52], $Ve = [1, 37], $Vf = [1, 38], $Vg = [1, 8, 15, 25, 26, 30, 32, 34, 35, 52], $Vh = [1, 39], $Vi = [1, 40], $Vj = [1, 41], $Vk = [1, 42], $Vl = [1, 8, 15, 25, 26, 30, 32, 34, 35, 37, 38, 39, 40, 52], $Vm = [1, 43], $Vn = [1, 44], $Vo = [1, 8, 15, 25, 26, 30, 32, 34, 35, 37, 38, 39, 40, 42, 43, 52], $Vp = [1, 45], $Vq = [1, 46], $Vr = [1, 8, 15, 25, 26, 30, 32, 34, 35, 37, 38, 39, 40, 42, 43, 45, 46, 52], $Vs = [2, 55], $Vt = [2, 54], $Vu = [1, 81], $Vv = [8, 18, 25, 52], $Vw = [1, 98], $Vx = [2, 12], $Vy = [16, 24];
        var parser = {
          trace: function trace() {
          },
          yy: {},
          symbols_: { "error": 2, "program": 3, "program_stmts0": 4, "program_stmt": 5, "const": 6, "block_def": 7, "END": 8, "assignment": 9, "ids_list1": 10, "ASSIGN": 11, "id": 12, "LPAREN": 13, "exprs_list0": 14, "RPAREN": 15, "LBRACE": 16, "block_stmts1": 17, "RBRACE": 18, "anonym_block_def": 19, "if_then_else": 20, "IF": 21, "expr": 22, "mayend": 23, "ELSE": 24, "INIT": 25, "COMMA": 26, "block_stmt": 27, "or_expr": 28, "and_expr": 29, "OR": 30, "equality_expr": 31, "AND": 32, "relational_expr": 33, "EQUAL": 34, "NOTEQUAL": 35, "additive_expr": 36, "LESS": 37, "LESSEQUAL": 38, "GREATER": 39, "GREATEREQUAL": 40, "multiplicative_expr": 41, "PLUS": 42, "MINUS": 43, "unary_expr": 44, "TIMES": 45, "DIV": 46, "primary_expr": 47, "NOT": 48, "number": 49, "SAMPLERATE": 50, "fb_call": 51, "ID": 52, "NUMBER": 53, "exprs_list1": 54, "$accept": 0, "$end": 1 },
          terminals_: { 2: "error", 8: "END", 11: "ASSIGN", 13: "LPAREN", 15: "RPAREN", 16: "LBRACE", 18: "RBRACE", 21: "IF", 24: "ELSE", 25: "INIT", 26: "COMMA", 30: "OR", 32: "AND", 34: "EQUAL", 35: "NOTEQUAL", 37: "LESS", 38: "LESSEQUAL", 39: "GREATER", 40: "GREATEREQUAL", 42: "PLUS", 43: "MINUS", 45: "TIMES", 46: "DIV", 48: "NOT", 50: "SAMPLERATE", 52: "ID", 53: "NUMBER" },
          productions_: [0, [3, 1], [4, 2], [4, 0], [5, 1], [5, 1], [5, 1], [6, 1], [7, 9], [19, 5], [20, 16], [23, 2], [23, 0], [10, 1], [10, 2], [10, 3], [17, 2], [17, 1], [27, 2], [27, 2], [27, 2], [27, 2], [27, 1], [9, 3], [22, 1], [28, 1], [28, 3], [29, 1], [29, 3], [31, 1], [31, 3], [31, 3], [33, 1], [33, 3], [33, 3], [33, 3], [33, 3], [36, 1], [36, 3], [36, 3], [41, 1], [41, 3], [41, 3], [44, 1], [44, 2], [44, 2], [44, 2], [47, 1], [47, 1], [47, 1], [47, 3], [47, 1], [12, 1], [49, 1], [51, 4], [14, 0], [14, 1], [54, 1], [54, 3]],
          performAction: function anonymous(yytext, yyleng, yylineno, yy, yystate, $$, _$) {
            var $0 = $$.length - 1;
            switch (yystate) {
              case 1:
                this.$ = {
                  name: "PROGRAM",
                  stmts: $$[$0]
                };
                return this.$;
                break;
              case 2:
              case 16:
                $$[$0 - 1].push(...$$[$0]);
                break;
              case 3:
                this.$ = [];
                break;
              case 4:
              case 5:
              case 13:
              case 57:
                this.$ = [$$[$0]];
                break;
              case 6:
              case 22:
              case 55:
                this.$ = [];
                break;
              case 7:
              case 17:
              case 24:
              case 25:
              case 27:
              case 29:
              case 32:
              case 37:
              case 40:
              case 43:
              case 45:
              case 47:
              case 48:
              case 51:
              case 56:
                this.$ = $$[$0];
                break;
              case 8:
                this.$ = {
                  name: "BLOCK_DEF",
                  id: $$[$0 - 6],
                  inputs: $$[$0 - 4],
                  outputs: $$[$0 - 8],
                  body: $$[$0 - 1]
                };
                break;
              case 9:
                this.$ = {
                  name: "ANONYM_BLOCK_DEF",
                  id: { name: "ID", val: "" },
                  inputs: [],
                  outputs: $$[$0 - 4],
                  body: $$[$0 - 1]
                };
                break;
              case 10:
                this.$ = {
                  name: "IF_THEN_ELSE",
                  condition: $$[$0 - 11],
                  outputs: $$[$0 - 15],
                  if: {
                    name: "ANONYM_BLOCK_DEF",
                    id: { name: "ID", val: "" },
                    inputs: [],
                    outputs: $$[$0 - 15],
                    body: $$[$0 - 7]
                  },
                  else: {
                    name: "ANONYM_BLOCK_DEF",
                    id: { name: "ID", val: "" },
                    inputs: [],
                    outputs: $$[$0 - 15],
                    body: $$[$0 - 1]
                  }
                };
                break;
              case 14:
                $$[$0].init = true;
                this.$ = [$$[$0]];
                break;
              case 15:
                this.$ = [$$[$0 - 2]].concat($$[$0]);
                break;
              case 18:
              case 19:
              case 20:
              case 21:
                this.$ = [$$[$0 - 1]];
                break;
              case 23:
                this.$ = {
                  name: "ASSIGNMENT",
                  expr: $$[$0],
                  outputs: $$[$0 - 2]
                };
                break;
              case 26:
                this.$ = {
                  name: "OR_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 28:
                this.$ = {
                  name: "AND_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 30:
                this.$ = {
                  name: "EQUAL_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 31:
                this.$ = {
                  name: "NOTEQUAL_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 33:
                this.$ = {
                  name: "LESS_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 34:
                this.$ = {
                  name: "LESSEQUAL_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 35:
                this.$ = {
                  name: "GREATER_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 36:
                this.$ = {
                  name: "GREATEREQUAL_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 38:
                this.$ = {
                  name: "PLUS_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 39:
                this.$ = {
                  name: "MINUS_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 41:
                this.$ = {
                  name: "TIMES_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 42:
                this.$ = {
                  name: "DIV_EXPR",
                  args: [$$[$0 - 2], $$[$0]]
                };
                break;
              case 44:
                this.$ = {
                  name: "UMINUS_EXPR",
                  args: [$$[$0]]
                };
                break;
              case 46:
                this.$ = {
                  name: "NOT_EXPR",
                  args: [$$[$0]]
                };
                break;
              case 49:
                this.$ = {
                  name: "SAMPLERATE",
                  val: "fs"
                };
                break;
              case 50:
                this.$ = $$[$0 - 1];
                break;
              case 52:
                this.$ = { name: "ID", val: yytext };
                break;
              case 53:
                this.$ = { name: "NUMBER", val: parseFloat(yytext) };
                break;
              case 54:
                this.$ = {
                  name: "CALL_EXPR",
                  id: $$[$0 - 3],
                  args: $$[$0 - 1]
                };
                break;
              case 58:
                this.$ = [$$[$0 - 2]].concat($$[$0]);
                break;
            }
          },
          table: [o($V0, [2, 3], { 3: 1, 4: 2 }), { 1: [3] }, { 1: [2, 1], 5: 3, 6: 4, 7: 5, 8: [1, 6], 9: 7, 10: 8, 12: 9, 25: $V1, 52: $V2 }, o($V0, [2, 2]), o($V0, [2, 4]), o($V0, [2, 5]), o($V0, [2, 6]), o($V0, [2, 7]), { 11: [1, 12] }, { 11: [2, 13], 26: [1, 13] }, { 12: 14, 52: $V2 }, o([1, 8, 11, 13, 15, 25, 26, 30, 32, 34, 35, 37, 38, 39, 40, 42, 43, 45, 46, 52], [2, 52]), { 12: 15, 13: $V3, 22: 16, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 10: 33, 12: 9, 25: $V1, 52: $V2 }, { 11: [2, 14] }, o($V9, $Va, { 13: [1, 34] }), o($V0, [2, 23]), o([1, 8, 15, 25, 26, 52], [2, 24], { 30: [1, 35] }), o($Vb, [2, 25], { 32: $Vc }), o($Vd, [2, 27], { 34: $Ve, 35: $Vf }), o($Vg, [2, 29], { 37: $Vh, 38: $Vi, 39: $Vj, 40: $Vk }), o($Vl, [2, 32], { 42: $Vm, 43: $Vn }), o($Vo, [2, 37], { 45: $Vp, 46: $Vq }), o($Vr, [2, 40]), o($Vr, [2, 43]), { 12: 48, 13: $V3, 47: 47, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 47: 49, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 47: 50, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, o($Vr, [2, 47]), o($Vr, [2, 49]), { 12: 48, 13: $V3, 22: 51, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, o($Vr, [2, 51]), o($Vr, [2, 53]), { 11: [2, 15] }, { 12: 48, 13: $V3, 14: 52, 15: $Vs, 22: 54, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8, 54: 53 }, { 12: 48, 13: $V3, 29: 55, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 31: 56, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 33: 57, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 33: 58, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 36: 59, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 36: 60, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 36: 61, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 36: 62, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 41: 63, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 41: 64, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 42: $V4, 43: $V5, 44: 65, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 12: 48, 13: $V3, 42: $V4, 43: $V5, 44: 66, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, o($Vr, [2, 44]), o($Vr, $Va, { 13: [1, 67] }), o($Vr, [2, 45]), o($Vr, [2, 46]), { 15: [1, 68] }, { 15: [1, 69] }, { 15: [2, 56] }, { 15: [2, 57], 26: [1, 70] }, o($Vb, [2, 26], { 32: $Vc }), o($Vd, [2, 28], { 34: $Ve, 35: $Vf }), o($Vg, [2, 30], { 37: $Vh, 38: $Vi, 39: $Vj, 40: $Vk }), o($Vg, [2, 31], { 37: $Vh, 38: $Vi, 39: $Vj, 40: $Vk }), o($Vl, [2, 33], { 42: $Vm, 43: $Vn }), o($Vl, [2, 34], { 42: $Vm, 43: $Vn }), o($Vl, [2, 35], { 42: $Vm, 43: $Vn }), o($Vl, [2, 36], { 42: $Vm, 43: $Vn }), o($Vo, [2, 38], { 45: $Vp, 46: $Vq }), o($Vo, [2, 39], { 45: $Vp, 46: $Vq }), o($Vr, [2, 41]), o($Vr, [2, 42]), { 12: 48, 13: $V3, 14: 71, 15: $Vs, 22: 54, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8, 54: 53 }, o($Vr, [2, 50]), o($V9, $Vt, { 16: [1, 72] }), { 12: 48, 13: $V3, 22: 54, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8, 54: 73 }, { 15: [1, 74] }, { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 17: 75, 19: 79, 20: 80, 25: $V1, 27: 76, 52: $V2 }, { 15: [2, 58] }, o($Vr, $Vt), { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 18: [1, 83], 19: 79, 20: 80, 25: $V1, 27: 84, 52: $V2 }, o($Vv, [2, 17]), { 8: [1, 85] }, { 8: [1, 86] }, { 8: [1, 87] }, { 8: [1, 88] }, o($Vv, [2, 22]), { 11: [1, 89] }, o($V0, [2, 8]), o($Vv, [2, 16]), o($Vv, [2, 18]), o($Vv, [2, 19]), o($Vv, [2, 20]), o($Vv, [2, 21]), { 12: 15, 13: $V3, 16: [1, 90], 21: [1, 91], 22: 16, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 17: 92, 19: 79, 20: 80, 25: $V1, 27: 76, 52: $V2 }, { 13: [1, 93] }, { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 18: [1, 94], 19: 79, 20: 80, 25: $V1, 27: 84, 52: $V2 }, { 12: 48, 13: $V3, 22: 95, 28: 17, 29: 18, 31: 19, 33: 20, 36: 21, 41: 22, 42: $V4, 43: $V5, 44: 23, 47: 24, 48: $V6, 49: 28, 50: $V7, 51: 31, 52: $V2, 53: $V8 }, { 8: [2, 9] }, { 15: [1, 96] }, { 8: $Vw, 16: $Vx, 23: 97 }, { 16: [1, 99] }, o($Vy, $Vx, { 23: 100, 8: $Vw }), { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 17: 101, 19: 79, 20: 80, 25: $V1, 27: 76, 52: $V2 }, o($Vy, [2, 11]), { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 18: [1, 102], 19: 79, 20: 80, 25: $V1, 27: 84, 52: $V2 }, { 8: $Vw, 23: 103, 24: $Vx }, { 24: [1, 104] }, { 8: $Vw, 16: $Vx, 23: 105 }, { 16: [1, 106] }, { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 17: 107, 19: 79, 20: 80, 25: $V1, 27: 76, 52: $V2 }, { 7: 78, 8: $Vu, 9: 77, 10: 82, 12: 9, 18: [1, 108], 19: 79, 20: 80, 25: $V1, 27: 84, 52: $V2 }, { 8: [2, 10] }],
          defaultActions: { 14: [2, 14], 33: [2, 15], 53: [2, 56], 73: [2, 58], 94: [2, 9], 108: [2, 10] },
          parseError: function parseError(str, hash) {
            if (hash.recoverable) {
              this.trace(str);
            } else {
              var error = new Error(str);
              error.hash = hash;
              throw error;
            }
          },
          parse: function parse(input) {
            var self = this, stack = [0], tstack = [], vstack = [null], lstack = [], table = this.table, yytext = "", yylineno = 0, yyleng = 0, recovering = 0, TERROR = 2, EOF = 1;
            var args = lstack.slice.call(arguments, 1);
            var lexer2 = Object.create(this.lexer);
            var sharedState = { yy: {} };
            for (var k in this.yy) {
              if (Object.prototype.hasOwnProperty.call(this.yy, k)) {
                sharedState.yy[k] = this.yy[k];
              }
            }
            lexer2.setInput(input, sharedState.yy);
            sharedState.yy.lexer = lexer2;
            sharedState.yy.parser = this;
            if (typeof lexer2.yylloc == "undefined") {
              lexer2.yylloc = {};
            }
            var yyloc = lexer2.yylloc;
            lstack.push(yyloc);
            var ranges = lexer2.options && lexer2.options.ranges;
            if (typeof sharedState.yy.parseError === "function") {
              this.parseError = sharedState.yy.parseError;
            } else {
              this.parseError = Object.getPrototypeOf(this).parseError;
            }
            function popStack(n) {
              stack.length = stack.length - 2 * n;
              vstack.length = vstack.length - n;
              lstack.length = lstack.length - n;
            }
            _token_stack:
              var lex = function() {
                var token;
                token = lexer2.lex() || EOF;
                if (typeof token !== "number") {
                  token = self.symbols_[token] || token;
                }
                return token;
              };
            var symbol, preErrorSymbol, state, action, a, r, yyval = {}, p, len, newState, expected;
            while (true) {
              state = stack[stack.length - 1];
              if (this.defaultActions[state]) {
                action = this.defaultActions[state];
              } else {
                if (symbol === null || typeof symbol == "undefined") {
                  symbol = lex();
                }
                action = table[state] && table[state][symbol];
              }
              if (typeof action === "undefined" || !action.length || !action[0]) {
                var errStr = "";
                expected = [];
                for (p in table[state]) {
                  if (this.terminals_[p] && p > TERROR) {
                    expected.push("'" + this.terminals_[p] + "'");
                  }
                }
                if (lexer2.showPosition) {
                  errStr = "Parse error on line " + (yylineno + 1) + ":\n" + lexer2.showPosition() + "\nExpecting " + expected.join(", ") + ", got '" + (this.terminals_[symbol] || symbol) + "'";
                } else {
                  errStr = "Parse error on line " + (yylineno + 1) + ": Unexpected " + (symbol == EOF ? "end of input" : "'" + (this.terminals_[symbol] || symbol) + "'");
                }
                this.parseError(errStr, {
                  text: lexer2.match,
                  token: this.terminals_[symbol] || symbol,
                  line: lexer2.yylineno,
                  loc: yyloc,
                  expected
                });
              }
              if (action[0] instanceof Array && action.length > 1) {
                throw new Error("Parse Error: multiple actions possible at state: " + state + ", token: " + symbol);
              }
              switch (action[0]) {
                case 1:
                  stack.push(symbol);
                  vstack.push(lexer2.yytext);
                  lstack.push(lexer2.yylloc);
                  stack.push(action[1]);
                  symbol = null;
                  if (!preErrorSymbol) {
                    yyleng = lexer2.yyleng;
                    yytext = lexer2.yytext;
                    yylineno = lexer2.yylineno;
                    yyloc = lexer2.yylloc;
                    if (recovering > 0) {
                      recovering--;
                    }
                  } else {
                    symbol = preErrorSymbol;
                    preErrorSymbol = null;
                  }
                  break;
                case 2:
                  len = this.productions_[action[1]][1];
                  yyval.$ = vstack[vstack.length - len];
                  yyval._$ = {
                    first_line: lstack[lstack.length - (len || 1)].first_line,
                    last_line: lstack[lstack.length - 1].last_line,
                    first_column: lstack[lstack.length - (len || 1)].first_column,
                    last_column: lstack[lstack.length - 1].last_column
                  };
                  if (ranges) {
                    yyval._$.range = [
                      lstack[lstack.length - (len || 1)].range[0],
                      lstack[lstack.length - 1].range[1]
                    ];
                  }
                  r = this.performAction.apply(yyval, [
                    yytext,
                    yyleng,
                    yylineno,
                    sharedState.yy,
                    action[1],
                    vstack,
                    lstack
                  ].concat(args));
                  if (typeof r !== "undefined") {
                    return r;
                  }
                  if (len) {
                    stack = stack.slice(0, -1 * len * 2);
                    vstack = vstack.slice(0, -1 * len);
                    lstack = lstack.slice(0, -1 * len);
                  }
                  stack.push(this.productions_[action[1]][0]);
                  vstack.push(yyval.$);
                  lstack.push(yyval._$);
                  newState = table[stack[stack.length - 2]][stack[stack.length - 1]];
                  stack.push(newState);
                  break;
                case 3:
                  return true;
              }
            }
            return true;
          }
        };
        var lexer = /* @__PURE__ */ (function() {
          var lexer2 = {
            EOF: 1,
            parseError: function parseError(str, hash) {
              if (this.yy.parser) {
                this.yy.parser.parseError(str, hash);
              } else {
                throw new Error(str);
              }
            },
            // resets the lexer, sets new input
            setInput: function(input, yy) {
              this.yy = yy || this.yy || {};
              this._input = input;
              this._more = this._backtrack = this.done = false;
              this.yylineno = this.yyleng = 0;
              this.yytext = this.matched = this.match = "";
              this.conditionStack = ["INITIAL"];
              this.yylloc = {
                first_line: 1,
                first_column: 0,
                last_line: 1,
                last_column: 0
              };
              if (this.options.ranges) {
                this.yylloc.range = [0, 0];
              }
              this.offset = 0;
              return this;
            },
            // consumes and returns one char from the input
            input: function() {
              var ch = this._input[0];
              this.yytext += ch;
              this.yyleng++;
              this.offset++;
              this.match += ch;
              this.matched += ch;
              var lines = ch.match(/(?:\r\n?|\n).*/g);
              if (lines) {
                this.yylineno++;
                this.yylloc.last_line++;
              } else {
                this.yylloc.last_column++;
              }
              if (this.options.ranges) {
                this.yylloc.range[1]++;
              }
              this._input = this._input.slice(1);
              return ch;
            },
            // unshifts one char (or a string) into the input
            unput: function(ch) {
              var len = ch.length;
              var lines = ch.split(/(?:\r\n?|\n)/g);
              this._input = ch + this._input;
              this.yytext = this.yytext.substr(0, this.yytext.length - len);
              this.offset -= len;
              var oldLines = this.match.split(/(?:\r\n?|\n)/g);
              this.match = this.match.substr(0, this.match.length - 1);
              this.matched = this.matched.substr(0, this.matched.length - 1);
              if (lines.length - 1) {
                this.yylineno -= lines.length - 1;
              }
              var r = this.yylloc.range;
              this.yylloc = {
                first_line: this.yylloc.first_line,
                last_line: this.yylineno + 1,
                first_column: this.yylloc.first_column,
                last_column: lines ? (lines.length === oldLines.length ? this.yylloc.first_column : 0) + oldLines[oldLines.length - lines.length].length - lines[0].length : this.yylloc.first_column - len
              };
              if (this.options.ranges) {
                this.yylloc.range = [r[0], r[0] + this.yyleng - len];
              }
              this.yyleng = this.yytext.length;
              return this;
            },
            // When called from action, caches matched text and appends it on next action
            more: function() {
              this._more = true;
              return this;
            },
            // When called from action, signals the lexer that this rule fails to match the input, so the next matching rule (regex) should be tested instead.
            reject: function() {
              if (this.options.backtrack_lexer) {
                this._backtrack = true;
              } else {
                return this.parseError("Lexical error on line " + (this.yylineno + 1) + ". You can only invoke reject() in the lexer when the lexer is of the backtracking persuasion (options.backtrack_lexer = true).\n" + this.showPosition(), {
                  text: "",
                  token: null,
                  line: this.yylineno
                });
              }
              return this;
            },
            // retain first n characters of the match
            less: function(n) {
              this.unput(this.match.slice(n));
            },
            // displays already matched input, i.e. for error messages
            pastInput: function() {
              var past = this.matched.substr(0, this.matched.length - this.match.length);
              return (past.length > 20 ? "..." : "") + past.substr(-20).replace(/\n/g, "");
            },
            // displays upcoming input, i.e. for error messages
            upcomingInput: function() {
              var next = this.match;
              if (next.length < 20) {
                next += this._input.substr(0, 20 - next.length);
              }
              return (next.substr(0, 20) + (next.length > 20 ? "..." : "")).replace(/\n/g, "");
            },
            // displays the character position where the lexing error occurred, i.e. for error messages
            showPosition: function() {
              var pre = this.pastInput();
              var c = new Array(pre.length + 1).join("-");
              return pre + this.upcomingInput() + "\n" + c + "^";
            },
            // test the lexed token: return FALSE when not a match, otherwise return token
            test_match: function(match, indexed_rule) {
              var token, lines, backup;
              if (this.options.backtrack_lexer) {
                backup = {
                  yylineno: this.yylineno,
                  yylloc: {
                    first_line: this.yylloc.first_line,
                    last_line: this.last_line,
                    first_column: this.yylloc.first_column,
                    last_column: this.yylloc.last_column
                  },
                  yytext: this.yytext,
                  match: this.match,
                  matches: this.matches,
                  matched: this.matched,
                  yyleng: this.yyleng,
                  offset: this.offset,
                  _more: this._more,
                  _input: this._input,
                  yy: this.yy,
                  conditionStack: this.conditionStack.slice(0),
                  done: this.done
                };
                if (this.options.ranges) {
                  backup.yylloc.range = this.yylloc.range.slice(0);
                }
              }
              lines = match[0].match(/(?:\r\n?|\n).*/g);
              if (lines) {
                this.yylineno += lines.length;
              }
              this.yylloc = {
                first_line: this.yylloc.last_line,
                last_line: this.yylineno + 1,
                first_column: this.yylloc.last_column,
                last_column: lines ? lines[lines.length - 1].length - lines[lines.length - 1].match(/\r?\n?/)[0].length : this.yylloc.last_column + match[0].length
              };
              this.yytext += match[0];
              this.match += match[0];
              this.matches = match;
              this.yyleng = this.yytext.length;
              if (this.options.ranges) {
                this.yylloc.range = [this.offset, this.offset += this.yyleng];
              }
              this._more = false;
              this._backtrack = false;
              this._input = this._input.slice(match[0].length);
              this.matched += match[0];
              token = this.performAction.call(this, this.yy, this, indexed_rule, this.conditionStack[this.conditionStack.length - 1]);
              if (this.done && this._input) {
                this.done = false;
              }
              if (token) {
                return token;
              } else if (this._backtrack) {
                for (var k in backup) {
                  this[k] = backup[k];
                }
                return false;
              }
              return false;
            },
            // return next match in input
            next: function() {
              if (this.done) {
                return this.EOF;
              }
              if (!this._input) {
                this.done = true;
              }
              var token, match, tempMatch, index;
              if (!this._more) {
                this.yytext = "";
                this.match = "";
              }
              var rules = this._currentRules();
              for (var i = 0; i < rules.length; i++) {
                tempMatch = this._input.match(this.rules[rules[i]]);
                if (tempMatch && (!match || tempMatch[0].length > match[0].length)) {
                  match = tempMatch;
                  index = i;
                  if (this.options.backtrack_lexer) {
                    token = this.test_match(tempMatch, rules[i]);
                    if (token !== false) {
                      return token;
                    } else if (this._backtrack) {
                      match = false;
                      continue;
                    } else {
                      return false;
                    }
                  } else if (!this.options.flex) {
                    break;
                  }
                }
              }
              if (match) {
                token = this.test_match(match, rules[index]);
                if (token !== false) {
                  return token;
                }
                return false;
              }
              if (this._input === "") {
                return this.EOF;
              } else {
                return this.parseError("Lexical error on line " + (this.yylineno + 1) + ". Unrecognized text.\n" + this.showPosition(), {
                  text: "",
                  token: null,
                  line: this.yylineno
                });
              }
            },
            // return next match that has a token
            lex: function lex() {
              var r = this.next();
              if (r) {
                return r;
              } else {
                return this.lex();
              }
            },
            // activates a new lexer condition state (pushes the new lexer condition state onto the condition stack)
            begin: function begin(condition) {
              this.conditionStack.push(condition);
            },
            // pop the previously active lexer condition state off the condition stack
            popState: function popState() {
              var n = this.conditionStack.length - 1;
              if (n > 0) {
                return this.conditionStack.pop();
              } else {
                return this.conditionStack[0];
              }
            },
            // produce the lexer rule set which is active for the currently active lexer condition state
            _currentRules: function _currentRules() {
              if (this.conditionStack.length && this.conditionStack[this.conditionStack.length - 1]) {
                return this.conditions[this.conditionStack[this.conditionStack.length - 1]].rules;
              } else {
                return this.conditions["INITIAL"].rules;
              }
            },
            // return the currently active lexer condition state; when an index argument is provided it produces the N-th previous condition state, if available
            topState: function topState(n) {
              n = this.conditionStack.length - 1 - Math.abs(n || 0);
              if (n >= 0) {
                return this.conditionStack[n];
              } else {
                return "INITIAL";
              }
            },
            // alias for begin(condition)
            pushState: function pushState(condition) {
              this.begin(condition);
            },
            // return the number of states currently on the stack
            stateStackSize: function stateStackSize() {
              return this.conditionStack.length;
            },
            options: {},
            performAction: function anonymous(yy, yy_, $avoiding_name_collisions, YY_START) {
              var YYSTATE = YY_START;
              switch ($avoiding_name_collisions) {
                case 0:
                  break;
                case 1:
                  break;
                case 2:
                  return "GREATEREQUAL";
                  break;
                case 3:
                  return "LESSEQUAL";
                  break;
                case 4:
                  return "LESS";
                  break;
                case 5:
                  return "GREATER";
                  break;
                case 6:
                  return "EQUAL";
                  break;
                case 7:
                  return "NOTEQUAL";
                  break;
                case 8:
                  return "NOT";
                  break;
                case 9:
                  return "AND";
                  break;
                case 10:
                  return "OR";
                  break;
                case 11:
                  return 11;
                  break;
                case 12:
                  return 16;
                  break;
                case 13:
                  return 18;
                  break;
                case 14:
                  return 53;
                  break;
                case 15:
                  return 50;
                  break;
                case 16:
                  return 21;
                  break;
                case 17:
                  return "ELSE";
                  break;
                case 18:
                  return 52;
                  break;
                case 19:
                  return 42;
                  break;
                case 20:
                  return 43;
                  break;
                case 21:
                  return 45;
                  break;
                case 22:
                  return 46;
                  break;
                case 23:
                  return 13;
                  break;
                case 24:
                  return 15;
                  break;
                case 25:
                  return 26;
                  break;
                case 26:
                  return 25;
                  break;
                case 27:
                  return 8;
                  break;
                case 28:
                  return 8;
                  break;
                case 29:
                  break;
              }
            },
            rules: [/^(?:#[^\n\r]*)/, /^(?:\.\.\.[^\n^\n]*[\n\r]+)/, /^(?:>=)/, /^(?:<=)/, /^(?:<)/, /^(?:>)/, /^(?:==)/, /^(?:!=)/, /^(?:!)/, /^(?:&&)/, /^(?:\|\|)/, /^(?:=)/, /^(?:\{)/, /^(?:\})/, /^(?:((0|[1-9][0-9]*)(\.[0-9]+)?([eE](\+|-)?[0-9]+)?))/, /^(?:fs\b)/, /^(?:if\b)/, /^(?:else\b)/, /^(?:([_a-zA-Z][_a-zA-Z0-9]*))/, /^(?:\+)/, /^(?:-)/, /^(?:\*)/, /^(?:\/)/, /^(?:\()/, /^(?:\))/, /^(?:,)/, /^(?:@)/, /^(?:[\n\r]+)/, /^(?:[;]+)/, /^(?:[ \t]+)/],
            conditions: { "INITIAL": { "rules": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29], "inclusive": true } }
          };
          return lexer2;
        })();
        parser.lexer = lexer;
        function Parser() {
          this.yy = {};
        }
        Parser.prototype = parser;
        parser.Parser = Parser;
        return new Parser();
      })();
      if (typeof __require !== "undefined" && typeof exports !== "undefined") {
        exports.parser = grammar;
        exports.Parser = grammar.Parser;
        exports.parse = function() {
          return grammar.parse.apply(grammar, arguments);
        };
        exports.main = function commonjsMain(args) {
          if (!args[1]) {
            console.log("Usage: " + args[0] + " FILE");
            process.exit(1);
          }
          var source = __require("fs").readFileSync(__require("path").normalize(args[1]), "utf8");
          return exports.parser.parse(source);
        };
        if (typeof module !== "undefined" && __require.main === module) {
          exports.main(process.argv.slice(1));
        }
      }
    }
  });

  // src/extended_syntax.js
  var require_extended_syntax = __commonJS({
    "src/extended_syntax.js"(exports) {
      (function() {
        "use strict";
        const { arity } = require_functions();
        class Scope {
          constructor(id, parent) {
            this.id = id;
            this.elements = Object.create(parent?.elements || null);
          }
          local(id) {
            if (Object.hasOwn(this.elements, id))
              return this.elements[id];
          }
          add(id, item) {
            if (id === "_")
              return;
            if (this.local(id))
              err("ID assigned twice: " + id);
            this.elements[id] = item;
          }
          toString() {
            let text = this.id + ": [\n";
            for (const [id, item] of Object.entries(this.elements)) {
              text += "	" + id + ": [\n";
              for (const [key, value] of Object.entries(item))
                text += "		" + key + ":	" + value + "\n";
              text += "	]\n";
            }
            return text + "]\n";
          }
        }
        function validate(root, bindings = {}) {
          const reserved = new Scope("_reserved_");
          reserved.add("delay1", { kind: "builtin", inputsN: 1, outputsN: 1 });
          const program = new Scope("_program_", reserved);
          const scopes = [reserved, program];
          checkBody(program, root.stmts);
          return scopes;
          function checkBlock(parent, block) {
            const scope = new Scope(block.id.val, parent);
            scopes.push(scope);
            for (const input of block.inputs)
              scope.add(input.val, { kind: "port_in", used: false });
            for (const output of block.outputs)
              scope.add(output.val, { kind: "port_out", used: true });
            checkBody(scope, block.body);
          }
          function checkBody(scope, body) {
            for (const stmt of body)
              declare(scope, stmt);
            for (const stmt of body) {
              switch (stmt.name) {
                case "ASSIGNMENT":
                  for (const output of stmt.outputs)
                    if (output.init)
                      checkInitializer(scope, output.val);
                  checkExpression(scope, stmt.expr, bindings, stmt.outputs.length);
                  break;
                case "IF_THEN_ELSE":
                  checkExpression(scope, stmt.condition, bindings);
                  checkBlock(scope, stmt.if);
                  checkBlock(scope, stmt.else);
                  break;
                case "BLOCK_DEF":
                case "ANONYM_BLOCK_DEF":
                  checkBlock(scope, stmt);
                  break;
              }
            }
            for (const [id, item] of Object.entries(scope.elements)) {
              if (item.kind === "port_out" && !item.assigned)
                err("Output port not assigned: " + id);
              if (item.used === false)
                warn(item.kind + " " + id + " not used");
            }
          }
          function declare(scope, stmt) {
            const topLevel = scope === program;
            if (stmt.name !== "ASSIGNMENT") {
              if (stmt.outputs.some((o) => o.init))
                err("Cannot use '@' in block definitions");
              if (stmt.outputs.some((o) => o.val === "_"))
                err("Cannot use '_' in block definitions");
            }
            if (stmt.name === "BLOCK_DEF") {
              const id = stmt.id.val;
              if (reserved.local(id))
                err(id + " is a reserved keyword");
              if (stmt.inputs.some((o) => o.name !== "ID"))
                err("Invalid arguments in block definition. Use only IDs");
              scope.add(id, {
                kind: "block",
                inputsN: stmt.inputs.length,
                outputsN: stmt.outputs.length,
                used: topLevel
                // Any top-level block can be the entry point.
              });
              return;
            }
            for (const output of stmt.outputs) {
              if (output.init) {
                if (topLevel)
                  err("Cannot use '@' in constant definitions");
                continue;
              }
              const id = output.val;
              if (reserved.local(id))
                err(id + " is a reserved keyword");
              const item = scope.local(id);
              if (item?.kind === "port_in")
                err("Input ports cannot be assigned: " + id);
              if (item?.kind === "port_out") {
                if (item.assigned)
                  err("Output ports can be assigned only once: " + id);
                item.assigned = true;
              } else
                scope.add(id, { kind: topLevel ? "const" : "var", used: false });
            }
          }
        }
        function checkInitializer(scope, id) {
          const item = scope.local(id);
          if (!item)
            err("Cannot set initial value of undefined: " + id);
          if (item.kind === "block")
            err("Cannot set initial value of a block: " + id);
          if (item.kind === "port_in")
            err("Cannot set initial value of input ports: " + id);
          if (item.hasInit)
            err("Cannot set initial value of variables more than once: " + id);
          item.hasInit = true;
        }
        function checkExpression(scope, expr, bindings, outputs = 1) {
          if (expr.name === "CALL_EXPR")
            checkCall(scope, expr, bindings, outputs);
          else if (outputs !== 1)
            err("Expression has one output but assignment expects " + outputs);
          else if (expr.name === "ID") {
            const item = scope.elements[expr.val];
            if (!item)
              err("ID not found: " + expr.val + ". Scope: \n" + scope);
            if (item.kind === "block" || item.kind === "builtin")
              err("Unexpected identifier in expression: " + expr.val);
            item.used = true;
          }
          for (const arg of expr.args || [])
            checkExpression(scope, arg, bindings);
        }
        function checkCall(scope, expr, bindings, outputs) {
          const id = expr.id.val;
          const item = scope.elements[id];
          const inputs = item ? item.inputsN : arity.get(id);
          if (!item) {
            if (outputs !== 1)
              err("External function " + id + " has one output but assignment expects " + outputs);
            if (inputs === void 0 && !Object.hasOwn(bindings, id))
              warn("Using unknown external function " + id);
            expr.kind = "FUNC_CALL";
          } else {
            if (item.kind !== "block" && item.kind !== "builtin")
              err(id + " is not callable");
            if (item.outputsN !== outputs)
              err(id + " requires " + item.outputsN + " outputs while " + outputs + " were provided");
            item.used = true;
            expr.kind = item.kind === "builtin" ? "DELAY1_EXPR" : "BLOCK_CALL";
          }
          if (inputs !== void 0 && inputs !== expr.args.length)
            err(id + " requires " + inputs + (inputs === 1 ? " input" : " inputs") + ", got " + expr.args.length);
        }
        function warn(message) {
          console.warn("***Warning*** ", message);
        }
        function err(message) {
          throw new Error("***Error*** " + message);
        }
        exports.validate = validate;
      })();
    }
  });

  // src/graph.js
  var require_graph = __commonJS({
    "src/graph.js"(exports) {
      (function() {
        "use strict";
        const Rate = Object.freeze({ constant: 0, sampleRate: 1, control: 2, audio: 3 });
        class Graph {
          constructor(id) {
            this.id = id;
            this.blocks = [];
            this.input_ports = [];
            this.output_ports = [];
            this.sources = /* @__PURE__ */ new Map();
          }
          connect(source, dest) {
            if (!source || !dest)
              throw new Error("Missing port in connection: " + source + " -> " + dest);
            this.sources.set(dest, source);
          }
          // An initializer can change producer during normalization or CSE.
          remapOutputs(replace) {
            this.output_ports = this.output_ports.map(replace);
            this.statePorts?.forEach((p, i) => p.initial = this.output_ports[i]);
          }
          // Rebuild the reverse index after pruning or rewiring the graph.
          indexTargets() {
            this.targets = /* @__PURE__ */ new Map();
            for (const [dest, source] of this.sources) {
              if (!this.targets.has(source))
                this.targets.set(source, []);
              this.targets.get(source).push(dest);
            }
          }
          getInputSources(block) {
            return block.input_ports.map((p) => this.sources.get(p)).filter(Boolean);
          }
          getInputBlocks(block) {
            return this.getInputSources(block).map((p) => p.block);
          }
          getOutputBlocks(block) {
            const result = [];
            for (const port of block.output_ports)
              for (const dest of this.targets.get(port) || [])
                result.push(dest.block);
            return result;
          }
          ifVariable(port) {
            const targets = this.targets.get(port);
            if (targets?.length !== 1 || targets[0].block.operation !== "VAR")
              throw new Error("Expected one variable per if output");
            return targets[0].block;
          }
          toString() {
            const lines = [this.id, ...this.blocks];
            for (const [dest, source] of this.sources)
              lines.push(source + " -> " + dest);
            return lines.join("\n");
          }
        }
        class Block {
          constructor(nInputs, nOutputs, operation, id = "", postfix = "", val = NaN, if_owners = []) {
            this.input_ports = Array.from({ length: nInputs }, () => new Port(this));
            this.output_ports = Array.from({ length: nOutputs }, () => new Port(this));
            if (operation === "IF_THEN_ELSE")
              for (const [i, output] of this.output_ports.entries())
                output.setArms(this.input_ports[1 + i], this.input_ports[1 + nOutputs + i]);
            this.operation = operation;
            this.id = id;
            this.postfix = postfix;
            this.val = val;
            this.control_dependencies = /* @__PURE__ */ new Set();
            this.if_owners = if_owners;
          }
          label() {
            return this.id + this.postfix;
          }
          getUpdateRateMax() {
            let rate = -1;
            for (const input of this.input_ports)
              rate = Math.max(rate, input.update_rate);
            for (const output of this.output_ports)
              rate = Math.max(rate, output.update_rate);
            return rate;
          }
          toString() {
            return this.operation + " " + (this.operation === "NUMBER" ? this.val : this.label());
          }
        }
        class Port {
          constructor(block) {
            this.block = block;
            this.update_rate = -1;
          }
          // Keep the pairing when other outputs are added or pruned.
          setArms(left, right) {
            this.arms = [left, right];
            for (const [branch, input] of this.arms.entries()) {
              input.branch = branch;
              input.result = this;
            }
          }
          toString() {
            const { input_ports, output_ports } = this.block;
            const index = Math.max(input_ports.indexOf(this), output_ports.indexOf(this));
            return this.block + "[" + index + "]";
          }
        }
        function cloneBlocks(originals) {
          const blocks = /* @__PURE__ */ new Map();
          const ports = /* @__PURE__ */ new Map();
          for (const b of originals) {
            const copy = new Block(
              b.input_ports.length,
              b.output_ports.length,
              b.operation,
              b.id,
              b.postfix,
              b.val,
              b.if_owners
            );
            copy.resetCall = b.resetCall;
            blocks.set(b, copy);
            for (const [i, port] of b.input_ports.entries())
              ports.set(port, copy.input_ports[i]);
            for (const [i, port] of b.output_ports.entries()) {
              ports.set(port, copy.output_ports[i]);
              copy.output_ports[i].initial = port.initial;
            }
          }
          return { blocks, ports };
        }
        function ASTToGraph(root, initial_block, control_inputs, initial_values) {
          const graph = expand(root, initial_block);
          const inputs = new Set(graph.input_ports.map((p) => p.block.id));
          for (const name of control_inputs)
            if (!inputs.has(name))
              throw new Error("Unknown control input: " + name);
          for (const name of Object.keys(initial_values))
            if (!inputs.has(name))
              throw new Error("Unknown input for initial value: " + name);
          for (const port of graph.input_ports)
            port.update_rate = control_inputs.includes(port.block.id) ? Rate.control : Rate.audio;
          const init = initialGraph(graph, initial_values);
          routeDelayUpdates(graph);
          prepare(graph, false);
          init.statePorts = graph.blocks.flatMap((b) => b.output_ports).filter((p) => p.initial);
          init.output_ports = init.statePorts.map((p) => p.initial);
          prepare(init, true);
          return [graph, init];
        }
        function prepare(graph, init) {
          removeUnreachableNodes(graph);
          if (needsNormalization(graph)) {
            normalizeIfGraphs(graph);
            removeUnreachableNodes(graph);
          }
          if (init)
            liftInitializers(graph);
          propagateUpdateRates(graph, init);
        }
        function optimize(graph, order) {
          const replacements = commonExpressions(graph, order);
          if (replacements.size) {
            for (const [source, first] of replacements)
              for (const input of graph.targets.get(source) || [])
                graph.connect(first, input);
            graph.remapOutputs((p) => replacements.get(p) || p);
            const live = removeUnreachableNodes(graph);
            order = order.filter((b) => live.has(b));
          }
          markCachedOutputs(graph);
          propagateControlDependencies(graph);
          return order;
        }
        function expand(root, entry) {
          const graph = new Graph(entry);
          const stack = /* @__PURE__ */ new Set();
          let expansions = 1;
          function add(block) {
            graph.blocks.push(block);
            return block;
          }
          function scope(parent, body, args, suffix, owners) {
            const vars = Object.create(parent?.vars || null);
            const defs = Object.create(parent?.defs || null);
            const env = { vars, defs };
            if (!parent)
              vars.fs = add(new Block(0, 1, "SAMPLERATE", "fs", suffix));
            function variable(id) {
              vars[id] = add(new Block(1, 1, "VAR", id, suffix, NaN, owners));
            }
            for (const arg of args)
              variable(arg.val);
            for (const stmt of body) {
              if (stmt.name === "BLOCK_DEF")
                defs[stmt.id.val] = { block: stmt, env };
              else
                for (const output of stmt.outputs)
                  if (!output.init && output.val !== "_")
                    variable(output.val);
            }
            for (const stmt of body) {
              if (stmt.name === "BLOCK_DEF")
                continue;
              let outputs;
              if (stmt.name === "ASSIGNMENT")
                outputs = expression(stmt.expr, env, owners);
              else if (stmt.name === "IF_THEN_ELSE")
                outputs = conditional(stmt, env, owners);
              else
                outputs = instantiate(stmt, env, owners).outputs;
              for (const [i, output] of stmt.outputs.entries()) {
                if (output.val === "_")
                  continue;
                const v = vars[output.val];
                if (output.init)
                  v.initializer = outputs[i];
                else
                  graph.connect(outputs[i], v.input_ports[0]);
              }
            }
            return env;
          }
          function instantiate(block, parent, owners, suffix = "_" + ++expansions) {
            if (stack.has(block))
              throw new Error("Recursive block expansion: " + block.id.val);
            stack.add(block);
            const { vars } = scope(parent, block.body, block.inputs, suffix, owners);
            stack.delete(block);
            return {
              inputs: block.inputs.map((arg) => vars[arg.val].input_ports[0]),
              outputs: block.outputs.map((arg) => vars[arg.val].output_ports[0])
            };
          }
          function expression(expr, env, owners) {
            if (expr.name === "ID" || expr.name === "SAMPLERATE")
              return env.vars[expr.val].output_ports;
            if (expr.name === "NUMBER")
              return add(new Block(0, 1, "NUMBER", "", "", expr.val, owners)).output_ports;
            let inputs, outputs;
            if (expr.kind === "BLOCK_CALL") {
              const def2 = env.defs[expr.id.val];
              const instance = instantiate(def2.block, def2.env, owners);
              inputs = instance.inputs;
              outputs = instance.outputs;
            } else {
              const op = expr.kind === "FUNC_CALL" ? "EXTERNAL_FUNC_CALL" : expr.kind || expr.name;
              const id = op === "EXTERNAL_FUNC_CALL" ? expr.id.val : "";
              const block = add(new Block(expr.args.length, 1, op, id, "", NaN, owners));
              if (op === "EXTERNAL_FUNC_CALL" && !expr.args.length)
                block.resetCall = /* @__PURE__ */ Symbol();
              inputs = block.input_ports;
              outputs = block.output_ports;
            }
            for (const [i, input] of inputs.entries())
              graph.connect(expression(expr.args[i], env, owners)[0], input);
            return outputs;
          }
          function conditional(stmt, env, owners) {
            const n = stmt.outputs.length;
            const node = new Block(1 + 2 * n, n, "IF_THEN_ELSE", "", "", NaN, owners);
            const inputs = expression(stmt.condition, env, owners);
            const left = instantiate(stmt.if, env, [...owners, { ifblock: node, branch: 0 }]);
            const right = instantiate(stmt.else, env, [...owners, { ifblock: node, branch: 1 }]);
            const sources = inputs.concat(left.outputs, right.outputs);
            for (const [i, source] of sources.entries())
              graph.connect(source, node.input_ports[i]);
            return add(node).output_ports;
          }
          const globals = scope(null, root.stmts, [], "_0", []);
          const def = globals.defs[entry];
          if (!def)
            throw new Error("Undefined initial block: " + entry + ". Available blocks: " + Object.keys(globals.defs));
          const main = instantiate(def.block, def.env, [], "");
          graph.input_ports = main.inputs;
          graph.output_ports = main.outputs;
          return graph;
        }
        function initialGraph(graph, values) {
          const init = new Graph(graph.id);
          const { blocks, ports } = cloneBlocks(graph.blocks);
          for (const [block, copy] of blocks) {
            if (copy.operation === "VAR")
              copy.postfix += "_I";
            copy.if_owners = block.if_owners.map((o) => ({ ifblock: blocks.get(o.ifblock), branch: o.branch }));
            init.blocks.push(copy);
          }
          for (const [dest, source] of graph.sources) {
            const initial = ports.get(dest.block.initializer || source);
            init.connect(initial, ports.get(dest));
            if (dest.block.operation === "DELAY1_EXPR")
              dest.block.output_ports[0].initial = initial;
          }
          for (const port of graph.input_ports) {
            const input = blocks.get(port.block);
            input.input_ports = [];
            input.operation = "NUMBER";
            const value = Object.hasOwn(values, input.id) ? values[input.id] : 0;
            input.val = Number(value);
            if (!Number.isFinite(input.val) || String(value).trim() === "")
              throw new Error("Invalid initial value for " + input.id + ": " + value);
            if (port.update_rate === Rate.control)
              port.block.output_ports[0].initial = input.output_ports[0];
          }
          return init;
        }
        function liftInitializers(init) {
          for (const { block } of init.output_ports) {
            if (!block.if_owners.length)
              continue;
            const outer = new Set(block.if_owners.map((o) => o.ifblock));
            const pending = /* @__PURE__ */ new Set([block]);
            for (const b of pending) {
              const owners = b.if_owners.filter((o) => !outer.has(o.ifblock));
              if (owners.length === b.if_owners.length)
                continue;
              b.if_owners = owners;
              for (const input of init.getInputBlocks(b))
                pending.add(input);
            }
          }
        }
        function addIfOutput(graph, node, left, right, id = "", postfix = "") {
          const variable = new Block(1, 1, "VAR", id, postfix, NaN, node.if_owners);
          graph.blocks.push(variable);
          const a = new Port(node);
          const b = new Port(node);
          const output = new Port(node);
          output.setArms(a, b);
          node.input_ports.splice(1 + node.output_ports.length, 0, a);
          node.input_ports.push(b);
          node.output_ports.push(output);
          graph.connect(left, a);
          graph.connect(right, b);
          graph.connect(output, variable.input_ports[0]);
          return variable.output_ports[0];
        }
        function routeDelayUpdates(graph) {
          for (const [input, source] of graph.sources) {
            const delay = input.block;
            if (delay.operation !== "DELAY1_EXPR" || !delay.if_owners.length)
              continue;
            const state = delay.output_ports[0];
            let next = source;
            for (let i = delay.if_owners.length - 1; i >= 0; i--) {
              const { ifblock, branch } = delay.if_owners[i];
              next = addIfOutput(graph, ifblock, branch ? state : next, branch ? next : state);
            }
            delay.if_owners = [];
            graph.connect(next, input);
          }
        }
        function removeUnreachableNodes(graph) {
          const live = /* @__PURE__ */ new Set();
          const blocks = /* @__PURE__ */ new Set();
          const ordered = [];
          const pending = [...graph.output_ports].reverse();
          function follow(input) {
            live.add(input);
            if (graph.sources.has(input))
              pending.push(graph.sources.get(input));
          }
          while (pending.length) {
            const port = pending.pop();
            if (port instanceof Block) {
              ordered.push(port);
              continue;
            }
            if (live.has(port))
              continue;
            live.add(port);
            const block = port.block;
            const first = !blocks.has(block);
            if (first) {
              blocks.add(block);
              pending.push(block);
            }
            if (port.arms) {
              follow(port.arms[1]);
              follow(port.arms[0]);
              if (first)
                follow(block.input_ports[0]);
            } else if (first) {
              for (let i = block.input_ports.length - 1; i >= 0; i--)
                follow(block.input_ports[i]);
            }
          }
          for (const block of blocks) {
            if (block.operation === "IF_THEN_ELSE") {
              block.input_ports = block.input_ports.filter((p) => live.has(p));
              block.output_ports = block.output_ports.filter((p) => live.has(p));
            }
          }
          graph.blocks = ordered;
          graph.input_ports = graph.input_ports.filter((p) => blocks.has(p.block));
          for (const input of graph.sources.keys())
            if (!live.has(input))
              graph.sources.delete(input);
          graph.indexTargets();
          return blocks;
        }
        function outputRate(output, init) {
          const block = output.block;
          switch (block.operation) {
            case "NUMBER":
              return Rate.constant;
            case "SAMPLERATE":
              return Rate.sampleRate;
            case "EXTERNAL_FUNC_CALL":
              return block.resetCall ? Rate.control : Math.max(Rate.sampleRate, block.getUpdateRateMax());
            case "DELAY1_EXPR":
              return init ? block.getUpdateRateMax() : Rate.audio;
            case "IF_THEN_ELSE":
              const [left, right] = output.arms;
              return Math.max(Rate.sampleRate, block.input_ports[0].update_rate, left.update_rate, right.update_rate);
            default:
              return block.getUpdateRateMax();
          }
        }
        function propagateUpdateRates(graph, init) {
          const pending = new Set(graph.blocks);
          for (const block of pending) {
            pending.delete(block);
            for (const output of block.output_ports) {
              const rate = outputRate(output, init);
              if (rate <= output.update_rate)
                continue;
              output.update_rate = rate;
              for (const dest of graph.targets.get(output) || []) {
                dest.update_rate = rate;
                pending.add(dest.block);
              }
            }
          }
        }
        function needsNormalization(graph) {
          if (!graph.blocks.some((b) => b.operation === "IF_THEN_ELSE"))
            return false;
          const seen = /* @__PURE__ */ new Set();
          for (const b of graph.blocks) {
            if (b.operation !== "DELAY1_EXPR") {
              for (const input of graph.getInputBlocks(b))
                if (input.operation !== "DELAY1_EXPR" && !seen.has(input))
                  return true;
            }
            seen.add(b);
          }
          return false;
        }
        function normalizeIfGraphs(graph) {
          const seen = /* @__PURE__ */ new Set();
          const pending = graph.output_ports.map((p) => p.block).reverse();
          while (pending.length) {
            const block = pending.pop();
            if (seen.has(block))
              continue;
            seen.add(block);
            if (block.operation === "IF_THEN_ELSE")
              normalizeIf(graph, block);
            const inputs = graph.getInputBlocks(block);
            for (let i = inputs.length - 1; i >= 0; i--)
              pending.push(inputs[i]);
          }
        }
        function feedbackBlocks(graph, node, outputs) {
          const inputs = graph.getInputBlocks(node);
          const upstream = new Set(inputs.slice(1));
          for (const b of upstream) {
            if (b === node || b.operation === "DELAY1_EXPR")
              continue;
            for (const input of graph.getInputBlocks(b))
              upstream.add(input);
          }
          const moved = /* @__PURE__ */ new Set();
          if (!upstream.has(node))
            return moved;
          const paths = new Set(outputs.keys());
          for (const b of paths) {
            for (const dest of graph.getOutputBlocks(b))
              if (dest !== node && dest.operation !== "DELAY1_EXPR" && upstream.has(dest))
                paths.add(dest);
            if (outputs.has(b) || b.if_owners.some((o) => o.ifblock === node))
              continue;
            moved.add(b);
            if (b.operation === "IF_THEN_ELSE")
              for (const dest of graph.getOutputBlocks(b))
                moved.add(dest);
          }
          if (moved.size) {
            for (const b of graph.blocks)
              if (b.if_owners.some((o) => moved.has(o.ifblock)))
                moved.add(b);
          }
          return moved;
        }
        function normalizeIf(graph, node) {
          const outputs = new Map(node.output_ports.map((port) => [graph.ifVariable(port), port]));
          const moved = feedbackBlocks(graph, node, outputs);
          if (!moved.size)
            return;
          const { blocks, ports } = cloneBlocks(moved);
          const merged = /* @__PURE__ */ new Map();
          function merge(port) {
            if (!merged.has(port)) {
              const { id, postfix } = port.block;
              merged.set(port, addIfOutput(graph, node, port, ports.get(port), id, postfix));
            }
            return merged.get(port);
          }
          const sources = graph.sources;
          graph.sources = /* @__PURE__ */ new Map();
          for (const [dest, source] of sources) {
            if (ports.has(dest)) {
              const output = outputs.get(source.block);
              if (output) {
                const [left, right] = output.arms;
                graph.connect(sources.get(left), dest);
                graph.connect(sources.get(right), ports.get(dest));
              } else {
                graph.connect(source, dest);
                graph.connect(ports.get(source) || source, ports.get(dest));
              }
              continue;
            }
            if (!ports.has(source)) {
              graph.connect(source, dest);
              continue;
            }
            const to = dest.block;
            const branch = to === node ? dest.branch : to.if_owners.find((o) => o.ifblock === node)?.branch;
            if (branch === void 0)
              graph.connect(merge(source), dest);
            else
              graph.connect(branch ? ports.get(source) : source, dest);
          }
          graph.remapOutputs((p) => ports.has(p) ? merge(p) : p);
          graph.indexTargets();
          for (const [b, copy] of blocks) {
            const nested = b.if_owners.filter((o) => moved.has(o.ifblock));
            b.if_owners = [...node.if_owners, { ifblock: node, branch: 0 }, ...nested];
            copy.if_owners = [
              ...node.if_owners,
              { ifblock: node, branch: 1 },
              ...nested.map((o) => ({ ifblock: blocks.get(o.ifblock), branch: o.branch }))
            ];
            b.postfix += "_b0";
            copy.postfix += "_c__b1";
            graph.blocks.push(copy);
          }
        }
        function commonExpressions(graph, order) {
          const numbers = /* @__PURE__ */ new Map();
          const expressions = /* @__PURE__ */ new Map();
          const replacements = /* @__PURE__ */ new Map();
          const outputs = new Set(graph.output_ports);
          function number(item) {
            if (!numbers.has(item))
              numbers.set(item, numbers.size);
            return numbers.get(item);
          }
          for (const block of order) {
            const op = block.operation;
            if (op === "DELAY1_EXPR" || op === "IF_THEN_ELSE" || block.resetCall)
              continue;
            const output = block.output_ports[0];
            const args = graph.getInputSources(block).map(number);
            let value = "";
            if (op === "VAR") {
              if (!args.length)
                continue;
              numbers.set(output, args[0]);
              if (outputs.has(output))
                continue;
            } else if (op === "NUMBER")
              value = block.val;
            else if (op === "EXTERNAL_FUNC_CALL")
              value = block.id;
            const owner = block.if_owners.at(-1);
            const scope = owner ? number(owner.ifblock) + "." + owner.branch : "";
            const key = [scope, output.update_rate, op, value, ...args].join(":");
            const first = expressions.get(key);
            if (!first) {
              expressions.set(key, output);
              continue;
            }
            numbers.set(output, number(first));
            replacements.set(output, first);
          }
          return replacements;
        }
        function markCachedOutputs(graph) {
          for (const [input, source] of graph.sources) {
            const rate = input.result ? input.result.update_rate : input.block.getUpdateRateMax();
            if (source.update_rate < rate)
              source.toBeCached = true;
          }
        }
        function propagateControlDependencies(graph) {
          for (const port of graph.input_ports) {
            if (port.update_rate !== Rate.control)
              continue;
            const name = port.block.label();
            const reachable = /* @__PURE__ */ new Set([port.block]);
            for (const block of reachable) {
              block.control_dependencies.add(name);
              for (const dest of graph.getOutputBlocks(block))
                reachable.add(dest);
            }
          }
        }
        exports.Rate = Rate;
        exports.ASTToGraph = ASTToGraph;
        exports.optimize = optimize;
      })();
    }
  });

  // src/scheduler.js
  var require_scheduler = __commonJS({
    "src/scheduler.js"(exports) {
      (function() {
        "use strict";
        function order(graph, init) {
          const roots = graph.output_ports.map((p) => p.block);
          if (!init) {
            for (const block of graph.blocks)
              if (block.operation === "DELAY1_EXPR")
                roots.push(block);
          }
          const result = [];
          const done = /* @__PURE__ */ new Set();
          const active = /* @__PURE__ */ new Set();
          const stack = roots.reverse().map((block) => ({ block }));
          while (stack.length) {
            const { block, exit } = stack.pop();
            if (exit) {
              active.delete(block);
              done.add(block);
              result.push(block);
              continue;
            }
            if (done.has(block))
              continue;
            if (active.has(block)) {
              const phase = init ? "init scheduling" : "scheduling";
              throw new Error("Found loop in " + phase + " at block: " + block + ". Stack: \n" + [...active].join("\n"));
            }
            active.add(block);
            stack.push({ block, exit: true });
            const inputs = graph.getInputBlocks(block);
            for (let i = inputs.length - 1; i >= 0; i--)
              if (init || inputs[i].operation !== "DELAY1_EXPR")
                stack.push({ block: inputs[i] });
          }
          return result;
        }
        exports.schedule = (graph) => order(graph, false);
        exports.scheduleInit = (graph) => order(graph, true);
      })();
    }
  });

  // src/identifiers.js
  var require_identifiers = __commonJS({
    "src/identifiers.js"(exports) {
      "use strict";
      var cKeywords = `auto break case char const continue default do double else enum extern float
	for goto if inline int long register restrict return short signed sizeof static struct
	switch typedef union unsigned void volatile while _Bool _Complex _Imaginary`.split(/\s+/);
      var cppKeywords = `alignas alignof and and_eq asm bitand bitor bool catch char16_t char32_t
	class compl concept consteval constexpr constinit const_cast co_await co_return co_yield
	decltype delete dynamic_cast explicit export false friend mutable namespace new noexcept
	not not_eq nullptr operator or or_eq private protected public reinterpret_cast requires
	static_assert static_cast template this thread_local throw true try typeid typename using
	virtual wchar_t xor xor_eq`.split(/\s+/);
      var jsKeywords = `arguments await break case catch class const continue debugger default delete
	do else enum eval export extends false finally for function if implements import in
	instanceof interface let new null package private protected public return static super
	switch this throw true try typeof var void while with yield`.split(/\s+/);
      var dKeywords = `abstract alias align asm assert auto body bool break byte case cast catch
	cdouble cent cfloat char class const continue creal dchar debug default delegate delete
	deprecated do double else enum export extern false final finally float for foreach
	foreach_reverse function goto idouble if ifloat immutable import in inout int interface
	invariant ireal is lazy long macro mixin module new nothrow null out override package
	pragma private protected public pure real ref return scope shared short static struct
	super switch synchronized template this throw true try typeid typeof ubyte ucent uint
	ulong union unittest ushort version void wchar while with`.split(/\s+/);
      var matlabNames = `break case catch classdef continue else elseif end for function global
	if otherwise parfor persistent return spmd switch try while length zeros`.split(/\s+/);
      var methods = ["reset", "setSampleRate", "process"];
      var jsMembers = [...methods, "init", "__proto__"];
      var cNames = [...cKeywords, ...cppKeywords];
      var c = { reserved: cNames, fields: cNames };
      var cpp = { reserved: [...cNames, ...methods] };
      var targets = {
        C: c,
        yaaaeapa: c,
        cpp,
        VST2: cpp,
        d: { reserved: [...dKeywords, ...methods] },
        js: {
          reserved: [...jsKeywords, ...jsMembers, "Map", "Object", "Number", "Plugin", "PluginProcessor"],
          fields: jsMembers
        },
        MATLAB: { reserved: matlabNames }
      };
      function identifiers(target, entry, controls, symbols) {
        const { reserved, fields } = targets[target];
        const names = /* @__PURE__ */ new Set([entry, "fs", "instance", "sample_rate", "sampleRate", "value", ...reserved]);
        for (const name of symbols.values())
          names.add(name.split(/[.:]/, 1)[0]);
        function unique(name) {
          if (target === "MATLAB" && name.startsWith("_"))
            name = "z" + name;
          while (names.has(name))
            name += "_";
          names.add(name);
          return name;
        }
        const control = /* @__PURE__ */ Object.create(null);
        for (const c2 of controls) {
          if (fields && !fields.includes(c2)) {
            control[c2] = c2;
            names.add(c2);
          }
        }
        for (const c2 of controls)
          control[c2] ??= unique(c2);
        return { unique, control };
      }
      exports.identifiers = identifiers;
    }
  });

  // src/output_generation.js
  var require_output_generation = __commonJS({
    "src/output_generation.js"(exports) {
      (function() {
        "use strict";
        const { Rate } = require_graph();
        const functions = require_functions();
        const { identifiers } = require_identifiers();
        function getNumber(target, n) {
          if (!Number.isFinite(n))
            throw new Error("Invalid number: " + n);
          const value = String(n);
          if (target === "MATLAB" || target === "js")
            return value;
          return value + (/[.e]/.test(value) ? "f" : ".0f");
        }
        const binaryOperators = {
          PLUS_EXPR: "+",
          MINUS_EXPR: "-",
          TIMES_EXPR: "*",
          DIV_EXPR: "/",
          OR_EXPR: "||",
          AND_EXPR: "&&",
          EQUAL_EXPR: "==",
          NOTEQUAL_EXPR: "!=",
          LESS_EXPR: "<",
          LESSEQUAL_EXPR: "<=",
          GREATER_EXPR: ">",
          GREATEREQUAL_EXPR: ">="
        };
        const maxInlineDepth = 64;
        function convert(doT, templates, target, graph, initGraph, schedule, initSchedule, options) {
          const matlab = target === "MATLAB";
          const js = target === "js";
          const constType = matlab ? "" : js ? "const " : "const float ";
          const mutable = matlab ? "" : js ? "let " : "float ";
          const indent = matlab ? "  " : target === "d" ? "    " : "	";
          const prefix = js ? "this." : ["C", "yaaaeapa"].includes(target) ? "instance->" : "";
          const code = /* @__PURE__ */ new Map();
          const inlineDepth = /* @__PURE__ */ new Map();
          const readsDelay = /* @__PURE__ */ new Set();
          const branches = /* @__PURE__ */ new Map();
          const outputs = new Set(graph.output_ports);
          const initUses = /* @__PURE__ */ new Map();
          for (const port of initGraph.output_ports)
            initUses.set(port, (initUses.get(port) || 0) + 1);
          const controls = graph.input_ports.filter((p) => p.update_rate === Rate.control).map((p) => p.block.label());
          const blocks = schedule.concat(initSchedule);
          const { symbols, headers, math } = functions.resolve(target, blocks, options);
          const { unique, control } = identifiers(target, graph.id, controls, symbols);
          const audio = /* @__PURE__ */ new Map();
          for (const port of graph.input_ports)
            if (port.update_rate === Rate.audio)
              audio.set(port.block, unique(port.block.label()));
          const program = {
            statement,
            control,
            defaults: /* @__PURE__ */ Object.create(null),
            headers,
            math,
            index: unique("i"),
            nSamples: unique("nSamples"),
            firstRun: unique("firstRun"),
            params: unique("params"),
            previous: Object.fromEntries(controls.map((c) => [c, unique(c + "_z1")])),
            changed: Object.fromEntries(controls.map((c) => [c, unique(c + "_CHANGED")])),
            class_name: graph.id,
            control_inputs: controls,
            audio_inputs: [...audio.values()],
            outputs: graph.output_ports.map((p) => unique(p.block.label() + "_out_")),
            state: [],
            init: [],
            reset: [],
            constant_rate: [],
            sampling_rate: [],
            controls_rate: [],
            audio_rate: [],
            delay_updates: [],
            output_updates: []
          };
          const index = matlab ? "(" + program.index + ")" : "[" + program.index + "]";
          let serial = 0;
          const resetCalls = /* @__PURE__ */ new Map();
          for (const block of blocks) {
            if (block.operation === "DELAY1_EXPR")
              readsDelay.add(block.output_ports[0]);
            if (block.resetCall) {
              if (!resetCalls.has(block.resetCall))
                resetCalls.set(block.resetCall, []);
              resetCalls.get(block.resetCall).push(block);
            }
            if (block.operation === "IF_THEN_ELSE") {
              const levels = /* @__PURE__ */ new Map();
              for (const port of block.output_ports) {
                const rate = port.update_rate;
                if (!levels.has(rate))
                  levels.set(rate, { arms: [[], []], outputs: [] });
                levels.get(rate).outputs.push(port);
              }
              branches.set(block, levels);
            }
          }
          for (const port of graph.input_ports) {
            const block = port.block;
            const input = port.update_rate === Rate.audio ? audio.get(block) + index : prefix + control[block.label()];
            code.set(block.output_ports[0], input);
          }
          for (const calls of resetCalls.values())
            if (calls.length > 1 || controlDependencies(calls[0]).size)
              emitResetCall(calls);
          const writers = [];
          const delays = [];
          for (const block of schedule)
            planBlock(graph, block);
          for (const block of initSchedule)
            planBlock(initGraph, block);
          for (const write of writers)
            write();
          for (const output of delays)
            program.reset.push(expressionFor(output) + " = " + expressionFor(output.initial));
          for (const [i, port] of graph.output_ports.entries())
            program.output_updates.push(program.outputs[i] + index + " = " + expressionFor(port));
          for (const input of graph.input_ports) {
            if (input.update_rate !== Rate.control)
              continue;
            const output = input.block.output_ports[0];
            const value = expressionFor(output.initial);
            program.defaults[input.block.label()] = value;
            program.init.push(expressionFor(output) + " = " + value);
          }
          program.controls_rate.sort((a, b) => a.set.size - b.set.size);
          return render(doT, templates, target, program);
          function expressionFor(port) {
            if (!code.has(port))
              throw new Error("Missing expression for " + port);
            return code.get(port);
          }
          function declare(name) {
            program.state.push(name);
            program.init.push(prefix + name + " = " + getNumber(target, 0));
            return prefix + name;
          }
          function branchBody(block, level) {
            for (let i = block.if_owners.length - 1; i >= 0; i--) {
              const { ifblock, branch } = block.if_owners[i];
              const group = branches.get(ifblock)?.get(level);
              if (group)
                return group.arms[branch];
            }
          }
          function emit(block, level, stmt) {
            const body = branchBody(block, level);
            if (body)
              body.push(stmt);
            else if (level === Rate.constant)
              program.constant_rate.push(stmt);
            else if (level === Rate.sampleRate)
              program.sampling_rate.push(stmt);
            else if (level === Rate.control)
              emitControl(block.control_dependencies, stmt);
            else
              program.audio_rate.push(stmt);
          }
          function emitControl(set, stmt) {
            let group = program.controls_rate.find((g) => sameSet(g.set, set));
            if (!group) {
              const flags = Array.from(set, (name) => prefix + program.changed[name]);
              const condition = flags.join(" || ") || prefix + program.firstRun;
              group = { set, condition, stmts: [] };
              program.controls_rate.push(group);
            }
            group.stmts.push(stmt);
          }
          function emitResetCall(calls) {
            const id = unique(graph.id + "_extra_" + serial++);
            const value = declare(id);
            const sites = /* @__PURE__ */ new Set();
            for (const block of calls) {
              code.set(block.output_ports[0], value);
              sites.add(branchBody(block, Rate.control));
            }
            const assign = value + " = " + formatExpression(calls[0], []);
            if (sites.has(void 0)) {
              emitControl(/* @__PURE__ */ new Set(), assign);
              return;
            }
            const flag = declare(unique(id + "_ready"));
            emitControl(/* @__PURE__ */ new Set(), flag + " = 0");
            for (const body of sites)
              body.push({ condition: flag + " == 0", arms: [[assign, flag + " = 1"]] });
          }
          function planDelay(output, input) {
            const id = unique("_delayed_" + serial++);
            const state = declare(id);
            code.set(output, state);
            delays.push(output);
            const next = readsDelay.has(input) ? unique(id + "_next") : null;
            writers.push(() => {
              const value = expressionFor(input);
              if (next)
                program.audio_rate.push(constType + next + " = " + value);
              program.delay_updates.push(state + " = " + (next || value));
            });
          }
          function controlDependencies(block) {
            for (const { ifblock } of block.if_owners)
              if (branches.get(ifblock)?.has(Rate.control))
                return ifblock.control_dependencies;
            return block.control_dependencies;
          }
          function isLocal(g, output, consumers) {
            const { block, update_rate } = output;
            if (g === initGraph || update_rate < Rate.sampleRate || output.toBeCached)
              return false;
            if (outputs.has(output) && update_rate !== Rate.audio)
              return false;
            if (update_rate === Rate.control) {
              const deps = controlDependencies(block);
              return consumers.every((b) => sameSet(controlDependencies(b), deps));
            }
            return true;
          }
          function planIf(g, block) {
            const condition = g.sources.get(block.input_ports[0]);
            for (const [level, group] of branches.get(block)) {
              const { arms } = group;
              for (const port of group.outputs) {
                const variable = g.ifVariable(port);
                const output = variable.output_ports[0];
                const local = isLocal(g, output, g.getOutputBlocks(variable));
                const name = unique(variable.id ? variable.label() : "_next_" + serial++);
                const dest = local ? name : declare(name);
                code.set(output, dest);
                writers.push(() => {
                  if (local && mutable)
                    emit(block, level, mutable + name);
                  for (const input of port.arms)
                    arms[input.branch].push(dest + " = " + expressionFor(g.sources.get(input)));
                });
              }
              writers.push(() => emit(block, level, { condition: expressionFor(condition), arms }));
            }
          }
          function statement(stmt, depth) {
            if (!stmt.arms)
              return stmt + ";";
            const pad = indent.repeat(depth);
            const test = stmt.condition;
            let text = "if " + (test.startsWith("(") ? test : "(" + test + ")");
            if (!matlab)
              text += " {";
            for (const [i, arm] of stmt.arms.entries()) {
              if (i === 1)
                text += "\n" + pad + (matlab ? "else" : "} else {");
              for (const child of arm)
                text += "\n" + pad + indent + statement(child, depth + 1);
            }
            return text + "\n" + pad + (matlab ? "end" : "}");
          }
          function planBlock(g, block) {
            if (block.operation === "IF_THEN_ELSE")
              return planIf(g, block);
            const output = block.output_ports[0];
            if (code.has(output))
              return;
            const inputs = g.getInputSources(block);
            const init = g === initGraph;
            switch (block.operation) {
              case "NUMBER":
                code.set(output, getNumber(target, block.val));
                return;
              case "SAMPLERATE":
                code.set(output, prefix + "fs");
                return;
              case "DELAY1_EXPR":
                if (init)
                  writers.push(() => code.set(output, expressionFor(inputs[0])));
                else
                  planDelay(output, inputs[0]);
                return;
              case "VAR": {
                const input = inputs[0];
                if (input.toBeCached || input.block.operation === "NUMBER") {
                  writers.push(() => code.set(output, expressionFor(input)));
                  return;
                }
                break;
              }
            }
            const level = output.update_rate;
            const named = block.operation === "VAR";
            const consumers = g.getOutputBlocks(block);
            const local = isLocal(g, output, consumers);
            const cache = output.toBeCached || level === Rate.control && !local;
            const shared = consumers.length + (initUses.get(output) || 0) > 1;
            const depth = 1 + inputs.reduce((n, p) => Math.max(n, inlineDepth.get(p) || 0), 0);
            if (!outputs.has(output) && !cache && !shared && depth < maxInlineDepth) {
              inlineDepth.set(output, depth);
              if (inputs.some((p) => readsDelay.has(p)))
                readsDelay.add(output);
              writers.push(() => code.set(output, formatExpression(block, inputs)));
              return;
            }
            const id = unique(named ? block.label() : graph.id + (init ? "_extraI_" : "_extra_") + serial++);
            const dest = local || level === Rate.constant ? id : declare(id);
            code.set(output, dest);
            const left = (local ? constType : "") + dest;
            writers.push(() => emit(block, level, left + " = " + formatExpression(block, inputs)));
          }
          function formatExpression(block, inputs) {
            const args = inputs.map(expressionFor);
            switch (block.operation) {
              case "VAR":
                return args[0];
              case "UMINUS_EXPR":
                return "-(" + args[0] + ")";
              case "NOT_EXPR":
                return (matlab ? "~(" : "!(") + args[0] + ")";
              case "EXTERNAL_FUNC_CALL":
                return symbols.get(block.id) + "(" + args.join(", ") + ")";
            }
            const op = matlab && block.operation === "NOTEQUAL_EXPR" ? "~=" : binaryOperators[block.operation];
            if (!op)
              throw new Error("Unexpected block operation: " + block.operation);
            const expr = "(" + args[0] + " " + op + " " + args[1] + ")";
            if (js && (op === "&&" || op === "||"))
              return "(" + expr + " ? 1 : 0)";
            return expr;
          }
        }
        function render(doT, templates, target, program) {
          const settings = { ...doT.templateSettings, strip: false };
          const files = [];
          function file(name2, template) {
            const text = doT.template(templates[template], settings)(program);
            files.push({ name: name2, str: text.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim() + "\n" });
          }
          const name = program.class_name;
          switch (target) {
            case "C":
            case "yaaaeapa":
              file(name + ".h", "C_h");
              file(name + ".c", "C_c");
              if (target === "yaaaeapa")
                file(name + "_yaaaeapa_wrapper.c", "yaaaeapa_wrapper_c");
              break;
            case "cpp":
            case "VST2":
              file(name + ".h", "cpp_h");
              file(name + ".cpp", "cpp_cpp");
              if (target === "VST2") {
                file(name + "_vst2_wrapper.h", "vst2_wrapper_h");
                file(name + "_vst2_wrapper.cpp", "vst2_wrapper_cpp");
              }
              break;
            case "MATLAB":
              file(name + ".m", "matlab");
              break;
            case "js":
              file("main.html", "js_html");
              file("processor.js", "js_processor");
              break;
            case "d":
              file("d_processor.d", "d_processor");
              break;
            default:
              throw new Error("Unsupported target: " + target);
          }
          return files;
        }
        function sameSet(a, b) {
          if (a.size !== b.size)
            return false;
          for (const value of a)
            if (!b.has(value))
              return false;
          return true;
        }
        exports.convert = convert;
      })();
    }
  });

  // node_modules/dot/doT.js
  var require_doT = __commonJS({
    "node_modules/dot/doT.js"(exports, module) {
      (function() {
        "use strict";
        var doT = {
          name: "doT",
          version: "1.1.1",
          templateSettings: {
            evaluate: /\{\{([\s\S]+?(\}?)+)\}\}/g,
            interpolate: /\{\{=([\s\S]+?)\}\}/g,
            encode: /\{\{!([\s\S]+?)\}\}/g,
            use: /\{\{#([\s\S]+?)\}\}/g,
            useParams: /(^|[^\w$])def(?:\.|\[[\'\"])([\w$\.]+)(?:[\'\"]\])?\s*\:\s*([\w$\.]+|\"[^\"]+\"|\'[^\']+\'|\{[^\}]+\})/g,
            define: /\{\{##\s*([\w\.$]+)\s*(\:|=)([\s\S]+?)#\}\}/g,
            defineParams: /^\s*([\w$]+):([\s\S]+)/,
            conditional: /\{\{\?(\?)?\s*([\s\S]*?)\s*\}\}/g,
            iterate: /\{\{~\s*(?:\}\}|([\s\S]+?)\s*\:\s*([\w$]+)\s*(?:\:\s*([\w$]+))?\s*\}\})/g,
            varname: "it",
            strip: true,
            append: true,
            selfcontained: false,
            doNotSkipEncoded: false
          },
          template: void 0,
          //fn, compile template
          compile: void 0,
          //fn, for express
          log: true
        }, _globals;
        doT.encodeHTMLSource = function(doNotSkipEncoded) {
          var encodeHTMLRules = { "&": "&#38;", "<": "&#60;", ">": "&#62;", '"': "&#34;", "'": "&#39;", "/": "&#47;" }, matchHTML = doNotSkipEncoded ? /[&<>"'\/]/g : /&(?!#?\w+;)|<|>|"|'|\//g;
          return function(code) {
            return code ? code.toString().replace(matchHTML, function(m) {
              return encodeHTMLRules[m] || m;
            }) : "";
          };
        };
        _globals = (function() {
          return this || (0, eval)("this");
        })();
        if (typeof module !== "undefined" && module.exports) {
          module.exports = doT;
        } else if (typeof define === "function" && define.amd) {
          define(function() {
            return doT;
          });
        } else {
          _globals.doT = doT;
        }
        var startend = {
          append: { start: "'+(", end: ")+'", startencode: "'+encodeHTML(" },
          split: { start: "';out+=(", end: ");out+='", startencode: "';out+=encodeHTML(" }
        }, skip = /$^/;
        function resolveDefs(c, block, def) {
          return (typeof block === "string" ? block : block.toString()).replace(c.define || skip, function(m, code, assign, value) {
            if (code.indexOf("def.") === 0) {
              code = code.substring(4);
            }
            if (!(code in def)) {
              if (assign === ":") {
                if (c.defineParams) value.replace(c.defineParams, function(m2, param, v) {
                  def[code] = { arg: param, text: v };
                });
                if (!(code in def)) def[code] = value;
              } else {
                new Function("def", "def['" + code + "']=" + value)(def);
              }
            }
            return "";
          }).replace(c.use || skip, function(m, code) {
            if (c.useParams) code = code.replace(c.useParams, function(m2, s, d, param) {
              if (def[d] && def[d].arg && param) {
                var rw = (d + ":" + param).replace(/'|\\/g, "_");
                def.__exp = def.__exp || {};
                def.__exp[rw] = def[d].text.replace(new RegExp("(^|[^\\w$])" + def[d].arg + "([^\\w$])", "g"), "$1" + param + "$2");
                return s + "def.__exp['" + rw + "']";
              }
            });
            var v = new Function("def", "return " + code)(def);
            return v ? resolveDefs(c, v, def) : v;
          });
        }
        function unescape(code) {
          return code.replace(/\\('|\\)/g, "$1").replace(/[\r\t\n]/g, " ");
        }
        doT.template = function(tmpl, c, def) {
          c = c || doT.templateSettings;
          var cse = c.append ? startend.append : startend.split, needhtmlencode, sid = 0, indv, str = c.use || c.define ? resolveDefs(c, tmpl, def || {}) : tmpl;
          str = ("var out='" + (c.strip ? str.replace(/(^|\r|\n)\t* +| +\t*(\r|\n|$)/g, " ").replace(/\r|\n|\t|\/\*[\s\S]*?\*\//g, "") : str).replace(/'|\\/g, "\\$&").replace(c.interpolate || skip, function(m, code) {
            return cse.start + unescape(code) + cse.end;
          }).replace(c.encode || skip, function(m, code) {
            needhtmlencode = true;
            return cse.startencode + unescape(code) + cse.end;
          }).replace(c.conditional || skip, function(m, elsecase, code) {
            return elsecase ? code ? "';}else if(" + unescape(code) + "){out+='" : "';}else{out+='" : code ? "';if(" + unescape(code) + "){out+='" : "';}out+='";
          }).replace(c.iterate || skip, function(m, iterate, vname, iname) {
            if (!iterate) return "';} } out+='";
            sid += 1;
            indv = iname || "i" + sid;
            iterate = unescape(iterate);
            return "';var arr" + sid + "=" + iterate + ";if(arr" + sid + "){var " + vname + "," + indv + "=-1,l" + sid + "=arr" + sid + ".length-1;while(" + indv + "<l" + sid + "){" + vname + "=arr" + sid + "[" + indv + "+=1];out+='";
          }).replace(c.evaluate || skip, function(m, code) {
            return "';" + unescape(code) + "out+='";
          }) + "';return out;").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r").replace(/(\s|;|\}|^|\{)out\+='';/g, "$1").replace(/\+''/g, "");
          if (needhtmlencode) {
            if (!c.selfcontained && _globals && !_globals._encodeHTML) _globals._encodeHTML = doT.encodeHTMLSource(c.doNotSkipEncoded);
            str = "var encodeHTML = typeof _encodeHTML !== 'undefined' ? _encodeHTML : (" + doT.encodeHTMLSource.toString() + "(" + (c.doNotSkipEncoded || "") + "));" + str;
          }
          try {
            return new Function(c.varname, str);
          } catch (e) {
            if (typeof console !== "undefined") console.log("Could not create a template function: " + str);
            throw e;
          }
        };
        doT.compile = function(tmpl, def) {
          return doT.template(tmpl, null, def);
        };
      })();
    }
  });

  // src/templates/matlab_template.js
  var require_matlab_template = __commonJS({
    "src/templates/matlab_template.js"(exports, module) {
      module.exports = `function [{{=it.outputs.join(', ')}}] = {{=it.class_name}}({{=it.audio_inputs.join(', ')}}{{?it.audio_inputs.length > 0}},{{??}}{{=it.nSamples}},{{?}} fs{{~it.control_inputs:c}}, {{=it.control[c]}}{{~}})

  {{?it.audio_inputs.length}}{{=it.nSamples}} = length({{=it.audio_inputs[0]}});
  {{?}}{{~it.outputs:y}}{{=y}} = zeros(1, {{=it.nSamples}});
  {{~}}

  {{~it.constant_rate:c}}{{=c}};
  {{~}}{{~it.state:d}}{{=d}} = 0;
  {{~}}{{~it.sampling_rate:s}}{{=it.statement(s, 1)}}
  {{~}}{{~it.controls_rate:c}}{{~c.stmts:s}}{{=it.statement(s, 1)}}
  {{~}}{{~}}{{~it.reset:r}}{{=r}};
  {{~}}

  for {{=it.index}} = 1:{{=it.nSamples}}
    {{~it.audio_rate:a}}{{=it.statement(a, 2)}}
    {{~}}{{~it.delay_updates:u}}{{=u}};
    {{~}}{{~it.output_updates:u}}{{=u}};
    {{~}}
  end
end
`;
    }
  });

  // src/templates/C_h_template.js
  var require_C_h_template = __commonJS({
    "src/templates/C_h_template.js"(exports, module) {
      module.exports = `#ifndef _{{=it.class_name.toUpperCase()}}_H
#define _{{=it.class_name.toUpperCase()}}_H

{{?it.control_inputs.length > 0}}
enum {
	{{~it.control_inputs:c}}
	p_{{=c}},{{~}}
};
{{?}}

struct _{{=it.class_name}} {{{~it.state.concat(Object.values(it.control)):name}}
	float {{=name}};{{~}}
	{{~it.control_inputs:c}}
	float {{=it.previous[c]}};
	char {{=it.changed[c]}};
	{{~}}

	float fs;
	char {{=it.firstRun}};
};
typedef struct _{{=it.class_name}} {{=it.class_name}};


#ifdef __cplusplus
extern "C" {
#endif

void {{=it.class_name}}_init({{=it.class_name}} *instance);
void {{=it.class_name}}_set_sample_rate({{=it.class_name}} *instance, float sample_rate);
void {{=it.class_name}}_reset({{=it.class_name}} *instance);
void {{=it.class_name}}_process({{=it.class_name}} *instance, {{~it.audio_inputs:x}}const float *{{=x}}, {{~}}{{~it.outputs:y}}float *{{=y}}, {{~}}int {{=it.nSamples}});
float {{=it.class_name}}_get_parameter({{=it.class_name}} *instance, int index);
void {{=it.class_name}}_set_parameter({{=it.class_name}} *instance, int index, float value);

#ifdef __cplusplus
}
#endif

#endif
`;
    }
  });

  // src/templates/C_c_template.js
  var require_C_c_template = __commonJS({
    "src/templates/C_c_template.js"(exports, module) {
      module.exports = `#include "{{=it.class_name}}.h"
{{~it.headers:h}}#include <{{=h}}>
{{~}}

{{~it.constant_rate:c}}static const float {{=c}};
{{~}}

void {{=it.class_name}}_init({{=it.class_name}} *instance) {
	instance->fs = 0.0f;
	instance->{{=it.firstRun}} = 1;{{~it.init:d}}
	{{=d}};{{~}}
}

void {{=it.class_name}}_reset({{=it.class_name}} *instance) {
	instance->{{=it.firstRun}} = 1;
}

void {{=it.class_name}}_set_sample_rate({{=it.class_name}} *instance, float sample_rate) {
	{{?it.control_inputs.length}}if (instance->fs != sample_rate) {{{~it.control_inputs:c}}
		instance->{{=it.changed[c]}} = 1;{{~}}
	}
	{{?}}instance->fs = sample_rate;{{~it.sampling_rate:s}}
	{{=it.statement(s, 1)}}{{~}}
}

void {{=it.class_name}}_process({{=it.class_name}} *instance, {{~it.audio_inputs:x}}const float *{{=x}}, {{~}}{{~it.outputs:y}}float *{{=y}}, {{~}}int {{=it.nSamples}}) {{{~it.control_inputs:c}}
	if (instance->{{=it.firstRun}} || instance->{{=it.control[c]}} != instance->{{=it.previous[c]}})
		instance->{{=it.changed[c]}} = 1;{{~}}{{~it.controls_rate:c}}
	if ({{=c.condition}}) {{{~c.stmts: s}}
		{{=it.statement(s, 2)}}{{~}}
	}{{~}}{{~it.control_inputs:c}}
	instance->{{=it.changed[c]}} = 0;{{~}}{{?it.reset.length}}
	if (instance->{{=it.firstRun}}) {{{~it.reset:r}}
		{{=r}};{{~}}
	}{{?}}
	for (int {{=it.index}} = 0; {{=it.index}} < {{=it.nSamples}}; {{=it.index}}++) {{{~it.audio_rate:a}}
		{{=it.statement(a, 2)}}{{~}}
		{{~it.delay_updates:u}}
		{{=u}};{{~}}{{~it.output_updates:u}}
		{{=u}};{{~}}
	}{{~it.control_inputs:c}}
	instance->{{=it.previous[c]}} = instance->{{=it.control[c]}};{{~}}
	instance->{{=it.firstRun}} = 0;
}

float {{=it.class_name}}_get_parameter({{=it.class_name}} *instance, int index) {
	switch (index) {
		{{~it.control_inputs:c}}case p_{{=c}}:
			return instance->{{=it.control[c]}};
		{{~}}
		default:
			(void)instance;
			return 0.0f;
	}
}

void {{=it.class_name}}_set_parameter({{=it.class_name}} *instance, int index, float value) {
	switch (index) {
		{{~it.control_inputs:c}}case p_{{=c}}:
			instance->{{=it.control[c]}} = value;
			break;
		{{~}}
		default:
			(void)instance;
			(void)value;
			return;
	}
}
`;
    }
  });

  // src/templates/cpp_h_template.js
  var require_cpp_h_template = __commonJS({
    "src/templates/cpp_h_template.js"(exports, module) {
      module.exports = `#pragma once

class {{=it.class_name}}
{
public:
	void setSampleRate(float sampleRate);
	void reset();
	void process({{=it.audio_inputs.concat(it.outputs).map(x => 'float *' + x).join(', ')}}, int {{=it.nSamples}});
{{~it.control_inputs:c}}
	float get{{=c}}();
	void set{{=c}}(float value);{{~}}

private:{{~it.init:d}}
	float {{=d}};{{~}}

	{{~it.control_inputs:c}}
	float {{=it.previous[c]}} = 0.0f;
	char {{=it.changed[c]}} = 0;{{~}}

	float fs = 0.0f;
	char {{=it.firstRun}} = 1;
};
`;
    }
  });

  // src/templates/cpp_cpp_template.js
  var require_cpp_cpp_template = __commonJS({
    "src/templates/cpp_cpp_template.js"(exports, module) {
      module.exports = `#include "{{=it.class_name}}.h"
{{~it.headers:h}}#include <{{=h}}>
{{~}}

{{~it.constant_rate:c}}static const float {{=c}};
{{~}}

void {{=it.class_name}}::reset()
{
	{{=it.firstRun}} = 1;
}

void {{=it.class_name}}::setSampleRate(float sampleRate)
{
	{{?it.control_inputs.length}}if (fs != sampleRate) {{{~it.control_inputs:c}}
		{{=it.changed[c]}} = 1;{{~}}
	}
	{{?}}fs = sampleRate;{{~it.sampling_rate:s}}
	{{=it.statement(s, 1)}}{{~}}
}

void {{=it.class_name}}::process({{=it.audio_inputs.concat(it.outputs).map(x => 'float *' + x).join(', ')}}, int {{=it.nSamples}})
{{{~it.control_inputs:c}}
	if ({{=it.firstRun}} || {{=it.control[c]}} != {{=it.previous[c]}})
		{{=it.changed[c]}} = 1;{{~}}{{~it.controls_rate:c}}
	if ({{=c.condition}}) {{{~c.stmts: s}}
		{{=it.statement(s, 2)}}{{~}}
	}{{~}}{{~it.control_inputs:c}}
	{{=it.changed[c]}} = 0;{{~}}{{?it.reset.length}}
	if ({{=it.firstRun}}) {{{~it.reset:r}}
		{{=r}};{{~}}
	}{{?}}
	for (int {{=it.index}} = 0; {{=it.index}} < {{=it.nSamples}}; {{=it.index}}++) {{{~it.audio_rate:a}}
		{{=it.statement(a, 2)}}{{~}}
		{{~it.delay_updates:u}}
		{{=u}};{{~}}{{~it.output_updates:u}}
		{{=u}};{{~}}
	}{{~it.control_inputs:c}}
	{{=it.previous[c]}} = {{=it.control[c]}};{{~}}
	{{=it.firstRun}} = 0;
}

{{~it.control_inputs: c}}
float {{=it.class_name}}::get{{=c}}() {
	return {{=it.control[c]}};
}
void {{=it.class_name}}::set{{=c}}(float value) {
	{{=it.control[c]}} = value;
}
{{~}}
`;
    }
  });

  // src/templates/vst2_wrapper_h_template.js
  var require_vst2_wrapper_h_template = __commonJS({
    "src/templates/vst2_wrapper_h_template.js"(exports, module) {
      module.exports = `#ifndef _EFFECT_H
#define _EFFECT_H

#include "audioeffectx.h"
#include "{{=it.class_name}}.h"

class Effect : public AudioEffectX
{
public:
	Effect(audioMasterCallback audioMaster);
	~Effect();

	virtual void setSampleRate(float sampleRate);
	virtual void process(float **inputs, float **outputs, VstInt32 sampleFrames);
	virtual void processReplacing(float **inputs, float **outputs, VstInt32 sampleFrames);
	virtual void setProgramName(char *name);
	virtual void getProgramName(char *name);
	virtual bool getProgramNameIndexed(VstInt32 category, VstInt32 index, char* name);
	virtual void setParameter(VstInt32 index, float value);
	virtual float getParameter(VstInt32 index);
	virtual void getParameterLabel(VstInt32 index, char *label);
	virtual void getParameterDisplay(VstInt32 index, char *text);
	virtual void getParameterName(VstInt32 index, char *text);

	virtual bool getEffectName(char *name);
	virtual bool getVendorString(char *text);
	virtual bool getProductString(char *text);
	virtual VstInt32 getVendorVersion() { return 1000; }

private:
	char programName[kVstMaxProgNameLen + 1];

	{{=it.class_name}} instance;
};

#endif
`;
    }
  });

  // src/templates/vst2_wrapper_cpp_template.js
  var require_vst2_wrapper_cpp_template = __commonJS({
    "src/templates/vst2_wrapper_cpp_template.js"(exports, module) {
      module.exports = `#include "{{=it.class_name}}_vst2_wrapper.h"

AudioEffect *createEffectInstance(audioMasterCallback audioMaster) { return new Effect(audioMaster); }

Effect::Effect(audioMasterCallback audioMaster) : AudioEffectX(audioMaster, 1, {{=it.control_inputs.length}}) {
	setNumInputs({{=it.audio_inputs.length}});
	setNumOutputs({{=it.outputs.length}});
	setUniqueID('fxfx');
	DECLARE_VST_DEPRECATED(canMono) ();
	canProcessReplacing();
	vst_strncpy(programName, "Effect", kVstMaxProgNameLen);
}

Effect::~Effect() {}

bool Effect::getProductString(char* text) { vst_strncpy(text, "Effect", kVstMaxProductStrLen); return true; }
bool Effect::getVendorString(char* text) { vst_strncpy(text, "Ciaramella", kVstMaxVendorStrLen); return true; }
bool Effect::getEffectName(char* name) { vst_strncpy(name, "Effect", kVstMaxEffectNameLen); return true; }

void Effect::setProgramName(char *name) { vst_strncpy(programName, name, kVstMaxProgNameLen); }
void Effect::getProgramName(char *name) { vst_strncpy(name, programName, kVstMaxProgNameLen); }

bool Effect::getProgramNameIndexed(VstInt32 category, VstInt32 index, char* name) {
	if (index == 0) {
		getProgramName(name);
		return true;
	}
	return false;
}

void Effect::setParameter(VstInt32 index, float value) {
	switch (index) {
	{{~it.control_inputs:c}}
	case {{=it.control_inputs.indexOf(c)}}:
		instance.set{{=c}}(value);
		break;{{~}}
	}
}

float Effect::getParameter(VstInt32 index) {
	float v = 0.f;
	switch (index) {
	{{~it.control_inputs:c}}
	case {{=it.control_inputs.indexOf(c)}}:
		v = instance.get{{=c}}();
		break;{{~}}
	}
	return v;
}

void Effect::getParameterName(VstInt32 index, char *text) {
	{{?it.control_inputs.length}}static const char *names[] = { {{=it.control_inputs.map(c => '"' + c + '"').join(', ')}} };
	vst_strncpy(text, index >= 0 && index < {{=it.control_inputs.length}} ? names[index] : "", kVstMaxParamStrLen);{{??}}text[0] = '\\0';{{?}}
}

void Effect::getParameterDisplay(VstInt32 index, char *text) {
	text[0] = '\\0';
}

void Effect::getParameterLabel(VstInt32 index, char *text)  {
	text[0] = '\\0';
}

void Effect::setSampleRate(float sampleRate) {
	instance.setSampleRate(sampleRate);
	instance.reset();
}

void Effect::process(float **inputs, float **outputs, VstInt32 sampleFrames) {
	instance.process({{~it.audio_inputs:a:i}}inputs[{{=i}}], {{~}}{{~it.outputs:o:i}}outputs[{{=i}}], {{~}}sampleFrames);
}

void Effect::processReplacing(float **inputs, float **outputs, VstInt32 sampleFrames) {
	process(inputs, outputs, sampleFrames);
}
`;
    }
  });

  // src/templates/yaaaeapa_wrapper_c_template.js
  var require_yaaaeapa_wrapper_c_template = __commonJS({
    "src/templates/yaaaeapa_wrapper_c_template.js"(exports, module) {
      module.exports = `#include "{{=it.class_name}}.h"

// Implementing the yaaaeapa interface

static {{=it.class_name}} instance;

void yaaaeapa_init(void) {
	{{=it.class_name}}_init(&instance);
}
void yaaaeapa_fini(void) {
}
void yaaaeapa_set_sample_rate(float sample_rate) {
	{{=it.class_name}}_set_sample_rate(&instance, sample_rate);
}
void yaaaeapa_reset(void) {
	{{=it.class_name}}_reset(&instance);
}
void yaaaeapa_process(const float** x, float** y, int n_samples) {{{?!it.audio_inputs.length}}
	(void)x;{{?}}
	{{=it.class_name}}_process(&instance, {{~it.audio_inputs:a:i}}x[{{=i}}], {{~}}{{~it.outputs:o:i}}y[{{=i}}], {{~}}n_samples);
}
void yaaaeapa_set_parameter(int index, float value) {
	{{=it.class_name}}_set_parameter(&instance, index, value);
}
float yaaaeapa_get_parameter(int index) {
	return {{=it.class_name}}_get_parameter(&instance, index);
}
void yaaaeapa_note_on(char note, char velocity) {
	(void)note;
	(void)velocity;
}
void yaaaeapa_note_off(char note) {
	(void)note;
}
void yaaaeapa_pitch_bend(int bend) {
	(void)bend;
}
void yaaaeapa_mod_wheel(char wheel) {
	(void)wheel;
}

int yaaaeapa_parameters_n 	= {{=it.control_inputs.length}};
int yaaaeapa_buses_in_n 	= {{=it.audio_inputs.length ? 1 : 0}};
int yaaaeapa_buses_out_n 	= 1;
int yaaaeapa_channels_in_n 	= {{=it.audio_inputs.length}};
int yaaaeapa_channels_out_n	= {{=it.outputs.length}};

void yaaaeapa_get_parameter_info (int index, char** name, char** shortName, char** units, char* out, char* bypass, int* steps, float* defaultValueUnmapped) {
	if (index < 0 || index >= {{=it.control_inputs.length}}) return;
	switch (index) {
	{{~it.control_inputs:c:i}}
		case {{=i}}:
			if (name) *name = (char*) "{{=c}}";
			if (shortName) *shortName = (char*) "{{=c}}";
			if (units) *units = (char*) "";
			if (out) *out = 0;
			if (bypass) *bypass = 0;
			if (steps) *steps = 0;
			if (defaultValueUnmapped) *defaultValueUnmapped = {{=it.defaults[c]}};
			break;
	{{~}}
	}
}
`;
    }
  });

  // src/templates/js_html_template.js
  var require_js_html_template = __commonJS({
    "src/templates/js_html_template.js"(exports, module) {
      module.exports = `<!DOCTYPE html>
<html>
<head>
<title>Plugin</title>
<script type="text/javascript">

let node;
let ctx;

const begin = async function () {
	ctx = new AudioContext();

	await ctx.audioWorklet.addModule("processor.js");

	node = new AudioWorkletNode(ctx, "PluginProcessor", { numberOfInputs: {{=it.audio_inputs.length ? 1 : 0}}, numberOfOutputs: 1, outputChannelCount: [{{=it.outputs.length}}] });

	node.connect(ctx.destination);{{?it.audio_inputs.length}}

	const stream = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false, latency: 0.005 } });
	const inputNode = ctx.createMediaStreamSource(stream);

	inputNode.connect(node);{{?}}

  {{~it.control_inputs:c}}
  document.getElementById("{{=c}}").oninput = handleInput; {{~}}
  
}

function handleInput(e) {
	node.port.postMessage({type: "paramChange", id: e.target.id, value: e.target.valueAsNumber});
}
<\/script>
</head>
<body>
  <h1>{{=it.class_name}}</h1>
  
  {{~it.control_inputs:c}}
  <label for="{{=c}}">{{=c}}</label>
  <input type="range" id="{{=c}}" name="{{=c}}" min="0" max="1" value="{{=it.defaults[c]}}" step="any"><br>{{~}}

  <button onclick="begin()">Start</button>
</body>
</html>
`;
    }
  });

  // src/templates/js_processor_template.js
  var require_js_processor_template = __commonJS({
    "src/templates/js_processor_template.js"(exports, module) {
      module.exports = `{{~it.constant_rate:c}}const {{=c}};
{{~}}

const Plugin = {
	init: function () {
		this.fs = 0;
		this.{{=it.firstRun}} = 1;

		this.{{=it.params}} = new Map([{{~it.control_inputs:c}}
			["{{=c}}", "{{=it.control[c]}}"],{{~}}
		]);

		{{~it.init:d}}
		{{=d}};{{~}}{{~it.control_inputs:c}}
		this.{{=it.previous[c]}} = 0;
		this.{{=it.changed[c]}} = true;
		{{~}}
	},

	reset: function () {
		this.{{=it.firstRun}} = 1;
	},

	setSampleRate: function (sampleRate) {
		{{?it.control_inputs.length}}if (this.fs !== sampleRate) {{{~it.control_inputs:c}}
			this.{{=it.changed[c]}} = true;{{~}}
		}
		{{?}}this.fs = sampleRate;{{~it.sampling_rate:s}}
		{{=it.statement(s, 2)}}{{~}}
	},

	process: function ({{=it.audio_inputs.concat(it.outputs).join(', ')}}, {{=it.nSamples}}) {{{~it.control_inputs:c}}
		if (this.{{=it.firstRun}} || this.{{=it.control[c]}} !== this.{{=it.previous[c]}})
			this.{{=it.changed[c]}} = true;{{~}}{{~it.controls_rate:c}}
		if ({{=c.condition}}) {{{~c.stmts: s}}
			{{=it.statement(s, 3)}}{{~}}
		}{{~}}{{~it.control_inputs:c}}
		this.{{=it.changed[c]}} = false;{{~}}{{?it.reset.length}}
		if (this.{{=it.firstRun}}) {{{~it.reset:r}}
			{{=r}};{{~}}
		}{{?}}
		for (let {{=it.index}} = 0; {{=it.index}} < {{=it.nSamples}}; {{=it.index}}++) {{{~it.audio_rate:a}}
			{{=it.statement(a, 3)}}{{~}}
			{{~it.delay_updates:u}}
			{{=u}};{{~}}{{~it.output_updates:u}}
			{{=u}};{{~}}
		}{{~it.control_inputs:c}}
		this.{{=it.previous[c]}} = this.{{=it.control[c]}};{{~}}
		this.{{=it.firstRun}} = 0;
	}
}

// Static part
class PluginProcessor extends AudioWorkletProcessor {
	constructor () {

		super();
		this.instance = Object.create(Plugin);
		this.instance.init();
		this.instance.setSampleRate(sampleRate);
		this.instance.reset();

		this.port.onmessage = (e) => {
			if (e.data.type === "changeInstance") {
				eval(e.data.value)
				this.instance = Object.create(Plugin);
				this.instance.init();
				this.instance.setSampleRate(sampleRate);
				this.instance.reset();
			}
			else if (e.data.type === "paramChange") {
				const key = this.instance.{{=it.params}}.get(e.data.id);
				const value = Number(e.data.value);
				if (key && Number.isFinite(value))
					this.instance[key] = value;
			}
		}
	}
	process (inputs, outputs) {
		const output = outputs[0];{{?it.audio_inputs.length}}
		const input = inputs[0];
		if (!input || input.length < {{=it.audio_inputs.length}})
			return true;{{?}}
		this.instance.process({{~it.audio_inputs:a:i}}input[{{=i}}], {{~}}{{~it.outputs:o:i}}output[{{=i}}], {{~}}output[0].length);
		return true;
	}

	static get parameterDescriptors() {
		return [];
	}
}

registerProcessor("PluginProcessor", PluginProcessor);
`;
    }
  });

  // src/templates/d_processor_template.js
  var require_d_processor_template = __commonJS({
    "src/templates/d_processor_template.js"(exports, module) {
      module.exports = `{{?it.math}}static import std.math;

{{?}}struct {{=it.class_name}}
{
nothrow:
public:
@nogc:

    {{~it.constant_rate:c}}enum float {{=c}};
    {{~}}

    void setSampleRate(float sampleRate)
    {
        {{?it.control_inputs.length}}if (fs != sampleRate) {{{~it.control_inputs:c}}
            {{=it.changed[c]}} = 1;{{~}}
        }
        {{?}}fs = sampleRate;{{~it.sampling_rate:s}}
        {{=it.statement(s, 2)}}{{~}}
    }

    void reset()
    {
        {{=it.firstRun}} = 1;
    }

    void process({{=it.audio_inputs.concat(it.outputs).map(x => 'float *' + x).join(', ')}}, int {{=it.nSamples}})
    {{{~it.control_inputs:c}}
        if ({{=it.firstRun}} || {{=it.control[c]}} != {{=it.previous[c]}})
            {{=it.changed[c]}} = 1;{{~}}{{~it.controls_rate:c}}
        if ({{=c.condition}}) {{{~c.stmts: s}}
            {{=it.statement(s, 3)}}{{~}}
        }{{~}}{{~it.control_inputs:c}}
        {{=it.changed[c]}} = 0;{{~}}{{?it.reset.length}}
        if ({{=it.firstRun}}) {{{~it.reset:r}}
            {{=r}};{{~}}
        }{{?}}
        for (int {{=it.index}} = 0; {{=it.index}} < {{=it.nSamples}}; {{=it.index}}++) {{{~it.audio_rate:a}}
            {{=it.statement(a, 3)}}{{~}}
{{~it.delay_updates:u}}
            {{=u}};{{~}}{{~it.output_updates:u}}
            {{=u}};{{~}}
        }{{~it.control_inputs:c}}
        {{=it.previous[c]}} = {{=it.control[c]}};{{~}}
        {{=it.firstRun}} = 0;
    }

    {{~it.control_inputs:c}}
    float get{{=c}}()
    {
        return {{=it.control[c]}};
    }
    void set{{=c}}(float value)
    {
        {{=it.control[c]}} = value;
    }
    {{~}}

private:

    {{~it.init:d}}
    float {{=d}};{{~}}

    {{~it.control_inputs:c}}
    float {{=it.previous[c]}} = 0.0f;
    char {{=it.changed[c]}} = 0;
    {{~}}

    float fs = 0.0f;
    int {{=it.firstRun}} = 1;

};
`;
    }
  });

  // src/zampogna.js
  var require_zampogna = __commonJS({
    "src/zampogna.js"(exports) {
      (function() {
        "use strict";
        const { parseSource } = require_preprocessor();
        const { checkOptions } = require_functions();
        function createDefaultEnv() {
          return {
            "parser": require_grammar(),
            "extended_syntax": require_extended_syntax(),
            "graph": require_graph(),
            "scheduler": require_scheduler(),
            "output_generation": require_output_generation(),
            "doT": require_doT(),
            "templates": {
              "matlab": require_matlab_template(),
              "C_h": require_C_h_template(),
              "C_c": require_C_c_template(),
              "cpp_h": require_cpp_h_template(),
              "cpp_cpp": require_cpp_cpp_template(),
              "vst2_wrapper_h": require_vst2_wrapper_h_template(),
              "vst2_wrapper_cpp": require_vst2_wrapper_cpp_template(),
              "yaaaeapa_wrapper_c": require_yaaaeapa_wrapper_c_template(),
              "js_html": require_js_html_template(),
              "js_processor": require_js_processor_template(),
              "d_processor": require_d_processor_template()
            }
          };
        }
        function compile(env, debug, code, initial_block, control_inputs = [], initial_values = {}, target_lang, options) {
          if (!env)
            env = createDefaultEnv();
          checkOptions(target_lang, options);
          const tree = parseSource(env.parser, code, options);
          const scopes = env.extended_syntax.validate(tree, options?.bindings);
          if (debug) {
            console.log(tree);
            console.log(scopes.join(""));
          }
          const [graph, init] = env.graph.ASTToGraph(tree, initial_block, control_inputs, initial_values);
          const schedule = env.graph.optimize(graph, env.scheduler.schedule(graph));
          const scheduleInit = env.graph.optimize(init, env.scheduler.scheduleInit(init));
          if (debug) {
            console.log(String(graph), String(init));
            console.log(schedule.map(String), scheduleInit.map(String));
          }
          return env.output_generation.convert(env.doT, env.templates, target_lang, graph, init, schedule, scheduleInit, options);
        }
        exports.compile = compile;
      })();
    }
  });
  return require_zampogna();
})();
