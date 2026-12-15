"use strict";
var zampogna = (() => {
  var Nt = /* @__PURE__ */ ((e) => typeof require < "u" ? require : typeof Proxy < "u" ? new Proxy(e, {
    get: (t, n) => (typeof require < "u" ? require : t)[n]
  }) : e)(function(e) {
    if (typeof require < "u") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + e + '" is not supported');
  });
  var Kn = (e, t) => () => (e && (t = e(e = 0)), t);
  var mt = (e, t) => () => (t || e((t = { exports: {} }).exports, t), t.exports);

  // <define:ZAMPOGNA_LIB>
  var ut, D = Kn(() => {
    ut = { "control.crm": `# Reimplemented from Orastron's Brickworks.

y = one_pole(x, tau) {
	a = 1 / (1 + fs * tau)
	z = delay1(y)
	# z + (x - z) can lose a small x to rounding.
	y = if (a == 1) {
		y = x
	} else {
		y = z + a * (x - z)
	}
	@y = x
}

y = one_pole_asym(x, up, down) {
	z = delay1(y)
	a = if (x > z) {
		a = 1 / (1 + fs * up)
	} else {
		a = 1 / (1 + fs * down)
	}
	y = if (a == 1) {
		y = x
	} else {
		y = z + a * (x - z)
	}
	@y = x
}

y = env_follow(x, attack, release) {
	magnitude = if (x < 0) {
		magnitude = -x
	} else {
		magnitude = x
	}
	y = one_pole_asym(magnitude, attack, release)
}

y = slew_lim(x, up, down) {
	z = delay1(y)
	hi = z + up / fs
	lo = z - down / fs
	limited = if (x > hi) {
		limited = hi
	} else {
		limited = x
	}
	y = if (limited < lo) {
		y = lo
	} else {
		y = limited
	}
	@y = x
}
`, "env.crm": `# Reimplemented from Orastron's Brickworks.

# Carry roundoff so slow ramps don't stall.
y, error = adsr_ramp(level, carry, step, target) {
	inc = step - carry
	sum = level + inc
	y, error = if ((step > 0 && sum >= target) || (step <= 0 && sum <= target)) {
		y = target
		error = 0
	} else {
		y = sum
		error = (sum - level) - inc
	}
}

# Times in seconds, sustain in [0, 1].
y = adsr(gate, attack, decay, sustain, release) {
	level = delay1(y)
	carry = delay1(error)
	stage = delay1(next)
	@y = 0
	@error = 0
	@next = 0

	up = 1 / max(1, fs * attack)
	down = (1 - sustain) / max(1, fs * decay)
	off = if (release <= 0 || sustain == 0) {
		off = 1
	} else {
		off = sustain / max(1, fs * release)
	}

	# 0 release/idle, 1 attack, 2 decay, 3 sustain.
	y, error, next = if (gate <= 0) {
		y, error = adsr_ramp(level, carry, -off, 0)
		next = 0
	} else {
		y, error, next = if (stage < 2) {
			y, error = adsr_ramp(level, carry, up, 1)
			next = 1 + (y >= 1)
		} else {
			y, error, next = if (stage == 2) {
				y, error = adsr_ramp(level, carry, -down, sustain)
				next = 2 + (y <= sustain)
			} else {
				y = level + (sustain - level) / (1 + 0.05 * fs)
				error = 0
				next = 3
			}
		}
	}
}
`, "eq.crm": `# Reimplemented from Orastron's Brickworks.

include <filters.crm>

level = db_to_lin(db) {
	level = pow(10, db / 20)
}

y = peak(x, fc, q, db) {
	y = x + (db_to_lin(db) - 1) * (1 / q) * bp2(x, fc, q)
}

y = ls1(x, fc, db) {
	a = db_to_lin(db / 2)
	y = x + (a * a - 1) * lp1_g(x, prewarp(fc) / a)
}

y = hs1(x, fc, db) {
	a = db_to_lin(db / 2)
	hp = x - lp1_g(x, prewarp(fc) * a)
	y = x + (a * a - 1) * hp
}

y = ls2(x, fc, q, db) {
	a = db_to_lin(db / 4)
	b = a * a
	lp, bp, _ = svf_g(x, prewarp(fc) / a, 1 / q)
	y = x + (b - 1) * (1 / q) * bp + (b * b - 1) * lp
}

y = hs2(x, fc, q, db) {
	a = db_to_lin(db / 4)
	b = a * a
	_, bp, hp = svf_g(x, prewarp(fc) * a, 1 / q)
	y = x + (b - 1) * (1 / q) * bp + (b * b - 1) * hp
}
`, "filters.crm": `# Reimplemented from Orastron's Brickworks.

g = prewarp(fc) {
	g = tan(3.141592653589793 * fc / fs)
}

y = lp1_g(x, g) {
	a = g / (1 + g)
	z = delay1(s)
	v = a * (x - z)
	y = z + v
	s = y + v
	@s = 0
}

y = lp1(x, fc) {
	y = lp1_g(x, prewarp(fc))
}

y = hp1(x, fc) {
	y = x - lp1(x, fc)
}

y = ap1(x, fc) {
	y = 2 * lp1(x, fc) - x
}

y = mm1(x, fc, cx, clp) {
	y = cx * x + clp * lp1(x, fc)
}

# Two trapezoidal integrators. k = 1 / Q.
lp, bp, hp = svf_g(x, g, k) {
	a1 = 1 / (1 + g * (g + k))
	a2 = g * a1
	a3 = g * a2
	z1 = delay1(s1)
	z2 = delay1(s2)
	d = x - z2
	bp = a1 * z1 + a2 * d
	lp = z2 + a2 * z1 + a3 * d
	hp = x - k * bp - lp
	s1 = 2 * bp - z1
	s2 = 2 * lp - z2
	@s1 = 0
	@s2 = 0
}

lp, bp, hp = svf(x, fc, q) {
	lp, bp, hp = svf_g(x, prewarp(fc), 1 / q)
}

y = lp2(x, fc, q) {
	y, _, _ = svf(x, fc, q)
}

y = bp2(x, fc, q) {
	_, y, _ = svf(x, fc, q)
}

y = hp2(x, fc, q) {
	_, _, y = svf(x, fc, q)
}

y = notch(x, fc, q) {
	y = x - (1 / q) * bp2(x, fc, q)
}

y = ap2(x, fc, q) {
	y = x - 2 * (1 / q) * bp2(x, fc, q)
}

y = mm2(x, fc, q, cx, clp, cbp, chp) {
	lp, bp, hp = svf(x, fc, q)
	y = cx * x + clp * lp + cbp * bp + chp * hp
}
`, "iir.crm": `# Reimplemented from Orastron's Brickworks.

# Transposed direct form II, denominator 1 + a1 z^-1 + a2 z^-2.
y = iir1(x, b0, b1, a1) {
	y = b0 * x + delay1(s)
	s = b1 * x - a1 * y
	@s = 0
}

y = iir2(x, b0, b1, b2, a1, a2) {
	y = b0 * x + delay1(s1)
	s1 = b1 * x - a1 * y + delay1(s2)
	s2 = b2 * x - a2 * y
	@s1 = 0
	@s2 = 0
}
`, "mix.crm": `# Reimplemented from Orastron's Brickworks.

y = gain(x, level) {
	y = x * level
}

y = dry_wet(dry, wet, mix) {
	y = if (mix == 1) {
		y = wet
	} else {
		y = dry + mix * (wet - dry)
	}
}

l, r = pan(x, position) {
	# Quadratic pan law, -3 dB at center.
	center = 0.7071067811865476
	mid = center + (0.5 - center) * position * position
	l = x * (mid - 0.5 * position)
	r = x * (mid + 0.5 * position)
}

l, r = balance(xl, xr, position) {
	gl, gr = if (position > 0) {
		gl = 1 - position
		gr = 1
	} else {
		gl = 1
		gr = 1 + position
	}
	l = xl * gl
	r = xr * gr
}
`, "noise.crm": `include <iir.crm>

# Wichmann-Hill (1982). The products are exact in float32.
y = white_noise() {
	x1 = 171 * delay1(s1)
	x2 = 172 * delay1(s2)
	x3 = 170 * delay1(s3)
	s1 = x1 - 30269 * floor(x1 / 30269)
	s2 = x2 - 30307 * floor(x2 / 30307)
	s3 = x3 - 30323 * floor(x3 / 30323)
	@s1 = 17
	@s2 = 31
	@s3 = 47
	u = s1 / 30269 + s2 / 30307 + s3 / 30323
	y = 2 * (u - floor(u)) - 1
}

# Pink filter reimplemented from Orastron's Brickworks.
y = pink_filt(x) {
	a = iir1(x, 0.320696754235142, -0.3204568993518913, -0.999760145116749)
	b = iir1(a, 0.2870206617007935, -0.2844341824374191, -0.9974135207366259)
	c = iir1(b, 0.2962862885898576, -0.265076791546676, -0.9687905029568185)
	y = iir1(c, 0.3882183163519794, -0.04559677868080467, -0.6573784623288251)
}
`, "osc.crm": `# Reimplemented from Orastron's Brickworks.

include <iir.crm>

# Carry roundoff so small phase increments accumulate.
phase = phase_accum(step) {
	prev = delay1(phase)
	inc = step - delay1(error)
	sum = prev + inc
	error = (sum - prev) - inc
	phase = sum - floor(sum)
	@phase = 0
	@error = 0
}

phase, step = phase_gen(hz) {
	step = min(0.5, max(0, hz / fs))
	phase = phase_accum(step)
}

# One-sided PolyBLEP and PolyBLAMP (cubic B-spline).
y = blep(distance, step) {
	y = if (distance < 2 * step) {
		t = distance / step
		a = 2 - t
		b = max(0, 1 - t)
		y = (a * a * a * a - 4 * b * b * b * b) / 12
	} else {
		y = 0
	}
}

y = blamp(distance, step) {
	y = if (distance < 2 * step) {
		t = distance / step
		a = 2 - t
		b = max(0, 1 - t)
		y = (a * a * a * a * a - 4 * b * b * b * b * b) / 60
	} else {
		y = 0
	}
}

y = osc_saw(phase, step) {
	y = 2 * phase - 1 + blep(phase, step) - blep(1 - phase, step)
}

y = osc_pulse(phase, step, width) {
	d = phase - width
	shifted = d - floor(d)
	y = osc_saw(shifted, step) - osc_saw(phase, step) + 2 * width - 1
}

y = osc_tri(phase, step, slope) {
	w = min(0.999, max(0.001, slope))
	tri = 2 * min(phase / w, (1 - phase) / (1 - w)) - 1
	d = abs(phase - w)
	valley = blamp(phase, step) + blamp(1 - phase, step)
	peak = blamp(d, step) + blamp(1 - d, step)
	y = tri + step * (valley - peak) / (w * (1 - w))
}

y = osc_filt(x) {
	y = iir1(x, 1.371308261611209, 0.08785458027104826, 0.4591628418822578)
}
`, "wdf.crm": `# a is incident, b is reflected. R0 is the port resistance.

b, R0 = wdf_resistor(_, R) {
	b = 0
	R0 = R
}

b, R0 = wdf_capacitor(a, C) {
	b = delay1(a)
	R0 = 0.5 / (C * fs)
}

b, R0 = wdf_inductor(a, L) {
	b = -delay1(a)
	R0 = 2 * L * fs
}

b = wdf_voltage_source_root(a, voltage) {
	b = 2 * voltage - a
}

bu, bl, br, R0 = wdf_3port_series(au, al, ar, Rl, Rr) {
	sum = au + al + ar
	R0 = Rl + Rr
	bu = -(al + ar)
	bl = al - (Rl / R0) * sum
	br = ar - (Rr / R0) * sum
}

bu, bl, br, R0 = wdf_3port_parallel(au, al, ar, Rl, Rr) {
	R0 = 1 / (1 / Rl + 1 / Rr)
	bu = (R0 / Rl) * al + (R0 / Rr) * ar
	junction = au + bu
	bl = junction - al
	br = junction - ar
}

bu, b1, b2, b3, R0 = wdf_4port_series(au, a1, a2, a3, R1, R2, R3) {
	sum = au + a1 + a2 + a3
	R0 = R1 + R2 + R3
	bu = -(a1 + a2 + a3)
	b1 = a1 - (R1 / R0) * sum
	b2 = a2 - (R2 / R0) * sum
	b3 = a3 - (R3 / R0) * sum
}

bu, b1, b2, b3, R0 = wdf_4port_parallel(au, a1, a2, a3, R1, R2, R3) {
	R0 = 1 / (1 / R1 + 1 / R2 + 1 / R3)
	bu = (R0 / R1) * a1 + (R0 / R2) * a2 + (R0 / R3) * a3
	junction = au + bu
	b1 = junction - a1
	b2 = junction - a2
	b3 = junction - a3
}
` };
  });

  // src/parser.js
  var en = mt((xt, qt) => {
    D();
    var Ot = (function() {
      var e = function(nt, b, E, R) {
        for (E = E || {}, R = nt.length; R--; E[nt[R]] = b) ;
        return E;
      }, t = [1, 7, 28, 29, 55], n = [1, 4], r = [1, 10], s = [1, 13], a = [1, 14], u = [2, 13], o = [1, 34], i = [1, 30], p = [1, 29], d = [1, 31], f = [1, 33], l = [1, 36], m = [1, 38], g = [1, 7, 28, 29, 33, 35, 37, 38, 40, 41, 42, 43, 45, 46, 48, 49, 55], y = [2, 51], v = [1, 7, 18, 28, 29, 30, 33, 55], A = [1, 40], S = [1, 7, 18, 28, 29, 30, 33, 35, 55], L = [1, 41], w = [1, 42], x = [1, 7, 18, 28, 29, 30, 33, 35, 37, 38, 55], M = [1, 43], T = [1, 44], q = [1, 45], F = [1, 46], P = [1, 7, 18, 28, 29, 30, 33, 35, 37, 38, 40, 41, 42, 43, 55], J = [1, 47], X = [1, 48], ot = [1, 7, 18, 28, 29, 30, 33, 35, 37, 38, 40, 41, 42, 43, 45, 46, 55], H = [1, 49], st = [1, 50], O = [1, 7, 18, 28, 29, 30, 33, 35, 37, 38, 40, 41, 42, 43, 45, 46, 48, 49, 55], K = [2, 58], $ = [2, 57], j = [1, 85], B = [7, 21, 28, 29, 55], tt = [7, 28], G = [2, 16], Y = [19, 27], W = {
        trace: function() {
        },
        yy: {},
        symbols_: { error: 2, program: 3, program_stmts0: 4, definition: 5, end: 6, NEWLINE: 7, include: 8, assignment: 9, block_def: 10, INCLUDE: 11, PATH: 12, ids_list1: 13, ASSIGN: 14, id: 15, LPAREN: 16, exprs_list0: 17, RPAREN: 18, LBRACE: 19, block_stmts1: 20, RBRACE: 21, anonym_block_def: 22, if_then_else: 23, IF: 24, expr: 25, mayend: 26, ELSE: 27, SEMICOLON: 28, INIT: 29, COMMA: 30, block_stmt: 31, and_expr: 32, OR: 33, equality_expr: 34, AND: 35, relational_expr: 36, EQUAL: 37, NOTEQUAL: 38, additive_expr: 39, LESS: 40, LESSEQUAL: 41, GREATER: 42, GREATEREQUAL: 43, multiplicative_expr: 44, PLUS: 45, MINUS: 46, unary_expr: 47, TIMES: 48, DIV: 49, primary_expr: 50, NOT: 51, number: 52, SAMPLERATE: 53, fb_call: 54, ID: 55, NUMBER: 56, exprs_list1: 57, $accept: 0, $end: 1 },
        terminals_: { 2: "error", 7: "NEWLINE", 11: "INCLUDE", 12: "PATH", 14: "ASSIGN", 16: "LPAREN", 18: "RPAREN", 19: "LBRACE", 21: "RBRACE", 24: "IF", 27: "ELSE", 28: "SEMICOLON", 29: "INIT", 30: "COMMA", 33: "OR", 35: "AND", 37: "EQUAL", 38: "NOTEQUAL", 40: "LESS", 41: "LESSEQUAL", 42: "GREATER", 43: "GREATEREQUAL", 45: "PLUS", 46: "MINUS", 48: "TIMES", 49: "DIV", 51: "NOT", 53: "SAMPLERATE", 55: "ID", 56: "NUMBER" },
        productions_: [0, [3, 1], [4, 2], [4, 2], [4, 3], [4, 1], [4, 0], [5, 1], [5, 1], [8, 2], [10, 9], [22, 5], [23, 16], [6, 1], [6, 1], [26, 2], [26, 0], [13, 1], [13, 2], [13, 3], [20, 2], [20, 2], [20, 1], [20, 1], [31, 2], [31, 2], [31, 2], [9, 3], [25, 1], [25, 3], [32, 1], [32, 3], [34, 1], [34, 3], [34, 3], [36, 1], [36, 3], [36, 3], [36, 3], [36, 3], [39, 1], [39, 3], [39, 3], [44, 1], [44, 3], [44, 3], [47, 1], [47, 2], [47, 2], [47, 2], [50, 1], [50, 1], [50, 1], [50, 3], [50, 1], [15, 1], [52, 1], [54, 4], [17, 0], [17, 1], [57, 1], [57, 3]],
        performAction: function(b, E, R, V, C, c, _) {
          var h = c.length - 1;
          switch (C) {
            case 1:
              return this.$ = {
                name: "PROGRAM",
                stmts: c[h]
              }, this.$;
              break;
            case 2:
            case 20:
              c[h - 1].push(c[h]);
              break;
            case 4:
              c[h - 2].push(c[h]);
              break;
            case 5:
            case 17:
            case 22:
            case 60:
              this.$ = [c[h]];
              break;
            case 6:
            case 23:
            case 58:
              this.$ = [];
              break;
            case 9:
              this.$ = {
                name: "INCLUDE",
                path: c[h].slice(1, -1),
                local: c[h][0] === '"',
                line: _[h - 1].first_line
              };
              break;
            case 10:
              this.$ = {
                name: "BLOCK_DEF",
                id: c[h - 6],
                inputs: c[h - 4],
                outputs: c[h - 8],
                body: c[h - 1]
              };
              break;
            case 11:
              this.$ = {
                name: "ANONYM_BLOCK_DEF",
                id: { name: "ID", val: "" },
                inputs: [],
                outputs: c[h - 4],
                body: c[h - 1]
              };
              break;
            case 12:
              this.$ = {
                name: "IF_THEN_ELSE",
                condition: c[h - 11],
                outputs: c[h - 15],
                if: {
                  name: "ANONYM_BLOCK_DEF",
                  id: { name: "ID", val: "" },
                  inputs: [],
                  outputs: c[h - 15],
                  body: c[h - 7]
                },
                else: {
                  name: "ANONYM_BLOCK_DEF",
                  id: { name: "ID", val: "" },
                  inputs: [],
                  outputs: c[h - 15],
                  body: c[h - 1]
                }
              };
              break;
            case 18:
              c[h].init = !0, this.$ = [c[h]];
              break;
            case 19:
              this.$ = [c[h - 2]].concat(c[h]);
              break;
            case 27:
              this.$ = {
                name: "ASSIGNMENT",
                expr: c[h],
                outputs: c[h - 2]
              };
              break;
            case 29:
              this.$ = {
                name: "OR_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 31:
              this.$ = {
                name: "AND_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 33:
              this.$ = {
                name: "EQUAL_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 34:
              this.$ = {
                name: "NOTEQUAL_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 36:
              this.$ = {
                name: "LESS_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 37:
              this.$ = {
                name: "LESSEQUAL_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 38:
              this.$ = {
                name: "GREATER_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 39:
              this.$ = {
                name: "GREATEREQUAL_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 41:
              this.$ = {
                name: "PLUS_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 42:
              this.$ = {
                name: "MINUS_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 44:
              this.$ = {
                name: "TIMES_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 45:
              this.$ = {
                name: "DIV_EXPR",
                args: [c[h - 2], c[h]]
              };
              break;
            case 47:
              this.$ = {
                name: "UMINUS_EXPR",
                args: [c[h]]
              };
              break;
            case 48:
              this.$ = c[h];
              break;
            case 49:
              this.$ = {
                name: "NOT_EXPR",
                args: [c[h]]
              };
              break;
            case 52:
              this.$ = {
                name: "SAMPLERATE",
                val: "fs"
              };
              break;
            case 53:
              this.$ = c[h - 1];
              break;
            case 55:
              this.$ = { name: "ID", val: b };
              break;
            case 56:
              this.$ = { name: "NUMBER", val: parseFloat(b) };
              break;
            case 57:
              this.$ = {
                name: "CALL_EXPR",
                id: c[h - 3],
                args: c[h - 1]
              };
              break;
            case 61:
              this.$ = [c[h - 2]].concat(c[h]);
              break;
          }
        },
        table: [e(t, [2, 6], { 3: 1, 4: 2, 8: 3, 11: n }), { 1: [3] }, { 1: [2, 1], 5: 5, 6: 6, 7: [1, 7], 9: 8, 10: 9, 13: 11, 15: 12, 28: r, 29: s, 55: a }, e(t, [2, 5]), { 12: [1, 15] }, e(t, [2, 2]), e(t, [2, 3]), e(t, u, { 8: 16, 11: n }), e(t, [2, 7]), e(t, [2, 8]), e([1, 7, 19, 21, 27, 28, 29, 55], [2, 14]), { 14: [1, 17] }, { 14: [2, 17], 30: [1, 18] }, { 15: 19, 55: a }, e([1, 7, 14, 16, 18, 28, 29, 30, 33, 35, 37, 38, 40, 41, 42, 43, 45, 46, 48, 49, 55], [2, 55]), e(t, [2, 9]), e(t, [2, 4]), { 15: 21, 16: o, 25: 20, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 13: 37, 15: 12, 29: s, 55: a }, { 14: [2, 18] }, e(t, [2, 27], { 33: m }), e(g, y, { 16: [1, 39] }), e(v, [2, 28], { 35: A }), e(S, [2, 30], { 37: L, 38: w }), e(x, [2, 32], { 40: M, 41: T, 42: q, 43: F }), e(P, [2, 35], { 45: J, 46: X }), e(ot, [2, 40], { 48: H, 49: st }), e(O, [2, 43]), e(O, [2, 46]), { 15: 52, 16: o, 50: 51, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 50: 53, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 50: 54, 52: 32, 53: f, 54: 35, 55: a, 56: l }, e(O, [2, 50]), e(O, [2, 52]), { 15: 52, 16: o, 25: 55, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, e(O, [2, 54]), e(O, [2, 56]), { 14: [2, 19] }, { 15: 52, 16: o, 32: 56, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 17: 57, 18: K, 25: 59, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l, 57: 58 }, { 15: 52, 16: o, 34: 60, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 36: 61, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 36: 62, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 39: 63, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 39: 64, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 39: 65, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 39: 66, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 44: 67, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 44: 68, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 45: i, 46: p, 47: 69, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 15: 52, 16: o, 45: i, 46: p, 47: 70, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, e(O, [2, 47]), e(O, y, { 16: [1, 71] }), e(O, [2, 48]), e(O, [2, 49]), { 18: [1, 72], 33: m }, e(v, [2, 29], { 35: A }), { 18: [1, 73] }, { 18: [2, 59] }, { 18: [2, 60], 30: [1, 74], 33: m }, e(S, [2, 31], { 37: L, 38: w }), e(x, [2, 33], { 40: M, 41: T, 42: q, 43: F }), e(x, [2, 34], { 40: M, 41: T, 42: q, 43: F }), e(P, [2, 36], { 45: J, 46: X }), e(P, [2, 37], { 45: J, 46: X }), e(P, [2, 38], { 45: J, 46: X }), e(P, [2, 39], { 45: J, 46: X }), e(ot, [2, 41], { 48: H, 49: st }), e(ot, [2, 42], { 48: H, 49: st }), e(O, [2, 44]), e(O, [2, 45]), { 15: 52, 16: o, 17: 75, 18: K, 25: 59, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l, 57: 58 }, e(O, [2, 53]), e(g, $, { 19: [1, 76] }), { 15: 52, 16: o, 25: 59, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l, 57: 77 }, { 18: [1, 78] }, { 5: 82, 6: 81, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 20: 79, 22: 83, 23: 84, 28: r, 29: s, 31: 80, 55: a }, { 18: [2, 61] }, e(O, $), { 5: 82, 6: 89, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 21: [1, 87], 22: 83, 23: 84, 28: r, 29: s, 31: 88, 55: a }, e(B, [2, 22]), e(B, [2, 23]), { 6: 90, 7: j, 28: r }, { 6: 91, 7: j, 28: r }, { 6: 92, 7: j, 28: r }, e([7, 19, 21, 27, 28, 29, 55], u), { 14: [1, 93] }, e(t, [2, 10]), e(B, [2, 20]), e(B, [2, 21]), e(B, [2, 24]), e(B, [2, 25]), e(B, [2, 26]), { 15: 21, 16: o, 19: [1, 94], 24: [1, 95], 25: 20, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, { 5: 82, 6: 81, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 20: 96, 22: 83, 23: 84, 28: r, 29: s, 31: 80, 55: a }, { 16: [1, 97] }, { 5: 82, 6: 89, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 21: [1, 98], 22: 83, 23: 84, 28: r, 29: s, 31: 88, 55: a }, { 15: 52, 16: o, 25: 99, 32: 22, 34: 23, 36: 24, 39: 25, 44: 26, 45: i, 46: p, 47: 27, 50: 28, 51: d, 52: 32, 53: f, 54: 35, 55: a, 56: l }, e(tt, [2, 11]), { 18: [1, 100], 33: m }, { 6: 102, 7: j, 19: G, 26: 101, 28: r }, { 19: [1, 103] }, e(Y, G, { 6: 102, 26: 104, 7: j, 28: r }), { 5: 82, 6: 81, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 20: 105, 22: 83, 23: 84, 28: r, 29: s, 31: 80, 55: a }, e(Y, [2, 15]), { 5: 82, 6: 89, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 21: [1, 106], 22: 83, 23: 84, 28: r, 29: s, 31: 88, 55: a }, { 6: 102, 7: j, 26: 107, 27: G, 28: r }, { 27: [1, 108] }, { 6: 102, 7: j, 19: G, 26: 109, 28: r }, { 19: [1, 110] }, { 5: 82, 6: 81, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 20: 111, 22: 83, 23: 84, 28: r, 29: s, 31: 80, 55: a }, { 5: 82, 6: 89, 7: j, 9: 8, 10: 9, 13: 86, 15: 12, 21: [1, 112], 22: 83, 23: 84, 28: r, 29: s, 31: 88, 55: a }, e(tt, [2, 12])],
        defaultActions: { 19: [2, 18], 37: [2, 19], 58: [2, 59], 77: [2, 61] },
        parseError: function(b, E) {
          if (E.recoverable)
            this.trace(b);
          else {
            var R = new Error(b);
            throw R.hash = E, R;
          }
        },
        parse: function(b) {
          var E = this, R = [0], V = [], C = [null], c = [], _ = this.table, h = "", N = 0, k = 0, I = 0, U = 2, et = 1, Z = c.slice.call(arguments, 1), z = Object.create(this.lexer), ct = { yy: {} };
          for (var ft in this.yy)
            Object.prototype.hasOwnProperty.call(this.yy, ft) && (ct.yy[ft] = this.yy[ft]);
          z.setInput(b, ct.yy), ct.yy.lexer = z, ct.yy.parser = this, typeof z.yylloc > "u" && (z.yylloc = {});
          var lt = z.yylloc;
          c.push(lt);
          var bt = z.options && z.options.ranges;
          typeof ct.yy.parseError == "function" ? this.parseError = ct.yy.parseError : this.parseError = Object.getPrototypeOf(this).parseError;
          function kt(gt) {
            R.length = R.length - 2 * gt, C.length = C.length - gt, c.length = c.length - gt;
          }
          for (var yt = function() {
            var gt;
            return gt = z.lex() || et, typeof gt != "number" && (gt = E.symbols_[gt] || gt), gt;
          }, Q, pt, dt, ht, nn, At, Et = {}, Pt, _t, Mt, It; ; ) {
            if (dt = R[R.length - 1], this.defaultActions[dt] ? ht = this.defaultActions[dt] : ((Q === null || typeof Q > "u") && (Q = yt()), ht = _[dt] && _[dt][Q]), typeof ht > "u" || !ht.length || !ht[0]) {
              var St = "";
              It = [];
              for (Pt in _[dt])
                this.terminals_[Pt] && Pt > U && It.push("'" + this.terminals_[Pt] + "'");
              z.showPosition ? St = "Parse error on line " + (N + 1) + `:
` + z.showPosition() + `
Expecting ` + It.join(", ") + ", got '" + (this.terminals_[Q] || Q) + "'" : St = "Parse error on line " + (N + 1) + ": Unexpected " + (Q == et ? "end of input" : "'" + (this.terminals_[Q] || Q) + "'"), this.parseError(St, {
                text: z.match,
                token: this.terminals_[Q] || Q,
                line: z.yylineno,
                loc: lt,
                expected: It
              });
            }
            if (ht[0] instanceof Array && ht.length > 1)
              throw new Error("Parse Error: multiple actions possible at state: " + dt + ", token: " + Q);
            switch (ht[0]) {
              case 1:
                R.push(Q), C.push(z.yytext), c.push(z.yylloc), R.push(ht[1]), Q = null, pt ? (Q = pt, pt = null) : (k = z.yyleng, h = z.yytext, N = z.yylineno, lt = z.yylloc, I > 0 && I--);
                break;
              case 2:
                if (_t = this.productions_[ht[1]][1], Et.$ = C[C.length - _t], Et._$ = {
                  first_line: c[c.length - (_t || 1)].first_line,
                  last_line: c[c.length - 1].last_line,
                  first_column: c[c.length - (_t || 1)].first_column,
                  last_column: c[c.length - 1].last_column
                }, bt && (Et._$.range = [
                  c[c.length - (_t || 1)].range[0],
                  c[c.length - 1].range[1]
                ]), At = this.performAction.apply(Et, [
                  h,
                  k,
                  N,
                  ct.yy,
                  ht[1],
                  C,
                  c
                ].concat(Z)), typeof At < "u")
                  return At;
                _t && (R = R.slice(0, -1 * _t * 2), C = C.slice(0, -1 * _t), c = c.slice(0, -1 * _t)), R.push(this.productions_[ht[1]][0]), C.push(Et.$), c.push(Et._$), Mt = _[R[R.length - 2]][R[R.length - 1]], R.push(Mt);
                break;
              case 3:
                return !0;
            }
          }
          return !0;
        }
      }, it = /* @__PURE__ */ (function() {
        var nt = {
          EOF: 1,
          parseError: function(E, R) {
            if (this.yy.parser)
              this.yy.parser.parseError(E, R);
            else
              throw new Error(E);
          },
          // resets the lexer, sets new input
          setInput: function(b, E) {
            return this.yy = E || this.yy || {}, this._input = b, this._more = this._backtrack = this.done = !1, this.yylineno = this.yyleng = 0, this.yytext = this.matched = this.match = "", this.conditionStack = ["INITIAL"], this.yylloc = {
              first_line: 1,
              first_column: 0,
              last_line: 1,
              last_column: 0
            }, this.options.ranges && (this.yylloc.range = [0, 0]), this.offset = 0, this;
          },
          // consumes and returns one char from the input
          input: function() {
            var b = this._input[0];
            this.yytext += b, this.yyleng++, this.offset++, this.match += b, this.matched += b;
            var E = b.match(/(?:\r\n?|\n).*/g);
            return E ? (this.yylineno++, this.yylloc.last_line++) : this.yylloc.last_column++, this.options.ranges && this.yylloc.range[1]++, this._input = this._input.slice(1), b;
          },
          // unshifts one char (or a string) into the input
          unput: function(b) {
            var E = b.length, R = b.split(/(?:\r\n?|\n)/g);
            this._input = b + this._input, this.yytext = this.yytext.substr(0, this.yytext.length - E), this.offset -= E;
            var V = this.match.split(/(?:\r\n?|\n)/g);
            this.match = this.match.substr(0, this.match.length - 1), this.matched = this.matched.substr(0, this.matched.length - 1), R.length - 1 && (this.yylineno -= R.length - 1);
            var C = this.yylloc.range;
            return this.yylloc = {
              first_line: this.yylloc.first_line,
              last_line: this.yylineno + 1,
              first_column: this.yylloc.first_column,
              last_column: R ? (R.length === V.length ? this.yylloc.first_column : 0) + V[V.length - R.length].length - R[0].length : this.yylloc.first_column - E
            }, this.options.ranges && (this.yylloc.range = [C[0], C[0] + this.yyleng - E]), this.yyleng = this.yytext.length, this;
          },
          // When called from action, caches matched text and appends it on next action
          more: function() {
            return this._more = !0, this;
          },
          // When called from action, signals the lexer that this rule fails to match the input, so the next matching rule (regex) should be tested instead.
          reject: function() {
            if (this.options.backtrack_lexer)
              this._backtrack = !0;
            else
              return this.parseError("Lexical error on line " + (this.yylineno + 1) + `. You can only invoke reject() in the lexer when the lexer is of the backtracking persuasion (options.backtrack_lexer = true).
` + this.showPosition(), {
                text: "",
                token: null,
                line: this.yylineno
              });
            return this;
          },
          // retain first n characters of the match
          less: function(b) {
            this.unput(this.match.slice(b));
          },
          // displays already matched input, i.e. for error messages
          pastInput: function() {
            var b = this.matched.substr(0, this.matched.length - this.match.length);
            return (b.length > 20 ? "..." : "") + b.substr(-20).replace(/\n/g, "");
          },
          // displays upcoming input, i.e. for error messages
          upcomingInput: function() {
            var b = this.match;
            return b.length < 20 && (b += this._input.substr(0, 20 - b.length)), (b.substr(0, 20) + (b.length > 20 ? "..." : "")).replace(/\n/g, "");
          },
          // displays the character position where the lexing error occurred, i.e. for error messages
          showPosition: function() {
            var b = this.pastInput(), E = new Array(b.length + 1).join("-");
            return b + this.upcomingInput() + `
` + E + "^";
          },
          // test the lexed token: return FALSE when not a match, otherwise return token
          test_match: function(b, E) {
            var R, V, C;
            if (this.options.backtrack_lexer && (C = {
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
            }, this.options.ranges && (C.yylloc.range = this.yylloc.range.slice(0))), V = b[0].match(/(?:\r\n?|\n).*/g), V && (this.yylineno += V.length), this.yylloc = {
              first_line: this.yylloc.last_line,
              last_line: this.yylineno + 1,
              first_column: this.yylloc.last_column,
              last_column: V ? V[V.length - 1].length - V[V.length - 1].match(/\r?\n?/)[0].length : this.yylloc.last_column + b[0].length
            }, this.yytext += b[0], this.match += b[0], this.matches = b, this.yyleng = this.yytext.length, this.options.ranges && (this.yylloc.range = [this.offset, this.offset += this.yyleng]), this._more = !1, this._backtrack = !1, this._input = this._input.slice(b[0].length), this.matched += b[0], R = this.performAction.call(this, this.yy, this, E, this.conditionStack[this.conditionStack.length - 1]), this.done && this._input && (this.done = !1), R)
              return R;
            if (this._backtrack) {
              for (var c in C)
                this[c] = C[c];
              return !1;
            }
            return !1;
          },
          // return next match in input
          next: function() {
            if (this.done)
              return this.EOF;
            this._input || (this.done = !0);
            var b, E, R, V;
            this._more || (this.yytext = "", this.match = "");
            for (var C = this._currentRules(), c = 0; c < C.length; c++)
              if (R = this._input.match(this.rules[C[c]]), R && (!E || R[0].length > E[0].length)) {
                if (E = R, V = c, this.options.backtrack_lexer) {
                  if (b = this.test_match(R, C[c]), b !== !1)
                    return b;
                  if (this._backtrack) {
                    E = !1;
                    continue;
                  } else
                    return !1;
                } else if (!this.options.flex)
                  break;
              }
            return E ? (b = this.test_match(E, C[V]), b !== !1 ? b : !1) : this._input === "" ? this.EOF : this.parseError("Lexical error on line " + (this.yylineno + 1) + `. Unrecognized text.
` + this.showPosition(), {
              text: "",
              token: null,
              line: this.yylineno
            });
          },
          // return next match that has a token
          lex: function() {
            var E = this.next();
            return E || this.lex();
          },
          // activates a new lexer condition state (pushes the new lexer condition state onto the condition stack)
          begin: function(E) {
            this.conditionStack.push(E);
          },
          // pop the previously active lexer condition state off the condition stack
          popState: function() {
            var E = this.conditionStack.length - 1;
            return E > 0 ? this.conditionStack.pop() : this.conditionStack[0];
          },
          // produce the lexer rule set which is active for the currently active lexer condition state
          _currentRules: function() {
            return this.conditionStack.length && this.conditionStack[this.conditionStack.length - 1] ? this.conditions[this.conditionStack[this.conditionStack.length - 1]].rules : this.conditions.INITIAL.rules;
          },
          // return the currently active lexer condition state; when an index argument is provided it produces the N-th previous condition state, if available
          topState: function(E) {
            return E = this.conditionStack.length - 1 - Math.abs(E || 0), E >= 0 ? this.conditionStack[E] : "INITIAL";
          },
          // alias for begin(condition)
          pushState: function(E) {
            this.begin(E);
          },
          // return the number of states currently on the stack
          stateStackSize: function() {
            return this.conditionStack.length;
          },
          options: {},
          performAction: function(E, R, V, C) {
            var c = C;
            switch (V) {
              case 0:
                break;
              case 1:
                break;
              case 2:
                return "GREATEREQUAL";
              case 3:
                return "LESSEQUAL";
              case 4:
                return "LESS";
              case 5:
                return "GREATER";
              case 6:
                return "EQUAL";
              case 7:
                return "NOTEQUAL";
              case 8:
                return "NOT";
              case 9:
                return "AND";
              case 10:
                return "OR";
              case 11:
                return 14;
              case 12:
                return 19;
              case 13:
                return 21;
              case 14:
                return 56;
              case 15:
                return 53;
              case 16:
                return 24;
              case 17:
                return 27;
              case 18:
                return this.begin("INCLUDE_PATH"), 11;
                break;
              case 19:
                return 55;
              case 20:
                return 45;
              case 21:
                return 46;
              case 22:
                return 48;
              case 23:
                return 49;
              case 24:
                return 16;
              case 25:
                return 18;
              case 26:
                return 30;
              case 27:
                return 29;
              case 28:
                return 7;
              case 29:
                return 28;
              case 30:
                break;
              case 31:
                return this.popState(), R.yytext = R.yytext.trim(), 12;
                break;
              case 32:
                this.parseError('expected include "file.crm" or include <file.crm> on its own line', { line: R.yylineno });
                break;
            }
          },
          rules: [/^(?:#[^\n\r]*)/, /^(?:\.\.\.[^\r\n]*[\n\r]+)/, /^(?:>=)/, /^(?:<=)/, /^(?:<)/, /^(?:>)/, /^(?:==)/, /^(?:!=)/, /^(?:!)/, /^(?:&&)/, /^(?:\|\|)/, /^(?:=)/, /^(?:\{)/, /^(?:\})/, /^(?:((0|[1-9][0-9]*)(\.[0-9]+)?([eE](\+|-)?[0-9]+)?))/, /^(?:fs\b)/, /^(?:if\b)/, /^(?:else\b)/, /^(?:include\b)/, /^(?:([_a-zA-Z][_a-zA-Z0-9]*))/, /^(?:\+)/, /^(?:-)/, /^(?:\*)/, /^(?:\/)/, /^(?:\()/, /^(?:\))/, /^(?:,)/, /^(?:@)/, /^(?:[\n\r]+)/, /^(?:[;]+)/, /^(?:[ \t]+)/, /^(?:[ \t]+("[^"\r\n]+"|<[^<>\r\n]+>)(?=(([ \t]*;?[ \t]*(#|[\r\n]|$)))))/, /^(?:[^\r\n]*)/],
          conditions: { INCLUDE_PATH: { rules: [31, 32], inclusive: !1 }, INITIAL: { rules: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30], inclusive: !0 } }
        };
        return nt;
      })();
      W.lexer = it;
      function rt() {
        this.yy = {};
      }
      return rt.prototype = W, W.Parser = rt, new rt();
    })();
    typeof Nt < "u" && typeof xt < "u" && (xt.parser = Ot, xt.Parser = Ot.Parser, xt.parse = function() {
      return Ot.parse.apply(Ot, arguments);
    }, xt.main = function(t) {
      t[1] || (console.log("Usage: " + t[0] + " FILE"), process.exit(1));
      var n = Nt("fs").readFileSync(Nt("path").normalize(t[1]), "utf8");
      return xt.parser.parse(n);
    }, typeof qt < "u" && Nt.main === qt && xt.main(process.argv.slice(1)));
  });

  // src/includes.js
  var on = mt((Ms, an) => {
    "use strict";
    D();
    var Wn = en(), sn = typeof ut > "u" ? null : ut, Tt = !sn && typeof process < "u" && process.versions?.node;
    function Zn({ filename: e, resolve: t, readFile: n, includePaths: r = [] }) {
      let s = Tt && Nt("fs"), a = Tt && Nt("path"), u = Tt && !t && !n;
      u && e && (e = s.existsSync(e) ? s.realpathSync(e) : a.resolve(e));
      let o = /* @__PURE__ */ new Set([e]);
      return { filename: e, local: d, search: f };
      function i(l, m) {
        if (l == null)
          return;
        if (o.has(l))
          return { file: l };
        let g = m(l);
        if (g != null) {
          if (typeof g != "string")
            throw new TypeError("readFile must return source text synchronously");
          return o.add(l), { file: l, source: g };
        }
      }
      function p(l, m) {
        let g = s.realpathSync(a.resolve(l, m));
        return i(g, () => s.readFileSync(g, "utf8"));
      }
      function d(l, m) {
        if (!l)
          throw new Error("include requires a source filename");
        if (u)
          return p(a.dirname(l), m);
        if (!t || !n)
          throw new Error("provide resolve and readFile to load includes");
        return i(t(l, m), n);
      }
      function f(l) {
        for (let m of r)
          try {
            let g = u ? p(m, l) : d(m + "/.", l);
            if (g)
              return g;
          } catch (g) {
            if (g.code !== "ENOENT" && g.code !== "ENOTDIR")
              throw g;
          }
        if (l = l.replace(/^(\.\/)+/, ""), !!/^[^/\\]+\.crm$/.test(l))
          return Tt ? p(a.join(__dirname, "..", "lib"), l) : i("<" + l + ">", () => sn?.[l]);
      }
    }
    function rn(e, t = "<input>") {
      try {
        return Wn.parse(e);
      } catch (n) {
        if (!n.hash)
          throw n;
        let { token: r, line: s, loc: a } = n.hash, u = r === "NEWLINE" ? a.last_line : s + 1, o = r === "INCLUDE" ? "include is only allowed at file scope on its own line" : n.message.replace(/^(Parse|Lexical) error on line \d+/, "$1 error");
        throw n.message = t + ":" + u + ": " + o, n;
      }
    }
    function Jn(e, t = {}) {
      let { includePaths: n = [] } = t;
      if (!Array.isArray(n) || n.some((i) => typeof i != "string" || !i.trim() || i.includes("\0")))
        throw new Error("Expected includePaths to be an array of directories");
      if (!e.stmts.some((i) => i.name === "INCLUDE"))
        return;
      let r = Zn(t), s = /* @__PURE__ */ new Set(), a = [];
      u(r.filename, e), e.stmts = a;
      function u(i, p) {
        let d = i || "<input>";
        s.add(d);
        for (let f of p.stmts) {
          if (f.name !== "INCLUDE") {
            a.push(f);
            continue;
          }
          let l = o(i, f);
          l.source !== void 0 && u(l.file, rn(l.source, l.file));
        }
        s.delete(d);
      }
      function o(i, { path: p, local: d, line: f }) {
        try {
          let l = d ? r.local(i, p) : r.search(p);
          if (!l)
            throw new Error("Source file not found");
          if (s.has(l.file))
            throw new Error("Circular include: " + [...s, l.file].join(" -> "));
          return l;
        } catch (l) {
          let m = d ? '"' + p + '"' : "<" + p + ">";
          throw new Error((i || "<input>") + ":" + f + ": include " + m + ": " + l.message);
        }
      }
    }
    an.exports = { parseSource: rn, expandIncludes: Jn };
  });

  // src/bindings.js
  var Ft = mt((Os, fn) => {
    "use strict";
    D();
    var cn = /* @__PURE__ */ new Map([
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
    ]), ln = /^[a-zA-Z_]\w*$/, $n = /^(::)?[a-zA-Z_]\w*(::[a-zA-Z_]\w*)*$/, Xt = /^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/;
    function Bt(e) {
      return e === "min" || e === "max" ? "f" + e : e;
    }
    var un = {
      C: { symbol: ln, header: "math.h", math: (e) => e === "abs" ? "fabsf" : Bt(e) + "f" },
      cpp: { symbol: $n, header: "cmath", math: (e) => "std::" + Bt(e) },
      d: { symbol: Xt, math: (e) => "std.math." + Bt(e) },
      js: { symbol: Xt, math: (e) => "Math." + e },
      MATLAB: { symbol: Xt, math: (e) => e === "pow" ? "power" : e }
    };
    function te(e, t, n) {
      let { symbol: r, header: s } = un[e];
      if (!t || typeof t != "object" || Array.isArray(t))
        throw new Error("Expected bindings to be an object");
      for (let [a, u] of Object.entries(t))
        if (!ln.test(a) || typeof u != "string" || !r.test(u))
          throw new Error("Invalid function binding: " + a + "=" + u);
      if (!Array.isArray(n) || n.some((a) => typeof a != "string" || !a.trim() || /[<>"\r\n\0]/.test(a)))
        throw new Error("Invalid header list");
      if (n.length && !s)
        throw new Error("Headers require a C or C++ target");
    }
    function ne(e, t, { bindings: n = {}, headers: r = [] } = {}) {
      te(e, n, r);
      let { math: s, header: a } = un[e], u = /* @__PURE__ */ new Map(), o = !1;
      for (let { op: i, name: p } of t)
        i !== "EXTERNAL_FUNC_CALL" || u.has(p) || (Object.hasOwn(n, p) ? u.set(p, n[p]) : cn.has(p) ? (u.set(p, s(p)), o = !0) : u.set(p, p));
      return o && a && (r = [a, ...r]), { symbols: u, headers: [...new Set(r)], math: o };
    }
    fn.exports = { arity: cn, resolve: ne };
  });

  // src/semantics.js
  var hn = mt((dn) => {
    "use strict";
    D();
    var { arity: ee } = Ft(), Ct = class {
      constructor(t, n) {
        this.id = t, this.elements = Object.create(n?.elements || null);
      }
      local(t) {
        if (Object.hasOwn(this.elements, t))
          return this.elements[t];
      }
      add(t, n) {
        t !== "_" && (this.local(t) && at("ID assigned twice: " + t), this.elements[t] = n);
      }
      toString() {
        let t = this.id + `: [
`;
        for (let [n, r] of Object.entries(this.elements)) {
          t += "	" + n + `: [
`;
          for (let [s, a] of Object.entries(r))
            t += "		" + s + ":	" + a + `
`;
          t += `	]
`;
        }
        return t + `]
`;
      }
    };
    function se(e, t = {}) {
      let n = new Ct("_reserved_");
      n.add("delay1", { kind: "builtin", inputsN: 1, outputsN: 1 });
      let r = new Ct("_program_", n), s = [n, r];
      return u(r, e.stmts), s;
      function a(i, p) {
        let d = new Ct(p.id.val, i);
        s.push(d);
        for (let f of p.inputs)
          d.add(f.val, { kind: "port_in", used: !1 });
        for (let f of p.outputs)
          d.add(f.val, { kind: "port_out", used: !0 });
        u(d, p.body);
      }
      function u(i, p) {
        for (let d of p)
          o(i, d);
        for (let d of p)
          switch (d.name) {
            case "ASSIGNMENT":
              for (let f of d.outputs)
                f.init && re(i, f.val);
              Gt(i, d.expr, t, d.outputs.length);
              break;
            case "IF_THEN_ELSE":
              Gt(i, d.condition, t), a(i, d.if), a(i, d.else);
              break;
            case "BLOCK_DEF":
            case "ANONYM_BLOCK_DEF":
              a(i, d);
              break;
          }
        for (let [d, f] of Object.entries(i.elements))
          f.kind === "port_out" && !f.assigned && at("Output port not assigned: " + d), f.used === !1 && pn(f.kind + " " + d + " not used");
      }
      function o(i, p) {
        let d = i === r;
        if (p.name !== "ASSIGNMENT" && (p.outputs.some((f) => f.init) && at("Cannot use '@' in block definitions"), p.outputs.some((f) => f.val === "_") && at("Cannot use '_' in block definitions")), p.name === "BLOCK_DEF") {
          let f = p.id.val;
          n.local(f) && at(f + " is a reserved keyword"), p.inputs.some((l) => l.name !== "ID") && at("Invalid arguments in block definition. Use only IDs"), i.add(f, {
            kind: "block",
            inputsN: p.inputs.length,
            outputsN: p.outputs.length,
            used: d
            // Any top-level block can be the entry point.
          });
          return;
        }
        for (let f of p.outputs) {
          if (f.init) {
            d && at("Cannot use '@' in constant definitions");
            continue;
          }
          let l = f.val;
          n.local(l) && at(l + " is a reserved keyword");
          let m = i.local(l);
          m?.kind === "port_in" && at("Input ports cannot be assigned: " + l), m?.kind === "port_out" ? (m.assigned && at("Output ports can be assigned only once: " + l), m.assigned = !0) : i.add(l, { kind: d ? "const" : "var", used: !1 });
        }
      }
    }
    function re(e, t) {
      let n = e.local(t);
      n || at("Cannot set initial value of undefined: " + t), n.kind === "block" && at("Cannot set initial value of a block: " + t), n.kind === "port_in" && at("Cannot set initial value of input ports: " + t), n.hasInit && at("Cannot set initial value of variables more than once: " + t), n.hasInit = !0;
    }
    function Gt(e, t, n, r = 1) {
      if (t.name === "CALL_EXPR")
        ae(e, t, n, r);
      else if (r !== 1)
        at("Expression has one output but assignment expects " + r);
      else if (t.name === "ID") {
        let s = e.elements[t.val];
        s || at("ID not found: " + t.val + `. Scope:
` + e), (s.kind === "block" || s.kind === "builtin") && at("Unexpected identifier in expression: " + t.val), s.used = !0;
      }
      for (let s of t.args || [])
        Gt(e, s, n);
    }
    function ae(e, t, n, r) {
      let s = t.id.val, a = e.elements[s], u = a ? a.inputsN : ee.get(s);
      a ? (a.kind !== "block" && a.kind !== "builtin" && at(s + " is not callable"), a.outputsN !== r && at(s + " requires " + a.outputsN + " outputs while " + r + " were provided"), a.used = !0, t.kind = a.kind === "builtin" ? "DELAY1_EXPR" : "BLOCK_CALL") : (r !== 1 && at("External function " + s + " has one output but assignment expects " + r), u === void 0 && !Object.hasOwn(n, s) && pn("Using unknown external function " + s), t.kind = "FUNC_CALL"), u !== void 0 && u !== t.args.length && at(s + " requires " + u + (u === 1 ? " input" : " inputs") + ", got " + t.args.length);
    }
    function pn(e) {
      console.warn("***Warning*** ", e);
    }
    function at(e) {
      throw new Error("***Error*** " + e);
    }
    dn.validate = se;
  });

  // src/program.js
  var _n = mt((js, mn) => {
    "use strict";
    D();
    function oe(e) {
      let t = [], n = 0, r = 0;
      function s(o, i) {
        let p = { id: t.length, name: o, parent: i, inputs: [], outputs: [], nodes: [] };
        return t.push(p), p;
      }
      function a(o, i, p) {
        let d = Object.create(p);
        function f(v, A, S = 1) {
          let L = Array.from({ length: S }, () => r++), w = { id: n++, op: v, inputs: [], outputs: L, ...A };
          return o.nodes.push(w), w;
        }
        function l(v) {
          let A = f("VAR", { name: v });
          return d[v] = A, A.outputs[0];
        }
        p || (d.fs = f("SAMPLERATE", { name: "fs" })), o.inputs = i.inputs.map((v) => l(v.val));
        for (let v of i.body)
          if (v.name === "BLOCK_DEF")
            d[v.id.val] = s(v.id.val, o.id);
          else
            for (let A of v.outputs)
              !A.init && A.val !== "_" && l(A.val);
        o.outputs = i.outputs.map((v) => d[v.val].outputs[0]);
        function m(v) {
          let A = s("", o.id);
          return a(A, v, d), A.id;
        }
        function g(v) {
          return y(v).outputs[0];
        }
        function y(v, A = 1) {
          if (v.name === "ID" || v.name === "SAMPLERATE")
            return d[v.val];
          if (v.name === "NUMBER") {
            if (!Number.isFinite(v.val))
              throw new Error("Invalid number: " + v.val);
            return f("NUMBER", { value: v.val });
          }
          if (v.kind === "BLOCK_CALL") {
            let L = f("BLOCK_CALL", { definition: d[v.id.val].id }, A);
            return L.inputs = v.args.map(g), L;
          }
          let S = v.args.map(g);
          return v.kind === "FUNC_CALL" ? f("EXTERNAL_FUNC_CALL", { name: v.id.val, inputs: S }) : f(v.kind || v.name, { inputs: S });
        }
        for (let v of i.body) {
          if (v.name === "BLOCK_DEF") {
            a(d[v.id.val], v, d);
            continue;
          }
          let A = v.outputs.length, S;
          v.name === "ASSIGNMENT" ? S = y(v.expr, A) : v.name === "IF_THEN_ELSE" ? S = f("IF_THEN_ELSE", {
            inputs: [g(v.condition)],
            branches: [m(v.if), m(v.else)]
          }, A) : S = f("BLOCK_CALL", { definition: m(v) }, A);
          for (let [L, w] of v.outputs.entries()) {
            if (w.val === "_")
              continue;
            let x = d[w.val];
            w.init ? x.initial = S.outputs[L] : x.inputs.push(S.outputs[L]);
          }
        }
      }
      let u = s("", null);
      return a(u, { inputs: [], outputs: [], body: e.stmts }, null), { definitions: t };
    }
    function ie({ definitions: e }, t) {
      let n = e.filter((l) => l.parent === 0), r = n.find((l) => l.name === t);
      if (!r)
        throw new Error("Undefined initial block: " + t + ". Available blocks: " + n.map((l) => l.name));
      let s = [], a = [], u = /* @__PURE__ */ new Set(), o = [{ definition: 0 }, { definition: r.id }];
      function i(l, m, g) {
        let y = e[o[l].definition];
        if (u.has(y.id))
          throw new Error("Recursive block expansion: " + y.name);
        u.add(y.id);
        function v(w, x, M = g) {
          let T = o.length;
          return o.push({ definition: x, parent: l, call: w.id }), i(T, Object.create(m), M);
        }
        function A(w) {
          if (w.op === "BLOCK_CALL")
            return v(w, w.definition);
          let x = {
            id: s.length,
            op: w.op,
            instance: l,
            origin: w.id,
            inputs: [],
            outputs: []
          };
          s.push(x);
          for (let M = 0; M < w.outputs.length; M++)
            x.outputs.push(a.length), a.push(x);
          if (w.name !== void 0 && (x.name = w.name), w.value !== void 0 && (x.value = w.value), g.length && (x.guards = g), w.branches)
            for (let [M, T] of w.branches.entries()) {
              let q = v(w, T, [...g, [x.id, M]]);
              x.inputs.push(...q.outputs);
            }
          return x;
        }
        let S = y.nodes.map((w) => {
          let x = A(w);
          for (let [M, T] of w.outputs.entries())
            m[T] = x.outputs[M];
          return { node: w, copy: x };
        }), L = (w) => m[w];
        for (let { node: w, copy: x } of S) {
          let M = w.inputs.map(L);
          if (w.op === "BLOCK_CALL") {
            for (let [T, q] of x.inputs.entries())
              a[q].inputs = [M[T]];
            continue;
          }
          x.inputs.unshift(...M), w.initial !== void 0 && (x.initial = L(w.initial));
        }
        return u.delete(y.id), {
          inputs: y.inputs.map(L),
          outputs: y.outputs.map(L)
        };
      }
      let p = /* @__PURE__ */ Object.create(null);
      i(0, p, []);
      let { inputs: d, outputs: f } = i(1, Object.create(p), []);
      for (let l of s)
        l.guards && (l.guards = l.guards.map(([m, g]) => [s[m].inputs[0], g]));
      return { name: t, inputs: d, outputs: f, nodes: s, instances: o };
    }
    mn.exports = { build: oe, flatten: ie };
  });

  // src/graph.js
  var Rt = mt((Ds, vn) => {
    "use strict";
    D();
    function Vt(e) {
      let t = [];
      for (let n of e.nodes)
        for (let r of n.outputs)
          t[r] = n;
      return t;
    }
    function Ut(e) {
      return e.guards?.length ? e.inputs.concat(e.guards.map(([t]) => t)) : e.inputs;
    }
    function ce(e) {
      return e.resetCall === void 0 ? e.inputs : Ut(e);
    }
    function le(e) {
      let t = [];
      for (let n of e.nodes)
        for (let r of Ut(n))
          (t[r] ??= []).push(n);
      return t;
    }
    function ue(e) {
      let t = [], n = /* @__PURE__ */ new Map(), r = (s) => t[s] ?? s;
      for (let s of e) {
        let { op: a, inputs: u, outputs: [o] } = s;
        if (a === "VAR") {
          u.length && (t[o] = r(u[0]));
          continue;
        }
        if (a === "DELAY1_EXPR" || a === "IF_THEN_ELSE" || s.resetCall !== void 0)
          continue;
        let i = a === "EXTERNAL_FUNC_CALL" ? s.name : s.value, p = [a, i, ...u.map(r)].join(":");
        n.has(p) || n.set(p, o), t[o] = n.get(p);
      }
      return r;
    }
    function gn(e, t) {
      let n = 0;
      for (; n < e.length && n < t.length && e[n][0] === t[n][0] && e[n][1] === t[n][1]; )
        n++;
      return n;
    }
    function fe(e, t, n, r) {
      for (let s of Object.keys(n))
        if (!t.has(s))
          throw new Error("Unknown input for initial value: " + s);
      for (let [s, a] of t) {
        let u = Object.hasOwn(n, s) ? n[s] : 0, o = typeof u == "string" && u.trim() ? Number(u) : u;
        if (!Number.isFinite(o))
          throw new Error("Invalid initial value for " + s + ": " + u);
        if (Object.is(o, -0)) {
          let i = r.signal++;
          e.nodes.push({ id: r.node++, op: "NUMBER", inputs: [], outputs: [i], value: 0 }), a.op = "UMINUS_EXPR", a.inputs = [i];
        } else
          a.op = "NUMBER", a.value = o;
      }
    }
    function pe(e, { controls: t = [], initial: n = {} } = {}) {
      if (!Array.isArray(t))
        throw new TypeError("Expected controls to be an array of input names");
      if (!n || typeof n != "object" || Array.isArray(n))
        throw new TypeError("Expected initial to be an object of input values");
      let r = { ...e, nodes: [] }, s = { ...e, inputs: [], outputs: [], nodes: [] }, a = /* @__PURE__ */ new Map(), u = { node: 0, signal: 0 };
      for (let f of e.nodes) {
        u.node = Math.max(u.node, f.id + 1);
        for (let l of f.outputs)
          u.signal = Math.max(u.signal, l + 1);
      }
      for (let { initial: f, ...l } of e.nodes) {
        l.op === "EXTERNAL_FUNC_CALL" && !l.inputs.length && (l.resetCall = l.id), l.op === "DELAY1_EXPR" && a.set(l.outputs[0], l.inputs[0]);
        for (let m of de(l, u))
          r.nodes.push(m), s.nodes.push(f === void 0 ? { ...m } : { ...m, inputs: [f] });
      }
      let o = Vt(s), i = new Map(e.inputs.map((f) => [o[f].name, o[f]]));
      for (let f of t) {
        let l = i.get(f);
        if (!l)
          throw new Error("Unknown control input: " + f);
        let m = l.outputs[0];
        if (a.has(m))
          throw new Error("Duplicate control: " + f);
        a.set(m, m);
      }
      fe(s, i, n, u), me(r.nodes, u);
      let p = Qt(r), d = p.nodes.flatMap((f) => f.outputs).filter((f) => a.has(f));
      return s.outputs = d.map((f) => a.get(f)), he(s), { process: p, init: Qt(s), state: d };
    }
    function de(e, t) {
      let n = e.outputs.length;
      if (n === 1)
        return [e];
      let [r, ...s] = e.inputs;
      return e.outputs.map((a, u) => {
        let o = [r, s[u], s[n + u]];
        return { ...e, id: u ? t.node++ : e.id, inputs: o, outputs: [a] };
      });
    }
    function he(e) {
      let t = Vt(e), n = /* @__PURE__ */ new Map();
      for (let r of e.outputs) {
        let s = t[r];
        if (!s.guards?.length)
          continue;
        let a = /* @__PURE__ */ new Set([s]);
        for (let u of a) {
          let o = u.guards || [], i = gn(o, s.guards);
          if (!(i <= (n.get(u) || 0))) {
            n.set(u, i);
            for (let p of u.inputs)
              a.add(t[p]);
          }
        }
      }
      for (let [r, s] of n)
        r.guards = r.guards.slice(s);
    }
    function me(e, t) {
      for (let n of e) {
        if (n.op !== "DELAY1_EXPR" || !n.guards?.length)
          continue;
        let r = n.outputs[0], s = n.inputs[0];
        for (let a = n.guards.length - 1; a >= 0; a--) {
          let [u, o] = n.guards[a], i = o === 0 ? [u, s, r] : [u, r, s];
          s = t.signal++;
          let p = { id: t.node++, op: "IF_THEN_ELSE", inputs: i, outputs: [s] };
          a && (p.guards = n.guards.slice(0, a)), e.push(p);
        }
        delete n.guards, n.inputs = [s];
      }
    }
    function Qt(e, t = []) {
      let n = Vt(e), r = new Set(e.outputs.concat(e.inputs, t));
      for (let a of r)
        for (let u of Ut(n[a]))
          r.add(u);
      let s = e.nodes.filter((a) => r.has(a.outputs[0]));
      return { ...e, nodes: s };
    }
    vn.exports = { prepare: pe, producers: Vt, consumers: le, reads: Ut, operands: ce, valueNumbers: ue, commonPrefix: gn, prune: Qt };
  });

  // src/scheduler.js
  var bn = mt((Xs, yn) => {
    "use strict";
    D();
    var { producers: _e, operands: ge } = Rt();
    function ve(e, t) {
      let n = _e(e), r = [], s = /* @__PURE__ */ new Map(), a = [];
      for (let u of e.nodes) {
        let o = /* @__PURE__ */ new Set();
        for (let i of ge(u))
          (t === "init" || n[i].op !== "DELAY1_EXPR") && o.add(n[i]);
        if (!o.size) {
          a.push(u);
          continue;
        }
        s.set(u, o);
        for (let i of o)
          (r[i.id] ??= []).push(u);
      }
      for (let u of a)
        for (let o of r[u.id] || []) {
          let i = s.get(o);
          i.delete(u), i.size || (s.delete(o), a.push(o));
        }
      return { order: a, pending: s, source: n, dependents: r };
    }
    yn.exports = { topological: ve };
  });

  // src/feedback.js
  var wn = mt((Fs, En) => {
    "use strict";
    D();
    var { prune: ye, valueNumbers: be } = Rt(), { topological: Ee } = bn();
    function we(e, t, n) {
      for (; ; ) {
        let { order: r, pending: s, source: a, dependents: u } = Ee(e, t);
        if (!s.size)
          return { graph: e, order: r };
        let o = ke(s), i = xe(s, u, o[0]), p = Se(e, i, a, r);
        if (!p) {
          let d = t === "init" ? "init scheduling" : "scheduling", f = o.map((l) => l.name || l.op);
          throw new Error("Found loop in " + d + ": " + f.join(" -> "));
        }
        e = ye(p, n);
      }
    }
    function ke(e) {
      let t = /* @__PURE__ */ new Set(), n = e.keys().next().value;
      for (; !t.has(n); )
        t.add(n), n = e.get(n).values().next().value;
      let r = [...t, n];
      return r.slice(r.indexOf(n));
    }
    function xe(e, t, n) {
      let r = /* @__PURE__ */ new Set([n]);
      for (let a of r)
        for (let u of e.get(a))
          r.add(u);
      let s = /* @__PURE__ */ new Set([n]);
      for (let a of s)
        for (let u of t[a.id] || [])
          r.has(u) && s.add(u);
      return s;
    }
    function Re(e) {
      let t = be(e), n = [];
      function r(s) {
        let a = t(s);
        return n[a] || { key: a, inverted: !1 };
      }
      for (let s of e) {
        if (s.op !== "NOT_EXPR")
          continue;
        let { key: a, inverted: u } = r(s.inputs[0]);
        n[t(s.outputs[0])] = { key: a, inverted: !u };
      }
      return r;
    }
    function Ae(e, t, n, r) {
      let s = /* @__PURE__ */ new Map(), a;
      for (let u of e) {
        if (u.op !== "IF_THEN_ELSE" || (u.guards?.length || 0) !== r)
          continue;
        let [o, i, p] = u.inputs;
        if (e.has(t[o]))
          continue;
        a ??= o;
        let { key: d, inverted: f } = n(o), l = s.get(d) || [!1, !1];
        if (e.has(t[i]) || (l[f ? 1 : 0] = !0), e.has(t[p]) || (l[f ? 0 : 1] = !0), l[0] && l[1])
          return o;
        s.set(d, l);
      }
      return a;
    }
    function Se(e, t, n, r) {
      let s = 1 / 0;
      for (let y of t)
        s = Math.min(s, y.guards?.length || 0);
      let a = Re(r), u = Ae(t, n, a, s);
      if (u === void 0)
        return;
      let o = a(u), i = (y) => a(y).key === o.key, p = (y, v) => a(y).inverted === o.inverted ? v : 1 - v, d = n.length, f = 0, l = [];
      for (let y of e.nodes)
        f = Math.max(f, y.id + 1), t.has(y) || l.push(y);
      function m(y) {
        let v = /* @__PURE__ */ new Map();
        for (let S of t)
          v.set(S.outputs[0], d++);
        let A = (S) => v.get(S) ?? S;
        for (let S of t) {
          let { op: L, inputs: w, guards: x = [] } = S, M = x.slice(0, s);
          M.push([u, y]);
          for (let [T, q] of x.slice(s))
            i(T) || M.push([A(T), q]);
          if (L === "IF_THEN_ELSE" && i(w[0])) {
            let T = p(w[0], y);
            w = [w[1 + T]], L = "VAR";
          }
          l.push({
            ...S,
            id: f++,
            op: L,
            guards: M,
            inputs: w.map(A),
            outputs: S.outputs.map(A)
          });
        }
        return v;
      }
      let g = [m(0), m(1)];
      for (let y of t) {
        if (y.op === "VAR") {
          l.push(y);
          continue;
        }
        let v = y.outputs[0], A = y.guards?.slice(s).find(([L]) => i(L)), S = { ...y, op: "IF_THEN_ELSE", inputs: [u, g[0].get(v), g[1].get(v)] };
        delete S.resetCall, A && (S.op = "VAR", S.inputs = [g[p(...A)].get(v)]), l.push(S);
      }
      return { ...e, nodes: l };
    }
    En.exports = { resolveFeedback: we };
  });

  // src/reconstruct.js
  var xn = mt((Qs, kn) => {
    "use strict";
    D();
    var { reads: Ne, producers: Le } = Rt();
    function Pe(e, t, n) {
      let r = e.filter((o) => !o.guards?.length).reverse(), s = [], a = [], u = [];
      for (; r.length; ) {
        let o = r.pop();
        if (a[o.id])
          continue;
        if (s[o.id]) {
          u.push(o), a[o.id] = !0;
          continue;
        }
        s[o.id] = !0, r.push(o);
        let i = t[o.id];
        for (let p = i.length - 1; p >= 0; p--)
          r.push(n[i[p]]);
      }
      if (u.length !== e.length)
        throw new Error("Unreachable branch during reconstruction");
      return u;
    }
    function Ie(e, t) {
      let n = Le(e), r = [];
      for (let o of e.nodes) {
        let i = Ne(o);
        r[o.id] = t === "init" ? i : i.filter((p) => n[p].op !== "DELAY1_EXPR");
      }
      let s = [], a = /* @__PURE__ */ new Map(), u = [];
      for (let o of Pe(e.nodes, r, n)) {
        let i = o.outputs[0], p = [e.rates[i]];
        for (let [m] of o.guards || [])
          p.push(m);
        o.op === "IF_THEN_ELSE" && p.push(o.inputs[0]);
        let d = p.join("."), f = 0;
        for (let m of r[o.id]) {
          if (u[m] === void 0)
            throw new Error("Undefined signal during branch reconstruction: " + m);
          f = Math.max(f, u[m]);
        }
        let l = a.get(d);
        (l === void 0 || l < f) && (l = s.length, s.push([]), a.set(d, l)), s[l].push(o), u[i] = l;
      }
      return s.flat();
    }
    kn.exports = { reconstruct: Ie };
  });

  // src/rates.js
  var Ht = mt((Ks, Sn) => {
    "use strict";
    D();
    var { producers: Rn, consumers: Me, reads: An } = Rt(), Lt = { constant: 0, sampleRate: 1, control: 2, audio: 3 };
    function jt(e, t, n = "constant") {
      for (let r of t)
        Lt[e[r]] > Lt[n] && (n = e[r]);
      return n;
    }
    function Ce(e, t) {
      let n = Rn(e), r = {};
      for (let s of e.inputs)
        r[s] = "audio";
      for (let s of t)
        r[s] = n[s].op === "DELAY1_EXPR" ? "audio" : "control";
      for (let s of e.nodes) {
        let { op: a, inputs: u, outputs: o } = s, i = o[0];
        if (r[i] === void 0)
          switch (a) {
            case "SAMPLERATE":
              r[i] = "sampleRate";
              break;
            case "EXTERNAL_FUNC_CALL":
              r[i] = u.length ? jt(r, u, "sampleRate") : jt(r, An(s), "control");
              break;
            case "IF_THEN_ELSE":
              r[i] = jt(r, u, "sampleRate");
              break;
            default:
              r[i] = jt(r, u);
          }
      }
      return r;
    }
    function Oe(e) {
      let t = Rn(e), n = Me(e), r = {};
      for (let s of e.inputs) {
        if (e.rates[s] !== "control")
          continue;
        let a = /* @__PURE__ */ new Set([t[s]]);
        for (let u of a) {
          (r[u.id] ??= []).push(t[s].name);
          for (let o of u.outputs)
            for (let i of n[o] || [])
              a.add(i);
        }
      }
      return r;
    }
    function Te(e) {
      let { rates: t } = e, n = e.nodes.map((r) => {
        if (!r.guards?.length)
          return r;
        let s = t[r.outputs[0]], a = r.guards.filter(([u]) => s !== "constant" && Lt[t[u]] <= Lt[s]);
        return a.length === r.guards.length ? r : { ...r, guards: a };
      });
      return { ...e, nodes: n };
    }
    function Ve({ nodes: e, rates: t }) {
      let n = /* @__PURE__ */ new Set();
      for (let r of e) {
        let s = t[r.outputs[0]];
        for (let a of An(r))
          Lt[t[a]] < Lt[s] && n.add(a);
      }
      return n;
    }
    Sn.exports = { updateRates: Ce, controlDependencies: Oe, cachedOutputs: Ve, rateGuards: Te, rank: Lt };
  });

  // src/optimize.js
  var In = mt((Ws, Pn) => {
    "use strict";
    D();
    var { producers: Nn, valueNumbers: Ue, commonPrefix: je, prune: ze } = Rt(), zt = ["foldConstants", "simplifyAlgebra", "copyPropagation", "constantBranches", "cse", "sink"];
    function De(e = {}) {
      if (typeof e == "boolean" && (e = e ? zt : []), !e || typeof e != "object")
        throw new Error("Expected optimizations to be a boolean, a list or an object");
      let t = Array.isArray(e), n = Object.fromEntries(zt.map((s) => [s, !t])), r = t ? e.map((s) => [s, !0]) : Object.entries(e);
      for (let [s, a] of r) {
        if (!zt.includes(s))
          throw new Error("Unknown optimization: " + s);
        if (typeof a != "boolean")
          throw new Error("Expected a boolean for optimization: " + s);
        n[s] = a;
      }
      return n;
    }
    var qe = {
      UMINUS_EXPR: (e) => -e,
      PLUS_EXPR: (e, t) => e + t,
      MINUS_EXPR: (e, t) => e - t,
      TIMES_EXPR: (e, t) => e * t,
      DIV_EXPR: (e, t) => e / t,
      EQUAL_EXPR: (e, t) => +(e === t),
      NOTEQUAL_EXPR: (e, t) => +(e !== t),
      LESS_EXPR: (e, t) => +(e < t),
      LESSEQUAL_EXPR: (e, t) => +(e <= t),
      GREATER_EXPR: (e, t) => +(e > t),
      GREATEREQUAL_EXPR: (e, t) => +(e >= t),
      NOT_EXPR: (e) => +!e,
      AND_EXPR: (e, t) => +!!(e && t),
      OR_EXPR: (e, t) => +!!(e || t)
    };
    function Xe(e, t) {
      let n = qe[e];
      if (!n || !t.every(Number.isFinite))
        return;
      let r = n(...t), s = Math.fround(r);
      if (!Number.isFinite(s) || Object.is(r, -0))
        return;
      let a = n(...t.map(Math.fround));
      if (Object.is(s, Math.fround(a)))
        return r;
    }
    function Be(e, [t, n], r, s) {
      if (e === "UMINUS_EXPR")
        return s[t];
      if (e === "TIMES_EXPR" && r[t] === 1)
        return n;
      if ((e === "TIMES_EXPR" || e === "DIV_EXPR") && r[n] === 1 || e === "MINUS_EXPR" && Object.is(r[n], 0))
        return t;
    }
    function Fe(e) {
      return e !== void 0 && !!e == !!Math.fround(e);
    }
    function Ge(e, t, n) {
      let r = Nn(e), s = new Set(e.outputs), a = [], u = [], o = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), p = /* @__PURE__ */ new Set(), d = (f) => o.get(f) ?? f;
      for (let f of e.nodes) {
        let { op: l } = f, m = f.outputs[0];
        if (l === "NUMBER") {
          a[m] = f.value;
          continue;
        }
        if (!f.inputs.length)
          continue;
        let g = d(f.inputs[0]);
        if (l === "VAR") {
          a[m] = a[g], u[m] = u[g], t.copyPropagation && r[g].op === "VAR" && !s.has(m) && o.set(m, g);
          continue;
        }
        if (l === "IF_THEN_ELSE") {
          let A = a[g];
          if (t.constantBranches && Fe(A)) {
            let S = A ? 0 : 1;
            o.set(m, d(f.inputs[1 + S])), p.add(f.inputs[0]);
          }
          continue;
        }
        let y = f.inputs.map(d);
        if (t.simplifyAlgebra) {
          l === "UMINUS_EXPR" && (u[m] = g);
          let A = Be(l, y, a, u);
          if (A !== void 0) {
            o.set(m, A);
            continue;
          }
        }
        if (!t.foldConstants)
          continue;
        let v = Xe(l, y.map((A) => a[A]));
        v !== void 0 && (a[m] = v, i.set(f.id, v));
      }
      return Ln(e, n, { replacements: o, folded: i, removed: p });
    }
    function Qe(e, t) {
      let n = Ue(e.nodes), r = new Set(e.outputs), s = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map();
      for (let u of e.nodes) {
        let o = u.outputs[0];
        if (u.op === "VAR" && (!u.inputs.length || r.has(o)))
          continue;
        let i = [u.guards?.join("."), e.rates[o], u.op, n(o)].join(":");
        s.has(i) ? a.set(o, s.get(i)) : s.set(i, o);
      }
      return Ln(e, t, { replacements: a });
    }
    function Ln(e, t, { replacements: n, folded: r, removed: s }) {
      if (!n.size && !r?.size)
        return e;
      let a = (o) => n.get(o) ?? o, u = e.nodes.map((o) => {
        if (r?.has(o.id) ? o = { ...o, op: "NUMBER", inputs: [], value: r.get(o.id) } : o.inputs.some((i) => n.has(i)) && (o = { ...o, inputs: o.inputs.map(a) }), o.guards?.length) {
          let i = o.guards.filter(([p]) => !s?.has(p)).map(([p, d]) => [a(p), d]);
          o = { ...o, guards: i };
        }
        return o;
      });
      return ze({ ...e, nodes: u, outputs: e.outputs.map(a) }, t);
    }
    function He(e) {
      let t = Nn(e), n = [], r = /* @__PURE__ */ new Map();
      for (let o of e.outputs)
        n[o] = [];
      function s([o, i]) {
        for (; t[o].op === "NOT_EXPR"; )
          o = t[o].inputs[0], i = 1 - i;
        return [o, i];
      }
      function a(o, i) {
        let p = je(o, i);
        if (p === o.length)
          return o;
        if (p === i.length)
          return i;
        let d = [/* @__PURE__ */ new Set(), /* @__PURE__ */ new Set()];
        for (let l of i) {
          let [m, g] = s(l);
          d[g].add(m);
        }
        let f = [];
        for (let l = 0; l < o.length; l++) {
          let [m, g] = s(o[l]);
          d[g].delete(m) && f.push(l < p ? o[l] : [m, g]);
        }
        return f;
      }
      function u(o, i) {
        n[o] = n[o] ? a(n[o], i) : i;
      }
      for (let o = e.nodes.length - 1; o >= 0; o--) {
        let i = e.nodes[o], { op: p, inputs: d, outputs: [f] } = i, l = e.rates[f] === "audio" && d.length && p !== "DELAY1_EXPR", m = (l ? n[f] : i.guards) || [];
        if (l && (m.length || i.guards?.length) && r.set(i, { ...i, guards: m }), p === "IF_THEN_ELSE") {
          let [g, y, v] = d;
          u(g, m), u(y, [...m, [g, 0]]), u(v, [...m, [g, 1]]);
        } else
          for (let g of d)
            u(g, m);
        i.resetCall !== void 0 && m.forEach(([g], y) => u(g, m.slice(0, y)));
      }
      return r.size ? { ...e, nodes: e.nodes.map((o) => r.get(o) || o) } : e;
    }
    Pn.exports = { passes: zt, enabledPasses: De, simplify: Ge, eliminateCommonExpressions: Qe, sink: He };
  });

  // src/identifiers.js
  var Tn = mt((On) => {
    "use strict";
    D();
    var Kt = `auto break case char const continue default do double else enum extern float
	for goto if inline int long register return short signed sizeof static struct
	switch typedef union unsigned void volatile while`.split(/\s+/), Cn = ["restrict", "_Bool", "_Complex", "_Imaginary"], Yt = `alignas alignof and and_eq asm bitand bitor bool catch char8_t char16_t char32_t
	class compl concept consteval constexpr constinit const_cast co_await co_return co_yield
	decltype delete dynamic_cast explicit export false friend mutable namespace new noexcept
	not not_eq nullptr operator or or_eq private protected public reinterpret_cast requires
	static_assert static_cast template this thread_local throw true try typeid typename using
	virtual wchar_t xor xor_eq`.split(/\s+/), Ke = `arguments await break case catch class const continue debugger default delete
	do else enum eval export extends false finally for function if implements import in
	instanceof interface let new null package private protected public return static super
	switch this throw true try typeof var void while with yield`.split(/\s+/), Ye = `abstract alias align asm assert auto body bool break byte case cast catch
	cdouble cent cfloat char class const continue creal dchar debug default delegate delete
	deprecated do double else enum export extern false final finally float for foreach
	foreach_reverse function goto idouble if ifloat immutable import in inout int interface
	invariant ireal is lazy long macro mixin module new nothrow null out override package
	pragma private protected public pure real ref return scope shared short static struct
	super switch synchronized template this throw true try typeid typeof ubyte ucent uint
	ulong union unittest ushort version void wchar while with`.split(/\s+/), We = `break case catch classdef continue else elseif end for function global
	if otherwise parfor persistent return spmd switch try while`.split(/\s+/), Dt = ["reset", "setSampleRate", "process"], Mn = [...Dt, "init", "__proto__"], Ze = [...Kt, ...Cn, ...Yt], Je = {
      C: { keywords: [...Kt, ...Cn], reserved: [...Yt, "memcmp"], fields: Ze },
      cpp: { keywords: [...Kt, ...Yt], reserved: Dt },
      d: { keywords: Ye, reserved: Dt },
      js: {
        keywords: Ke,
        reserved: [
          ...Mn,
          "Map",
          "Object",
          "Number",
          "Plugin",
          "PluginProcessor",
          "AudioWorkletProcessor",
          "registerProcessor"
        ],
        fields: Mn
      },
      MATLAB: { keywords: We, reserved: ["length", "zeros"] }
    };
    function $e(e, t, n, r) {
      let { keywords: s, reserved: a, fields: u } = Je[e];
      if (e !== "js" && s.includes(t) || e === "MATLAB" && t.startsWith("_"))
        throw new Error("Invalid " + e + " block name: " + t);
      let o = e === "cpp" || e === "d" ? n.flatMap((l) => ["get" + l, "set" + l]) : [];
      if (o.includes("setSampleRate"))
        throw new Error(e + " reserves the control name SampleRate for setSampleRate()");
      if (e === "cpp" && (Dt.includes(t) || o.includes(t)))
        throw new Error("C++ block name conflicts with a processor method: " + t);
      let i = /* @__PURE__ */ new Set([
        t,
        "fs",
        "instance",
        "sample_rate",
        "sampleRate",
        "value",
        ...s,
        ...a,
        ...o
      ]), p = (l) => t + "_param_" + l;
      if (e === "C")
        for (let l of n)
          i.add(p(l));
      for (let l of r.values())
        i.add(l.split(/[.:]/, 1)[0]);
      function d(l) {
        for (e === "MATLAB" && l.startsWith("_") && (l = "z" + l); i.has(l); )
          l += "_";
        return i.add(l), l;
      }
      let f = /* @__PURE__ */ Object.create(null);
      for (let l of n)
        u && !u.includes(l) && (f[l] = l, i.add(l));
      for (let l of n)
        f[l] ??= d(l);
      return { unique: d, control: f, parameter: p };
    }
    On.identifiers = $e;
  });

  // src/templates.js
  var Vn = mt((vt) => {
    D();
    vt["c/processor.c"] = function(t) {
      var n = '#include "' + t.class_name + `.h"
`, r = t.headers;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "#include <" + s + `>
`;
      n += `
`;
      var o = t.constant_rate;
      if (o)
        for (var i, p = -1, d = o.length - 1; p < d; )
          i = o[p += 1], n += "static const float " + i + `;
`;
      n += `
void ` + t.class_name + "_init(" + t.class_name + ` *instance) {
	instance->fs = 0.0f;
	instance->` + t.firstRun + ` = 1;
`;
      var f = t.init;
      if (f)
        for (var l, m = -1, g = f.length - 1; m < g; )
          l = f[m += 1], n += "	" + l + `;
`;
      if (n += `}

void ` + t.class_name + "_reset(" + t.class_name + ` *instance) {
	instance->` + t.firstRun + ` = 1;
}

void ` + t.class_name + "_set_sample_rate(" + t.class_name + ` *instance, float sample_rate) {
`, t.tracked.length) {
        n += `	if (instance->fs != sample_rate) {
`;
        var y = t.tracked;
        if (y)
          for (var i, v = -1, A = y.length - 1; v < A; )
            i = y[v += 1], n += "		instance->" + i.changed + ` = 1;
`;
        n += `	}
`;
      }
      n += `	instance->fs = sample_rate;
`;
      var S = t.sampling_rate;
      if (S)
        for (var L, w = -1, x = S.length - 1; w < x; )
          L = S[w += 1], n += "	" + t.statement(L, 1) + `
`;
      n += `}

void ` + t.class_name + "_process(" + t.class_name + " *instance, ";
      var M = t.audio_inputs;
      if (M)
        for (var T, q = -1, F = M.length - 1; q < F; )
          T = M[q += 1], n += "const float *" + T + ", ";
      var P = t.outputs;
      if (P)
        for (var J, X = -1, ot = P.length - 1; X < ot; )
          J = P[X += 1], n += "float *" + J + ", ";
      n += "int " + t.nSamples + `) {
`;
      var H = t.unused_inputs;
      if (H)
        for (var T, st = -1, O = H.length - 1; st < O; )
          T = H[st += 1], n += "	(void)" + T + `;
`;
      var K = t.tracked;
      if (K)
        for (var i, $ = -1, j = K.length - 1; $ < j; )
          i = K[$ += 1], n += "	if (instance->" + t.firstRun + " || memcmp(&instance->" + i.field + ", &instance->" + i.previous + `, sizeof(float)))
		instance->` + i.changed + ` = 1;
`;
      var B = t.controls_rate;
      if (B)
        for (var i, tt = -1, G = B.length - 1; tt < G; ) {
          i = B[tt += 1], n += "	if (" + i.condition + `) {
`;
          var Y = i.stmts;
          if (Y)
            for (var L, W = -1, it = Y.length - 1; W < it; )
              L = Y[W += 1], n += "		" + t.statement(L, 2) + `
`;
          n += `	}
`;
        }
      var rt = t.tracked;
      if (rt)
        for (var i, nt = -1, b = rt.length - 1; nt < b; )
          i = rt[nt += 1], n += "	instance->" + i.changed + ` = 0;
`;
      if (t.reset.length) {
        n += "	if (instance->" + t.firstRun + `) {
`;
        var E = t.reset;
        if (E)
          for (var R, V = -1, C = E.length - 1; V < C; )
            R = E[V += 1], n += "		" + R + `;
`;
        n += `	}
`;
      }
      var c = t.delay_locals;
      if (c)
        for (var l, _ = -1, h = c.length - 1; _ < h; )
          l = c[_ += 1], n += "	float " + l.local + " = " + l.field + `;
`;
      var N = t.test_locals;
      if (N)
        for (var k, I = -1, U = N.length - 1; I < U; )
          k = N[I += 1], n += "	const float " + k.local + " = " + k.condition + `;
`;
      n += "	for (int " + t.index + " = 0; " + t.index + " < " + t.nSamples + "; " + t.index + `++) {
`;
      var et = t.audio_rate;
      if (et)
        for (var Z, z = -1, ct = et.length - 1; z < ct; )
          Z = et[z += 1], n += "		" + t.statement(Z, 2) + `
`;
      n += `
`;
      var ft = t.delay_updates;
      if (ft)
        for (var lt, bt = -1, kt = ft.length - 1; bt < kt; )
          lt = ft[bt += 1], n += "		" + lt + `;
`;
      var yt = t.output_updates;
      if (yt)
        for (var lt, Q = -1, pt = yt.length - 1; Q < pt; )
          lt = yt[Q += 1], n += "		" + lt + `;
`;
      n += `	}
`;
      var dt = t.delay_locals;
      if (dt)
        for (var l, ht = -1, nn = dt.length - 1; ht < nn; )
          l = dt[ht += 1], n += "	" + l.field + " = " + l.local + `;
`;
      var At = t.tracked;
      if (At)
        for (var i, Et = -1, Pt = At.length - 1; Et < Pt; )
          i = At[Et += 1], n += "	instance->" + i.previous + " = instance->" + i.field + `;
`;
      n += "	instance->" + t.firstRun + ` = 0;
}

float ` + t.class_name + "_get_parameter(" + t.class_name + ` *instance, int index) {
	switch (index) {
`;
      var _t = t.control_inputs;
      if (_t)
        for (var i, Mt = -1, It = _t.length - 1; Mt < It; )
          i = _t[Mt += 1], n += "		case " + t.parameter(i) + `:
			return instance->` + t.control[i] + `;
`;
      n += `
		default:
			(void)instance;
			return 0.0f;
	}
}

void ` + t.class_name + "_set_parameter(" + t.class_name + ` *instance, int index, float value) {
	switch (index) {
`;
      var St = t.control_inputs;
      if (St)
        for (var i, gt = -1, Hn = St.length - 1; gt < Hn; )
          i = St[gt += 1], n += "		case " + t.parameter(i) + `:
			instance->` + t.control[i] + ` = value;
			break;
`;
      return n += `
		default:
			(void)instance;
			(void)value;
			return;
	}
}
`, n;
    };
    vt["c/processor.h"] = function(t) {
      var n = "#ifndef CRM_" + t.class_name + `_H
#define CRM_` + t.class_name + `_H

`;
      if (t.control_inputs.length) {
        n += `enum {
`;
        var r = t.control_inputs;
        if (r)
          for (var s, a = -1, u = r.length - 1; a < u; )
            s = r[a += 1], n += "	" + t.parameter(s) + `,
`;
        n += `};
`;
      }
      n += `
struct _` + t.class_name + ` {
`;
      var o = t.state.concat(Object.values(t.control));
      if (o)
        for (var i, p = -1, d = o.length - 1; p < d; )
          i = o[p += 1], n += "	float " + i + `;
`;
      var f = t.tracked;
      if (f)
        for (var s, l = -1, m = f.length - 1; l < m; )
          s = f[l += 1], n += `
	float ` + s.previous + `;
	char ` + s.changed + `;
`;
      n += `
	float fs;
	char ` + t.firstRun + `;
};
typedef struct _` + t.class_name + " " + t.class_name + `;

#ifdef __cplusplus
extern "C" {
#endif

void ` + t.class_name + "_init(" + t.class_name + ` *instance);
void ` + t.class_name + "_set_sample_rate(" + t.class_name + ` *instance, float sample_rate);
void ` + t.class_name + "_reset(" + t.class_name + ` *instance);
void ` + t.class_name + "_process(" + t.class_name + " *instance, ";
      var g = t.audio_inputs;
      if (g)
        for (var y, v = -1, A = g.length - 1; v < A; )
          y = g[v += 1], n += "const float *" + y + ", ";
      var S = t.outputs;
      if (S)
        for (var L, w = -1, x = S.length - 1; w < x; )
          L = S[w += 1], n += "float *" + L + ", ";
      return n += "int " + t.nSamples + `);
float ` + t.class_name + "_get_parameter(" + t.class_name + ` *instance, int index);
void ` + t.class_name + "_set_parameter(" + t.class_name + ` *instance, int index, float value);

#ifdef __cplusplus
}
#endif

#endif
`, n;
    };
    vt["cpp/processor.cpp"] = function(t) {
      var n = '#include "' + t.class_name + `.h"
`, r = t.headers;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "#include <" + s + `>
`;
      n += `
`;
      var o = t.constant_rate;
      if (o)
        for (var i, p = -1, d = o.length - 1; p < d; )
          i = o[p += 1], n += "static const float " + i + `;
`;
      if (n += `
void ` + t.class_name + `::reset()
{
	` + t.firstRun + ` = 1;
}

void ` + t.class_name + `::setSampleRate(float sampleRate)
{
`, t.tracked.length) {
        n += `	if (fs != sampleRate) {
`;
        var f = t.tracked;
        if (f)
          for (var i, l = -1, m = f.length - 1; l < m; )
            i = f[l += 1], n += "		" + i.changed + ` = 1;
`;
        n += `	}
`;
      }
      n += `	fs = sampleRate;
`;
      var g = t.sampling_rate;
      if (g)
        for (var y, v = -1, A = g.length - 1; v < A; )
          y = g[v += 1], n += "	" + t.statement(y, 1) + `
`;
      n += `}

void ` + t.class_name + "::process(" + t.audio_inputs.concat(t.outputs).map((pt) => "float *" + pt).join(", ") + ", int " + t.nSamples + `)
{
`;
      var S = t.unused_inputs;
      if (S)
        for (var L, w = -1, x = S.length - 1; w < x; )
          L = S[w += 1], n += "	(void)" + L + `;
`;
      var M = t.tracked;
      if (M)
        for (var i, T = -1, q = M.length - 1; T < q; )
          i = M[T += 1], n += "	if (" + t.firstRun + " || std::memcmp(&" + i.field + ", &" + i.previous + `, sizeof(float)))
		` + i.changed + ` = 1;
`;
      var F = t.controls_rate;
      if (F)
        for (var i, P = -1, J = F.length - 1; P < J; ) {
          i = F[P += 1], n += "	if (" + i.condition + `) {
`;
          var X = i.stmts;
          if (X)
            for (var y, ot = -1, H = X.length - 1; ot < H; )
              y = X[ot += 1], n += "		" + t.statement(y, 2) + `
`;
          n += `	}
`;
        }
      var st = t.tracked;
      if (st)
        for (var i, O = -1, K = st.length - 1; O < K; )
          i = st[O += 1], n += "	" + i.changed + ` = 0;
`;
      if (t.reset.length) {
        n += "	if (" + t.firstRun + `) {
`;
        var $ = t.reset;
        if ($)
          for (var j, B = -1, tt = $.length - 1; B < tt; )
            j = $[B += 1], n += "		" + j + `;
`;
        n += `	}
`;
      }
      var G = t.delay_locals;
      if (G)
        for (var Y, W = -1, it = G.length - 1; W < it; )
          Y = G[W += 1], n += "	float " + Y.local + " = " + Y.field + `;
`;
      var rt = t.test_locals;
      if (rt)
        for (var nt, b = -1, E = rt.length - 1; b < E; )
          nt = rt[b += 1], n += "	const float " + nt.local + " = " + nt.condition + `;
`;
      n += "	for (int " + t.index + " = 0; " + t.index + " < " + t.nSamples + "; " + t.index + `++) {
`;
      var R = t.audio_rate;
      if (R)
        for (var V, C = -1, c = R.length - 1; C < c; )
          V = R[C += 1], n += "		" + t.statement(V, 2) + `
`;
      n += `
`;
      var _ = t.delay_updates;
      if (_)
        for (var h, N = -1, k = _.length - 1; N < k; )
          h = _[N += 1], n += "		" + h + `;
`;
      var I = t.output_updates;
      if (I)
        for (var h, U = -1, et = I.length - 1; U < et; )
          h = I[U += 1], n += "		" + h + `;
`;
      n += `	}
`;
      var Z = t.delay_locals;
      if (Z)
        for (var Y, z = -1, ct = Z.length - 1; z < ct; )
          Y = Z[z += 1], n += "	" + Y.field + " = " + Y.local + `;
`;
      var ft = t.tracked;
      if (ft)
        for (var i, lt = -1, bt = ft.length - 1; lt < bt; )
          i = ft[lt += 1], n += "	" + i.previous + " = " + i.field + `;
`;
      n += "	" + t.firstRun + ` = 0;
}

`;
      var kt = t.control_inputs;
      if (kt)
        for (var i, yt = -1, Q = kt.length - 1; yt < Q; )
          i = kt[yt += 1], n += "float " + t.class_name + "::get" + i + `() {
	return ` + t.control[i] + `;
}
void ` + t.class_name + "::set" + i + `(float value) {
	` + t.control[i] + ` = value;
}

`;
      return n;
    };
    vt["cpp/processor.h"] = function(t) {
      var n = `#pragma once

class ` + t.class_name + `
{
public:
	void setSampleRate(float sampleRate);
	void reset();
	void process(` + t.audio_inputs.concat(t.outputs).map((g) => "float *" + g).join(", ") + ", int " + t.nSamples + `);

`, r = t.control_inputs;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "	float get" + s + `();
	void set` + s + `(float value);
`;
      n += `
private:
`;
      var o = t.init;
      if (o)
        for (var i, p = -1, d = o.length - 1; p < d; )
          i = o[p += 1], n += "	float " + i + `;
`;
      n += `
`;
      var f = t.tracked;
      if (f)
        for (var s, l = -1, m = f.length - 1; l < m; )
          s = f[l += 1], n += "	float " + s.previous + ` = 0.0f;
	char ` + s.changed + ` = 0;
`;
      return n += `
	float fs = 0.0f;
	char ` + t.firstRun + ` = 1;
};
`, n;
    };
    vt["d/processor.d"] = function(t) {
      var n = "";
      t.math && (n += `static import std.math;

`), n += "struct " + t.class_name + `
{
nothrow:
public:
@nogc:

`;
      var r = t.constant_rate;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "    enum float " + s + `;
`;
      if (n += `
    void setSampleRate(float sampleRate)
    {
`, t.tracked.length) {
        n += `        if (fs != sampleRate) {
`;
        var o = t.tracked;
        if (o)
          for (var s, i = -1, p = o.length - 1; i < p; )
            s = o[i += 1], n += "            " + s.changed + ` = 1;
`;
        n += `        }
`;
      }
      n += `        fs = sampleRate;
`;
      var d = t.sampling_rate;
      if (d)
        for (var f, l = -1, m = d.length - 1; l < m; )
          f = d[l += 1], n += "        " + t.statement(f, 2) + `
`;
      n += `    }

    void reset()
    {
        ` + t.firstRun + ` = 1;
    }

    void process(` + t.audio_inputs.concat(t.outputs).map((I) => "float *" + I).join(", ") + ", int " + t.nSamples + `)
    {
`;
      var g = t.tracked;
      if (g)
        for (var s, y = -1, v = g.length - 1; y < v; )
          s = g[y += 1], n += "        if (" + t.firstRun + " || " + s.field + " !is " + s.previous + `)
            ` + s.changed + ` = 1;
`;
      var A = t.controls_rate;
      if (A)
        for (var s, S = -1, L = A.length - 1; S < L; ) {
          s = A[S += 1], n += "        if (" + s.condition + `) {
`;
          var w = s.stmts;
          if (w)
            for (var f, x = -1, M = w.length - 1; x < M; )
              f = w[x += 1], n += "            " + t.statement(f, 3) + `
`;
          n += `        }
`;
        }
      var T = t.tracked;
      if (T)
        for (var s, q = -1, F = T.length - 1; q < F; )
          s = T[q += 1], n += "        " + s.changed + ` = 0;
`;
      if (t.reset.length) {
        n += "        if (" + t.firstRun + `) {
`;
        var P = t.reset;
        if (P)
          for (var J, X = -1, ot = P.length - 1; X < ot; )
            J = P[X += 1], n += "            " + J + `;
`;
        n += `        }
`;
      }
      n += "        for (int " + t.index + " = 0; " + t.index + " < " + t.nSamples + "; " + t.index + `++) {
`;
      var H = t.audio_rate;
      if (H)
        for (var st, O = -1, K = H.length - 1; O < K; )
          st = H[O += 1], n += "            " + t.statement(st, 3) + `
`;
      n += `
`;
      var $ = t.delay_updates;
      if ($)
        for (var j, B = -1, tt = $.length - 1; B < tt; )
          j = $[B += 1], n += "            " + j + `;
`;
      var G = t.output_updates;
      if (G)
        for (var j, Y = -1, W = G.length - 1; Y < W; )
          j = G[Y += 1], n += "            " + j + `;
`;
      n += `        }
`;
      var it = t.tracked;
      if (it)
        for (var s, rt = -1, nt = it.length - 1; rt < nt; )
          s = it[rt += 1], n += "        " + s.previous + " = " + s.field + `;
`;
      n += "        " + t.firstRun + ` = 0;
    }

`;
      var b = t.control_inputs;
      if (b)
        for (var s, E = -1, R = b.length - 1; E < R; )
          s = b[E += 1], n += "    float get" + s + `()
    {
        return ` + t.control[s] + `;
    }
    void set` + s + `(float value)
    {
        ` + t.control[s] + ` = value;
    }

`;
      n += `
private:

`;
      var V = t.init;
      if (V)
        for (var C, c = -1, _ = V.length - 1; c < _; )
          C = V[c += 1], n += "    float " + C + `;
`;
      n += `
`;
      var h = t.tracked;
      if (h)
        for (var s, N = -1, k = h.length - 1; N < k; )
          s = h[N += 1], n += "    float " + s.previous + ` = 0.0f;
    char ` + s.changed + ` = 0;

`;
      return n += `
    float fs = 0.0f;
    int ` + t.firstRun + ` = 1;

};
`, n;
    };
    vt["js/main.html"] = function(t) {
      var n = `<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8">
	<title>` + t.class_name + `</title>
</head>
<body>
	<h1>` + t.class_name + `</h1>
`, r = t.control_inputs;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += '	<label for="' + s + '">' + s + `</label>
	<input type="range" id="` + s + '" name="' + s + '" min="' + Math.min(0, t.defaults[s]) + '" max="' + Math.max(1, t.defaults[s]) + '" value="' + t.defaults[s] + `" step="any"><br>
`;
      return n += `	<button>Start</button>
	<output></output>

<script>
const button = document.querySelector("button");
const message = document.querySelector("output");
let ctx;
`, t.audio_inputs.length && (n += `let stream;
`), n += `
async function start() {
	ctx = new AudioContext();
	await ctx.audioWorklet.addModule("processor.js");
	const node = new AudioWorkletNode(ctx, "PluginProcessor", {
		numberOfInputs: ` + (t.audio_inputs.length ? 1 : 0) + `,
`, t.audio_inputs.length && (n += "		channelCount: " + t.audio_inputs.length + `,
		channelCountMode: "explicit",
`), n += "		outputChannelCount: [" + t.outputs.length + `]
	});
`, t.audio_inputs.length && (n += `
	stream = await navigator.mediaDevices.getUserMedia({
		audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false, latency: 0.005 }
	});
	ctx.createMediaStreamSource(stream).connect(node);
`), t.control_inputs.length && (n += `
	function update(input) {
		node.port.postMessage({ type: "paramChange", id: input.id, value: input.valueAsNumber });
	}
	for (const input of document.querySelectorAll("input"))
		if (input.valueAsNumber !== Number(input.defaultValue))
			update(input);
	document.oninput = event => update(event.target);
`), n += `	node.connect(ctx.destination);
}

function stop() {
`, t.control_inputs.length && (n += `	document.oninput = null;
`), t.audio_inputs.length && (n += `	if (stream) {
		for (const track of stream.getTracks())
			track.stop();
		stream = null;
	}
`), n += `	const current = ctx;
	ctx = null;
	return current.close();
}

button.onclick = async () => {
	button.disabled = true;
	message.textContent = "";
	try {
		if (ctx)
			await stop();
		else
			await start();
	} catch (error) {
		if (ctx)
			await stop();
		message.textContent = error.message;
	} finally {
		button.textContent = ctx ? "Stop" : "Start";
		button.disabled = false;
	}
};
<\/script>
</body>
</html>
`, n;
    };
    vt["js/processor.js"] = function(t) {
      var n = "", r = t.constant_rate;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "const " + s + `;
`;
      n += `
const Plugin = {
	init: function () {
		this.fs = 0;
		this.` + t.firstRun + ` = 1;

		this.` + t.params + ` = new Map([
`;
      var o = t.control_inputs;
      if (o)
        for (var s, i = -1, p = o.length - 1; i < p; )
          s = o[i += 1], n += '			["' + s + '", "' + t.control[s] + `"],
`;
      n += `		]);

`;
      var d = t.init;
      if (d)
        for (var f, l = -1, m = d.length - 1; l < m; )
          f = d[l += 1], n += "		" + f + `;
`;
      var g = t.tracked;
      if (g)
        for (var s, y = -1, v = g.length - 1; y < v; )
          s = g[y += 1], n += "		this." + s.previous + ` = 0;
		this.` + s.changed + ` = true;

`;
      if (n += `	},

	reset: function () {
		this.` + t.firstRun + ` = 1;
	},

	setSampleRate: function (sampleRate) {
`, t.tracked.length) {
        n += `		if (this.fs !== sampleRate) {
`;
        var A = t.tracked;
        if (A)
          for (var s, S = -1, L = A.length - 1; S < L; )
            s = A[S += 1], n += "			this." + s.changed + ` = true;
`;
        n += `		}
`;
      }
      n += `		this.fs = sampleRate;
`;
      var w = t.sampling_rate;
      if (w)
        for (var x, M = -1, T = w.length - 1; M < T; )
          x = w[M += 1], n += "		" + t.statement(x, 2) + `
`;
      n += `	},

	process: function (` + t.audio_inputs.concat(t.outputs).join(", ") + ", " + t.nSamples + `) {
`;
      var q = t.tracked;
      if (q)
        for (var s, F = -1, P = q.length - 1; F < P; )
          s = q[F += 1], n += "		if (this." + t.firstRun + " || !Object.is(this." + s.field + ", this." + s.previous + `))
			this.` + s.changed + ` = true;
`;
      var J = t.controls_rate;
      if (J)
        for (var s, X = -1, ot = J.length - 1; X < ot; ) {
          s = J[X += 1], n += "		if (" + s.condition + `) {
`;
          var H = s.stmts;
          if (H)
            for (var x, st = -1, O = H.length - 1; st < O; )
              x = H[st += 1], n += "			" + t.statement(x, 3) + `
`;
          n += `		}
`;
        }
      var K = t.tracked;
      if (K)
        for (var s, $ = -1, j = K.length - 1; $ < j; )
          s = K[$ += 1], n += "		this." + s.changed + ` = false;
`;
      if (t.reset.length) {
        n += "		if (this." + t.firstRun + `) {
`;
        var B = t.reset;
        if (B)
          for (var tt, G = -1, Y = B.length - 1; G < Y; )
            tt = B[G += 1], n += "			" + tt + `;
`;
        n += `		}
`;
      }
      n += "		for (let " + t.index + " = 0; " + t.index + " < " + t.nSamples + "; " + t.index + `++) {
`;
      var W = t.audio_rate;
      if (W)
        for (var it, rt = -1, nt = W.length - 1; rt < nt; )
          it = W[rt += 1], n += "			" + t.statement(it, 3) + `
`;
      n += `
`;
      var b = t.delay_updates;
      if (b)
        for (var E, R = -1, V = b.length - 1; R < V; )
          E = b[R += 1], n += "			" + E + `;
`;
      var C = t.output_updates;
      if (C)
        for (var E, c = -1, _ = C.length - 1; c < _; )
          E = C[c += 1], n += "			" + E + `;
`;
      n += `		}
`;
      var h = t.tracked;
      if (h)
        for (var s, N = -1, k = h.length - 1; N < k; )
          s = h[N += 1], n += "		this." + s.previous + " = this." + s.field + `;
`;
      n += "		this." + t.firstRun + ` = 0;
	}
}

class PluginProcessor extends AudioWorkletProcessor {
	constructor() {
		super();
		this.instance = Object.create(Plugin);
		this.instance.init();
		this.instance.setSampleRate(sampleRate);

		this.port.onmessage = ({ data }) => {
			if (data?.type !== "paramChange")
				return;
			const key = this.instance.` + t.params + `.get(data.id);
			const value = Number(data.value);
			if (key && Number.isFinite(value))
				this.instance[key] = value;
		};
	}

	process(inputs, outputs) {
		const output = outputs[0];
`, t.audio_inputs.length && (n += `		const input = inputs[0];
		if (!input || input.length < ` + t.audio_inputs.length + `)
			return true;
`), n += "		this.instance.process(";
      var I = t.audio_inputs;
      if (I)
        for (var it, U = -1, et = I.length - 1; U < et; )
          it = I[U += 1], n += "input[" + U + "], ";
      var Z = t.outputs;
      if (Z)
        for (var z, U = -1, ct = Z.length - 1; U < ct; )
          z = Z[U += 1], n += "output[" + U + "], ";
      return n += `output[0].length);
		return true;
	}

	static get parameterDescriptors() {
		return [];
	}
}

registerProcessor("PluginProcessor", PluginProcessor);
`, n;
    };
    vt["matlab/processor.m"] = function(t) {
      var n = "function [" + t.outputs.join(", ") + "] = " + t.class_name + "(" + t.audio_inputs.join(", ");
      t.audio_inputs.length > 0 ? n += "," : n += "" + t.nSamples + ",", n += " fs";
      var r = t.control_inputs;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += ", " + t.control[s];
      n += `)

`, t.audio_inputs.length && (n += "  " + t.nSamples + " = length(" + t.audio_inputs[0] + `);
`);
      var o = t.outputs;
      if (o)
        for (var i, p = -1, d = o.length - 1; p < d; )
          i = o[p += 1], n += "  " + i + " = zeros(1, " + t.nSamples + `);
`;
      n += `
`;
      var f = t.constant_rate;
      if (f)
        for (var s, l = -1, m = f.length - 1; l < m; )
          s = f[l += 1], n += "  " + s + `;
`;
      var g = t.state;
      if (g)
        for (var y, v = -1, A = g.length - 1; v < A; )
          y = g[v += 1], n += "  " + y + ` = 0;
`;
      var S = t.sampling_rate;
      if (S)
        for (var L, w = -1, x = S.length - 1; w < x; )
          L = S[w += 1], n += "  " + t.statement(L, 1) + `
`;
      var M = t.controls_rate;
      if (M)
        for (var s, T = -1, q = M.length - 1; T < q; ) {
          s = M[T += 1];
          var F = s.stmts;
          if (F)
            for (var L, P = -1, J = F.length - 1; P < J; )
              L = F[P += 1], n += "  " + t.statement(L, 1) + `
`;
        }
      var X = t.reset;
      if (X)
        for (var ot, H = -1, st = X.length - 1; H < st; )
          ot = X[H += 1], n += "  " + ot + `;
`;
      n += `
  for ` + t.index + " = 1:" + t.nSamples + `
`;
      var O = t.audio_rate;
      if (O)
        for (var K, $ = -1, j = O.length - 1; $ < j; )
          K = O[$ += 1], n += "    " + t.statement(K, 2) + `
`;
      var B = t.delay_updates;
      if (B)
        for (var tt, G = -1, Y = B.length - 1; G < Y; )
          tt = B[G += 1], n += "    " + tt + `;
`;
      var W = t.output_updates;
      if (W)
        for (var tt, it = -1, rt = W.length - 1; it < rt; )
          tt = W[it += 1], n += "    " + tt + `;
`;
      return n += `
  end
end
`, n;
    };
    vt["tibia/plugin.h"] = function(t) {
      var n = "";
      let r = t.class_name, s = ["plugin_callbacks", "plugin_ui_callbacks", "plugin_parameter__count", "plugin_init", "plugin_fini", "plugin_set_sample_rate", "plugin_reset", "plugin_mem_req", "plugin_mem_set", "plugin_set_parameter", "plugin_get_parameter", "plugin_process"];
      if (["plugin", "plugin_api"].includes(r.toLowerCase()) || s.includes(r) || t.control_inputs.some((l) => r === "plugin_parameter_" + l)) throw new Error("Tibia reserves the block name " + r);
      if (t.control_inputs.includes("_count")) throw new Error("Tibia reserves the control name _count");
      n += `
#include "` + r + `.c"

typedef ` + r + ` plugin;

static int plugin_init(plugin *instance, const plugin_callbacks *callbacks) {
	(void)callbacks;
	` + r + `_init(instance);
	return 0;
}

static void plugin_fini(plugin *instance) {
	(void)instance;
}

static void plugin_set_sample_rate(plugin *instance, float sample_rate) {
	` + r + `_set_sample_rate(instance, sample_rate);
}

static size_t plugin_mem_req(plugin *instance) {
	(void)instance;
	return 0;
}

static void plugin_mem_set(plugin *instance, void *mem) {
	(void)instance;
	(void)mem;
}

static void plugin_reset(plugin *instance) {
	` + r + `_reset(instance);
}

static void plugin_set_parameter(plugin *instance, size_t index, float value) {
	` + r + `_set_parameter(instance, (int)index, value);
}

static float plugin_get_parameter(plugin *instance, size_t index) {
	return ` + r + `_get_parameter(instance, (int)index);
}

static void plugin_process(plugin *instance, const float **inputs, float **outputs, size_t n_samples) {
`, t.audio_inputs.length || (n += `	(void)inputs;
`), n += "	" + r + "_process(instance, ";
      var a = t.audio_inputs;
      if (a)
        for (var u, o = -1, i = a.length - 1; o < i; )
          u = a[o += 1], n += "inputs[" + o + "], ";
      var p = t.outputs;
      if (p)
        for (var d, o = -1, f = p.length - 1; o < f; )
          d = p[o += 1], n += "outputs[" + o + "], ";
      return n += `(int)n_samples);
}
`, n;
    };
    vt["tibia/product.json"] = function(t) {
      var n = "";
      let r = [];
      function s(o, i, p) {
        let d = p === 2 ? "stereo" : "mono", f = p === 2 ? 1 : p;
        for (let l = 1; l <= f; l++) {
          let m = f > 1 ? o + "_" + l : o, g = f > 1 ? i + " " + l : i;
          r.push({ id: m, name: g, shortName: g, type: "audio", direction: o, channels: d });
        }
      }
      s("input", "Input", t.audio_inputs.length), s("output", "Output", t.outputs.length);
      let a = t.control_inputs.map((o) => {
        let i = t.defaults[o];
        return { id: o, name: o, shortName: o, direction: "input", minimum: Math.min(0, i), maximum: Math.max(1, i), map: "linear", defaultValue: i };
      }), u = { name: t.class_name, bundleName: t.class_name, version: "1.0.0", buildVersion: "1", buses: r, parameters: a };
      return n += `
` + JSON.stringify({ product: u }, null, "	") + `
`, n;
    };
    vt["vst2/wrapper.cpp"] = function(t) {
      var n = '#include "' + t.class_name + `_vst2_wrapper.h"

AudioEffect *createEffectInstance(audioMasterCallback audioMaster) { return new Effect(audioMaster); }

Effect::Effect(audioMasterCallback audioMaster) : AudioEffectX(audioMaster, 1, ` + t.control_inputs.length + `) {
	setNumInputs(` + t.audio_inputs.length + `);
	setNumOutputs(` + t.outputs.length + `);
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

`, r = t.control_inputs;
      if (r)
        for (var s, a = -1, u = r.length - 1; a < u; )
          s = r[a += 1], n += "	case " + a + `:
		instance.set` + s + `(value);
		break;
`;
      n += `	}
}

float Effect::getParameter(VstInt32 index) {
	float v = 0.f;
	switch (index) {

`;
      var o = t.control_inputs;
      if (o)
        for (var s, a = -1, i = o.length - 1; a < i; )
          s = o[a += 1], n += "	case " + a + `:
		v = instance.get` + s + `();
		break;
`;
      n += `	}
	return v;
}

void Effect::getParameterName(VstInt32 index, char *text) {
`, t.control_inputs.length ? n += "	static const char *names[] = { " + t.control_inputs.map((y) => '"' + y + '"').join(", ") + ` };
	vst_strncpy(text, index >= 0 && index < ` + t.control_inputs.length + ` ? names[index] : "", kVstMaxParamStrLen);
` : n += `	text[0] = '\\0';
`, n += `}

void Effect::getParameterDisplay(VstInt32 index, char *text) {
	text[0] = '\\0';
}

void Effect::getParameterLabel(VstInt32 index, char *text)  {
	text[0] = '\\0';
}

void Effect::setSampleRate(float sampleRate) {
	AudioEffectX::setSampleRate(sampleRate);
	instance.setSampleRate(sampleRate);
}

void Effect::process(float **inputs, float **outputs, VstInt32 sampleFrames) {
	instance.process(`;
      var p = t.audio_inputs;
      if (p)
        for (var d, a = -1, f = p.length - 1; a < f; )
          d = p[a += 1], n += "inputs[" + a + "], ";
      var l = t.outputs;
      if (l)
        for (var m, a = -1, g = l.length - 1; a < g; )
          m = l[a += 1], n += "outputs[" + a + "], ";
      return n += `sampleFrames);
}

void Effect::processReplacing(float **inputs, float **outputs, VstInt32 sampleFrames) {
	process(inputs, outputs, sampleFrames);
}
`, n;
    };
    vt["vst2/wrapper.h"] = function(t) {
      var n = `#ifndef _EFFECT_H
#define _EFFECT_H

#include "audioeffectx.h"
#include "` + t.class_name + `.h"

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

	` + t.class_name + ` instance;
};

#endif
`;
      return n;
    };
  });

  // src/codegen.js
  var Dn = mt(($t) => {
    "use strict";
    D();
    var { producers: ts, consumers: ns } = Rt(), { cachedOutputs: es } = Ht(), ss = Ft(), { identifiers: rs } = Tn(), as = Vn(), Jt = { C: "C", cpp: "cpp", VST2: "cpp", tibia: "C", MATLAB: "MATLAB", js: "js", d: "d" };
    function Wt(e, t) {
      let n = e !== "MATLAB" && e !== "js", r = n ? Math.fround(t) : t;
      if (!Number.isFinite(r))
        throw new Error("Invalid number: " + t);
      if (Object.is(r, -0))
        return n ? "-0.0f" : "-0";
      if (!n)
        return String(r);
      let s = 1, a;
      do
        a = Number(r.toPrecision(s++));
      while (Math.fround(a) !== r);
      let u = String(a);
      return u + (/[.e]/.test(u) ? "f" : ".0f");
    }
    var os = { PLUS_EXPR: "+", MINUS_EXPR: "-", TIMES_EXPR: "*", DIV_EXPR: "/" }, Un = {
      OR_EXPR: "||",
      AND_EXPR: "&&",
      EQUAL_EXPR: "==",
      NOTEQUAL_EXPR: "!=",
      LESS_EXPR: "<",
      LESSEQUAL_EXPR: "<=",
      GREATER_EXPR: ">",
      GREATEREQUAL_EXPR: ">="
    }, is = 64;
    function jn(e) {
      let t = new Map(e.nodes.map((u) => [u.id, u])), n = e.schedule.map((u) => t.get(u)), r = ns(e), s = r.map((u) => u.length);
      for (let u of e.outputs)
        s[u] = (s[u] || 0) + 1;
      let a = /* @__PURE__ */ new Set();
      for (let u of n)
        u.op === "DELAY1_EXPR" && a.add(u.outputs[0]);
      return {
        graph: e,
        order: n,
        users: r,
        useCount: s,
        readsDelay: a,
        source: ts(e),
        cached: es(e),
        code: [],
        inlineDepth: []
      };
    }
    function wt(e, t) {
      let n = e.code[t];
      if (n === void 0)
        throw new Error("Missing expression for signal " + t);
      return n;
    }
    function Zt(e, t) {
      return e.graph.controls[t.id] || [];
    }
    function zn(e, t) {
      return e.length === t.length && e.every((n, r) => n === t[r]);
    }
    function cs(e, { process: t, init: n, state: r }, s) {
      let a = e === "C", u = e === "cpp", o = e === "MATLAB", i = e === "js", p = a || u, d = o ? "" : i ? "const " : "const float ", f = o ? "" : i ? "let " : "float ", l = o ? "  " : e === "d" ? "    " : "	", m = i ? "this." : a ? "instance->" : "", g = jn(t), y = jn(n), v = new Set(t.outputs), A = t.inputs.filter((c) => t.rates[c] === "control").map((c) => g.source[c].name), { symbols: S, headers: L, math: w } = ss.resolve(e, g.order.concat(y.order), s), { unique: x, control: M, parameter: T } = rs(e, t.name, A, S), q = /* @__PURE__ */ new Map(), F = /* @__PURE__ */ new Map(), P = {
        statement: E,
        control: M,
        parameter: T,
        defaults: /* @__PURE__ */ Object.create(null),
        headers: L,
        math: w,
        index: x("i"),
        nSamples: x("nSamples"),
        firstRun: x("firstRun"),
        params: x("params"),
        class_name: t.name,
        control_inputs: A,
        audio_inputs: [],
        unused_inputs: [],
        outputs: t.outputs.map((c) => x(g.source[c].name + "_out_")),
        state: [],
        init: [],
        reset: [],
        constant_rate: [],
        sampling_rate: [],
        controls_rate: [],
        audio_rate: [],
        delay_locals: [],
        delay_updates: [],
        output_updates: []
      }, J = o ? "(" + P.index + ")" : "[" + P.index + "]", X = 0;
      for (let c of t.inputs) {
        let _ = g.source[c].name;
        if (t.rates[c] === "control") {
          g.code[c] = m + M[_];
          continue;
        }
        let h = x(_);
        P.audio_inputs.push(h), g.useCount[c] || P.unused_inputs.push(h), g.code[c] = h + J;
      }
      let ot = /* @__PURE__ */ new Map();
      for (let c of [g, y])
        for (let _ of c.order)
          _.resetCall !== void 0 && (ot.has(_.resetCall) || ot.set(_.resetCall, []), ot.get(_.resetCall).push({ ctx: c, node: _ }));
      let H = /* @__PURE__ */ new Map();
      for (let c of ot.values())
        it(c);
      let st = [], O = [];
      for (let c of [g, y])
        for (let _ of c.order)
          R(c, _);
      for (let c of O)
        c();
      for (let [c, _] of r.entries()) {
        let h = g.source[_], N = n.outputs[c], k = wt(y, N);
        h.op === "DELAY1_EXPR" ? P.reset.push(st[_] + " = " + k) : (P.init.push(m + M[h.name] + " = " + k), P.defaults[h.name] = y.source[N].value ?? 0);
      }
      for (let [c, _] of t.outputs.entries())
        P.output_updates.push(P.outputs[c] + J + " = " + wt(g, _));
      if (P.controls_rate.sort((c, _) => c.controls.length - _.controls.length), P.tracked = [...q.values()], P.test_locals = [...F.values()], q.size && (a || u)) {
        let c = a ? "string.h" : "cstring";
        L.includes(c) || L.unshift(c);
      }
      return P;
      function K(c) {
        return P.state.push(c), P.init.push(m + c + " = " + Wt(e, 0)), m + c;
      }
      function $(c, _) {
        if (!_.name)
          return "_next_" + X++;
        let h = _.name;
        return _.instance !== 1 && (h += "_" + _.instance), c === y ? h + "_I" : h;
      }
      function j(c, _) {
        let h = c.graph.rates[_.outputs[0]];
        return h === "constant" ? P.constant_rate : h === "sampleRate" ? P.sampling_rate : h === "control" ? W(Zt(c, _)) : P.audio_rate;
      }
      function B(c, _, h) {
        let N = wt(c, h);
        return !p || _ !== P.audio_rate || c.graph.rates[h] === "audio" ? N : (F.has(h) || F.set(h, { local: x("_test_" + F.size), condition: N }), F.get(h).local);
      }
      function tt(c, _, h, N) {
        let k = c.source[h], I = _.at(-1);
        return I?.test !== k && (I = { test: k, condition: B(c, _, h), arms: [[], []] }, _.push(I)), I.arms[N];
      }
      function G(c, _, h) {
        let N = j(c, _);
        if (h && f) {
          let k = _.guards?.[0]?.[0] ?? _.inputs[0];
          N.at(-1)?.test === c.source[k] ? N.splice(-1, 0, f + h) : N.push(f + h);
        }
        for (let [k, I] of _.guards || [])
          N = tt(c, N, k, I);
        return N;
      }
      function Y(c) {
        return q.has(c) || q.set(c, {
          field: M[c],
          previous: x(c + "_z1"),
          changed: x(c + "_CHANGED")
        }), m + q.get(c).changed;
      }
      function W(c) {
        let _ = P.controls_rate.find((h) => zn(h.controls, c));
        if (!_) {
          let h = c.map(Y).join(" || ") || m + P.firstRun;
          _ = { controls: c, condition: h, stmts: [] }, P.controls_rate.push(_);
        }
        return _.stmts;
      }
      function it(c) {
        let _ = x(t.name + "_extra_" + X++), h = K(_);
        for (let { ctx: I, node: U } of c)
          I.code[U.outputs[0]] = h;
        let N = h + " = " + C(c[0].node, []);
        if (c.some(({ node: I }) => !I.guards?.length)) {
          W([]).push(N);
          return;
        }
        let k = K(x(_ + "_ready"));
        W([]).push(k + " = 0");
        for (let { node: I } of c)
          H.set(I, { condition: k + " == 0", arms: [[N, k + " = 1"]] });
      }
      function rt(c, _) {
        let h = x("_delayed_" + X++), N = K(h);
        st[c] = N;
        let k = p ? x(h + "_local") : null;
        k && P.delay_locals.push({ field: N, local: k });
        let I = k || N;
        g.code[c] = I;
        let U = g.readsDelay.has(_) ? x(h + "_next") : null;
        O.push(() => {
          let et = wt(g, _);
          U && P.audio_rate.push(d + U + " = " + et), P.delay_updates.push(I + " = " + (U || et));
        });
      }
      function nt(c, _) {
        let h = c.graph.rates[_];
        if (c === y || h === "constant" || c.cached.has(_) || v.has(_) && h !== "audio")
          return !1;
        if (h === "control") {
          let N = Zt(c, c.source[_]);
          return (c.users[_] || []).every((k) => zn(Zt(c, k), N));
        }
        return !0;
      }
      function b(c, _) {
        let h = _.outputs[0], N = c.users[h] || [], k = c.useCount[h] === 1 && N[0]?.op === "VAR" ? N[0] : _, I = k.outputs[0], U = nt(c, I), et = x($(c, k)), Z = U ? et : K(et);
        c.code[h] = c.code[I] = Z, O.push(() => {
          let z = G(c, _, U && et), [ct, ft, lt] = _.inputs;
          tt(c, z, ct, 0).push(Z + " = " + wt(c, ft)), tt(c, z, ct, 1).push(Z + " = " + wt(c, lt));
        });
      }
      function E(c, _) {
        if (!c.arms)
          return c + ";";
        let h = l.repeat(_), { condition: N, arms: k } = c;
        k[0].length ? k[1]?.length || (k = [k[0]]) : (N = (o ? "~(" : "!(") + N + ")", k = [k[1]]);
        let I = "if " + (N.startsWith("(") ? N : "(" + N + ")");
        o || (I += " {");
        for (let [U, et] of k.entries()) {
          U === 1 && (I += `
` + h + (o ? "else" : "} else {"));
          for (let Z of et)
            I += `
` + h + l + E(Z, _ + 1);
        }
        return I + `
` + h + (o ? "end" : "}");
      }
      function R(c, _) {
        if (_.op === "IF_THEN_ELSE")
          return b(c, _);
        let { inputs: h, op: N } = _, k = _.outputs[0], I = H.get(_);
        if (I && O.push(() => G(c, _).push(I)), c.code[k] !== void 0)
          return;
        let U = h[0];
        switch (N) {
          case "NUMBER":
            c.code[k] = Wt(e, _.value);
            return;
          case "UMINUS_EXPR":
            if (c.source[U].op === "NUMBER") {
              c.code[k] = Wt(e, -c.source[U].value);
              return;
            }
            break;
          case "SAMPLERATE":
            c.code[k] = m + "fs";
            return;
          case "DELAY1_EXPR":
            c === y ? O.push(() => c.code[k] = wt(c, U)) : rt(k, U);
            return;
          case "VAR":
            if (c.cached.has(U) || c.source[U].op === "NUMBER") {
              O.push(() => c.code[k] = wt(c, U));
              return;
            }
            break;
        }
        let et = c.graph.rates[k], Z = nt(c, k), z = c.cached.has(k) || et === "control" && !Z, ct = c === g && v.has(k), ft = 1 + h.reduce((pt, dt) => Math.max(pt, c.inlineDepth[dt] || 0), 0), lt = !ct && !z && c.useCount[k] === 1 && ft < is, bt = () => C(_, h.map((pt) => wt(c, pt)), lt);
        if (lt) {
          c.inlineDepth[k] = ft, h.some((pt) => c.readsDelay.has(pt)) && c.readsDelay.add(k), O.push(() => c.code[k] = bt());
          return;
        }
        let kt = c === y ? "_extraI_" : "_extra_", yt = x(N === "VAR" ? $(c, _) : t.name + kt + X++), Q = Z || et === "constant" ? yt : K(yt);
        c.code[k] = Q, O.push(() => {
          let pt = Z && _.guards?.length, dt = (Z && !pt ? d : "") + Q;
          G(c, _, pt && Q).push(dt + " = " + bt());
        });
      }
      function V(c, _) {
        return i ? "(" + c + " ? 1 : 0)" : _ && !o ? "(" + c + " ? 1.0f : 0.0f)" : c;
      }
      function C(c, _, h) {
        switch (c.op) {
          case "VAR":
            return _[0];
          case "UMINUS_EXPR":
            return "-(" + _[0] + ")";
          case "NOT_EXPR":
            return V((o ? "~(" : "!(") + _[0] + ")", h);
          case "EXTERNAL_FUNC_CALL":
            return S.get(c.name) + "(" + _.join(", ") + ")";
        }
        let N = o && c.op === "NOTEQUAL_EXPR" ? "~=" : os[c.op] || Un[c.op];
        if (!N)
          throw new Error("Unexpected block operation: " + c.op);
        let k = "(" + _[0] + " " + N + " " + _[1] + ")";
        return Un[c.op] ? V(k, h) : k;
      }
    }
    function ls(e, t, n) {
      if (!Object.hasOwn(Jt, e))
        throw new Error("Unsupported target: " + e);
      let r = Jt[e], s = cs(r, t, n), a = s.class_name, u = [];
      function o(i, p) {
        let d = as[p];
        if (!d)
          throw new Error("Missing template: " + p + ".tmpl");
        let f = d(s).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, `

`);
        u.push({ name: i, str: f.trim() + `
` });
      }
      switch (r) {
        case "C":
          o(a + ".h", "c/processor.h"), o(a + ".c", "c/processor.c");
          break;
        case "cpp":
          o(a + ".h", "cpp/processor.h"), o(a + ".cpp", "cpp/processor.cpp");
          break;
        case "MATLAB":
          o(a + ".m", "matlab/processor.m");
          break;
        case "js":
          o("main.html", "js/main.html"), o("processor.js", "js/processor.js");
          break;
        case "d":
          o("d_processor.d", "d/processor.d");
          break;
      }
      return e === "VST2" && (o(a + "_vst2_wrapper.h", "vst2/wrapper.h"), o(a + "_vst2_wrapper.cpp", "vst2/wrapper.cpp")), e === "tibia" && (o("plugin.h", "tibia/plugin.h"), o("product.json", "tibia/product.json")), u;
    }
    $t.targets = Object.freeze(Object.keys(Jt));
    $t.generate = ls;
  });

  // src/zampogna.js
  var Ss = mt((rr, Qn) => {
    D();
    var { parseSource: us, expandIncludes: fs } = on(), { validate: ps } = hn(), { build: ds, flatten: Xn } = _n(), { prepare: hs, prune: ms } = Rt(), { resolveFeedback: _s } = wn(), { reconstruct: gs } = xn(), { updateRates: tn, controlDependencies: vs, rateGuards: ys } = Ht(), { enabledPasses: bs, simplify: Es, eliminateCommonExpressions: ws, sink: ks } = In(), { generate: xs, targets: Rs } = Dn();
    function Bn(e, t = {}) {
      if (typeof e != "string")
        throw new TypeError("Expected Ciaramella source text as the first argument");
      let n = us(e, t.filename);
      fs(n, t);
      let r = ps(n, t.bindings ?? {});
      return t.debug && (console.log(n), console.log(r.join(""))), ds(n);
    }
    function qn(e, t, n, r = []) {
      let { graph: s, order: a } = _s(e, t, r), u = { ...s, nodes: a }, o = tn(u, r), i = { ...s, rates: o, schedule: a.map((y) => y.id) }, p = Es(u, n, r);
      p.rates = p === u ? o : tn(p, r);
      let d = p, f = d.nodes.some((y) => y.op === "IF_THEN_ELSE");
      f && n.sink && t === "process" && (d = ks(d)), n.cse && (d = ws(d, r)), f && (d = ms(ys(d), r)), d.nodes.length !== p.nodes.length && (d.rates = tn(d, r));
      let l = f ? gs(d, t) : d.nodes, m = new Map(d.nodes.map((y) => [y.id, y])), g = {
        ...d,
        nodes: s.nodes.map((y) => m.get(y.id)).filter(Boolean),
        schedule: l.map((y) => y.id),
        controls: vs(d)
      };
      return { prepared: i, optimized: g };
    }
    function Fn(e, t = {}) {
      let n = bs(t.optimizations), r = hs(e, t), { state: s } = r, a = qn(r.process, "process", n, s), u = qn(r.init, "init", n);
      return {
        prepared: { process: a.prepared, init: u.prepared, state: s },
        optimized: { process: a.optimized, init: u.optimized, state: s }
      };
    }
    function Gn(e, t, n = {}) {
      let { optimized: r } = Fn(e, n);
      return n.debug && console.log(JSON.stringify(r, null, 2)), xs(t, r, n);
    }
    function As(e, t, n, r = {}) {
      let s = Bn(e, r);
      return Gn(Xn(s, t), n, r);
    }
    Qn.exports = { targets: Rs, compile: As, buildGraph: Bn, flatten: Xn, inspect: Fn, compileGraph: Gn };
  });
  return Ss();
})();
