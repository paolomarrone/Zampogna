// Use -i for entry, -c for controls and -V for initial values.

const groups = {
	basic: [
		{
			file: 'examples/basic/amp.crm',
			entry: 'amp',
			controls: ['level'],
			initial: { level: 0.5 }
		},
		{
			file: 'examples/basic/stereo_amp.crm',
			entry: 'stereo_amp',
			controls: ['level', 'position'],
			initial: { level: 0.5, position: 0.5 }
		},
		{
			file: 'examples/basic/sample_hold.crm',
			entry: 'sample_hold',
			controls: ['period', 'bypass'],
			initial: { period: 16, bypass: 0 }
		},
		{
			file: 'examples/basic/tremolo.crm',
			entry: 'tremolo',
			controls: ['enabled', 'rate'],
			initial: { enabled: 1, rate: 4 }
		}
	],

	filters: [
		{
			file: 'examples/filters/eq3.crm',
			entry: 'eq3',
			controls: ['bass', 'mid', 'treble', 'trim'],
			initial: { bass: 6, mid: -3, treble: 3, trim: 0 }
		},
		{
			file: 'examples/filters/regalia.crm',
			entry: 'regalia',
			controls: ['low', 'high', 'peak'],
			initial: { low: 0.5, high: 0.5, peak: 0.75 }
		},
		{
			file: 'examples/filters/regalia.crm',
			entry: 'regalia_stereo',
			controls: ['low', 'high', 'peak'],
			initial: { low: 0.5, high: 0.5, peak: 0.5 }
		},
		{
			file: 'examples/filters/fx_eq_3band.crm',
			entry: 'fx_eq_3band',
			controls: [
				'ls_cutoff', 'ls_gain', 'ls_q',
				'peak_cutoff', 'peak_gain', 'peak_bw',
				'hs_cutoff', 'hs_gain', 'hs_q'
			],
			initial: {
				ls_cutoff: 120, ls_gain: 6, ls_q: 0.7,
				peak_cutoff: 1000, peak_gain: -6, peak_bw: 1,
				hs_cutoff: 8000, hs_gain: 3, hs_q: 0.7
			}
		}
	],

	effects: [
		{
			file: 'examples/effects/fx_phaser.crm',
			entry: 'fx_phaser',
			controls: ['rate', 'amount', 'center'],
			initial: { rate: 1, amount: 2, center: 1000 }
		},
		{
			file: 'examples/effects/fx_comp.crm',
			entry: 'fx_comp',
			controls: ['threshold', 'ratio', 'attack', 'release', 'gain'],
			initial: { threshold: -26, ratio: 4, attack: 4, release: 120, gain: 3 }
		},
		{
			file: 'examples/effects/fx_comp.crm',
			entry: 'fx_comp_sc',
			controls: ['threshold', 'ratio', 'attack', 'release', 'gain'],
			initial: { threshold: -26, ratio: 4, attack: 4, release: 120, gain: 3 }
		},
		{
			file: 'examples/effects/fx_noise_gate.crm',
			entry: 'fx_noise_gate',
			controls: ['threshold', 'ratio', 'attack', 'release'],
			initial: { threshold: -15, ratio: 4, attack: 2, release: 90 }
		},
		{
			file: 'examples/effects/fx_noise_gate.crm',
			entry: 'fx_noise_gate_sc',
			controls: ['threshold', 'ratio', 'attack', 'release'],
			initial: { threshold: -15, ratio: 4, attack: 2, release: 90 }
		}
	],

	guitar: [
		{
			file: 'examples/guitar/fx_cab.crm',
			entry: 'fx_cab',
			controls: ['cutoff_low', 'cutoff_high', 'tone'],
			initial: { cutoff_low: 50, cutoff_high: 50, tone: 50 }
		},
		{
			file: 'examples/guitar/fx_drive.crm',
			entry: 'fx_drive',
			controls: ['drive', 'tone', 'volume'],
			initial: { drive: 65, tone: 62, volume: 63 }
		},
		{
			file: 'examples/guitar/fx_dist.crm',
			entry: 'fx_dist',
			controls: ['distortion', 'tone', 'volume'],
			initial: { distortion: 58, tone: 44, volume: 55 }
		},
		{
			file: 'examples/guitar/fx_fuzz.crm',
			entry: 'fx_fuzz',
			controls: ['fuzz', 'volume'],
			initial: { fuzz: 75, volume: 55 }
		},
		{
			file: 'examples/guitar/fx_wah.crm',
			entry: 'fx_wah',
			controls: ['wah'],
			initial: { wah: 50 }
		}
	],

	synth: [
		{
			file: 'examples/synth/saw.crm',
			entry: 'saw',
			controls: ['enable', 'frequency', 'antialias'],
			initial: { enable: 1, frequency: 0.35, antialias: 1 }
		},
		{
			file: 'examples/synth/synth_simple.crm',
			entry: 'simple_lead',
			controls: ['key', 'gate', 'tone'],
			initial: { key: 0.5, gate: 1, tone: 0.5 }
		},
		{
			file: 'examples/synth/synth_mono.crm',
			entry: 'mono_bass',
			controls: ['key', 'gate', 'tone', 'wheel'],
			initial: { key: 0.5, gate: 1, tone: 0.55, wheel: 0.25 }
		},
		{
			file: 'examples/synth/synth_simple.crm',
			entry: 'synth_simple',
			controls: [
				'note', 'gate', 'volume', 'master_tune', 'portamento', 'pulse_width',
				'cutoff', 'resonance', 'attack', 'decay', 'sustain', 'release'
			],
			initial: {
				note: 69, gate: 0, volume: 50, master_tune: 440, portamento: 0, pulse_width: 50,
				cutoff: 20000, resonance: 0, attack: 2, decay: 2, sustain: 100, release: 2
			}
		},
		{
			file: 'examples/synth/synth_mono.crm',
			entry: 'synth_mono',
			controls: [
				'note', 'gate', 'pitch_bend', 'mod_wheel',
				'volume', 'master_tune', 'portamento', 'mod_mix',
				'vco1_mod', 'vco1_coarse', 'vco1_fine', 'vco1_wave', 'vco1_pw', 'vco1_level',
				'vco2_mod', 'vco2_coarse', 'vco2_fine', 'vco2_wave', 'vco2_pw', 'vco2_level',
				'vco3_kbd_ctrl', 'vco3_coarse', 'vco3_fine', 'vco3_wave', 'vco3_pw', 'vco3_level',
				'noise_color', 'noise_level', 'vcf_mod', 'vcf_kbd_ctrl',
				'vcf_cutoff', 'vcf_resonance', 'vcf_contour',
				'vcf_attack', 'vcf_decay', 'vcf_sustain', 'vcf_release',
				'vca_attack', 'vca_decay', 'vca_sustain', 'vca_release', 'a440'
			],
			initial: {
				note: 69, gate: 0, pitch_bend: 0, mod_wheel: 0,
				volume: 50, master_tune: 440, portamento: 0, mod_mix: 0,
				vco1_mod: 0, vco1_coarse: 0, vco1_fine: 0, vco1_wave: 1, vco1_pw: 50, vco1_level: 100,
				vco2_mod: 0, vco2_coarse: 0, vco2_fine: 0, vco2_wave: 1, vco2_pw: 50, vco2_level: 0,
				vco3_kbd_ctrl: 1, vco3_coarse: 0, vco3_fine: 0, vco3_wave: 1, vco3_pw: 50, vco3_level: 0,
				noise_color: 1, noise_level: 0, vcf_mod: 0, vcf_kbd_ctrl: 1,
				vcf_cutoff: 20000, vcf_resonance: 0, vcf_contour: 0,
				vcf_attack: 0, vcf_decay: 0, vcf_sustain: 100, vcf_release: 0,
				vca_attack: 2, vca_decay: 2, vca_sustain: 100, vca_release: 2, a440: 0
			}
		}
	],

	wdf: [
		{
			file: 'examples/wdf/rc_lowpass.crm',
			entry: 'rc_lowpass',
			controls: ['cutoff'],
			initial: { cutoff: 0.5 }
		},
		{
			file: 'examples/wdf/rc_lowpass.crm',
			entry: 'rc_lowpass3',
			controls: ['cutoff'],
			initial: { cutoff: 0.5 }
		},
		{
			file: 'examples/wdf/rc_highpass.crm',
			entry: 'rc_highpass',
			controls: ['cutoff'],
			initial: { cutoff: 0.5 }
		},
		{
			file: 'examples/wdf/rl_split.crm',
			entry: 'rl_split',
			controls: ['cutoff'],
			initial: { cutoff: 0.5 }
		},
		{
			file: 'examples/wdf/allpass.crm',
			entry: 'allpass',
			controls: ['cutoff'],
			initial: { cutoff: 0.5 }
		},
		{
			file: 'examples/wdf/series_rlc.crm',
			entry: 'series_rlc',
			controls: ['frequency', 'q'],
			initial: { frequency: 0.35, q: 0.5 }
		},
		{
			file: 'examples/wdf/parallel_rlc.crm',
			entry: 'parallel_rlc',
			controls: ['frequency', 'q'],
			initial: { frequency: 0.35, q: 0.5 }
		},
		{
			file: 'examples/wdf/lc_ladder.crm',
			entry: 'lc_ladder',
			controls: ['cutoff'],
			initial: { cutoff: 0.35 }
		},
		{
			file: 'examples/wdf/guitar_pickup.crm',
			entry: 'guitar_pickup',
			controls: ['tone'],
			initial: { tone: 0.04 }
		},
		{
			file: 'examples/wdf/mass_spring_damper.crm',
			entry: 'mass_spring_damper',
			controls: ['frequency', 'damping'],
			initial: { frequency: 0.2, damping: 0.3 }
		}
	],

	analog: [
		{
			file: 'examples/analog/inv_distortion.crm',
			entry: 'inv_distortion',
			controls: ['dist'],
			initial: { dist: 0.8 }
		},
		{
			file: 'examples/analog/noninv_distortion.crm',
			entry: 'noninv_distortion',
			controls: ['dist'],
			initial: { dist: 0.7 }
		},
		{
			file: 'examples/analog/diode_clipper.crm',
			entry: 'diode_clipper',
			controls: [],
			initial: {}
		},
		{
			file: 'examples/analog/common_collector.crm',
			entry: 'common_collector',
			controls: [],
			initial: {}
		},
		{
			file: 'examples/analog/buchla_lpg.crm',
			entry: 'buchla_lpg',
			controls: ['offset', 'trim', 'fb', 'mode', 'fbnorm', 'nl'],
			initial: { offset: 0, trim: 0.5, fb: 0.7, mode: 1, fbnorm: 1, nl: 1 }
		},
		{
			file: 'examples/analog/pluck.crm',
			entry: 'pluck',
			controls: ['speed', 'strike', 'decay', 'resonance', 'dry'],
			initial: { speed: 0.4, strike: 0.8, decay: 0.36, resonance: 0.7, dry: 0 }
		}
	],

	patches: [
		{
			file: 'examples/patches/guitar_rig.crm',
			entry: 'guitar_rig',
			controls: ['pedal', 'amount', 'cabinet'],
			initial: { pedal: 1, amount: 65, cabinet: 1 }
		},
		{
			file: 'examples/patches/auto_wah.crm',
			entry: 'auto_wah',
			controls: ['position', 'sensitivity'],
			initial: { position: 0.1, sensitivity: 2 }
		},
		{
			file: 'examples/patches/clipper.crm',
			entry: 'clipper',
			controls: ['drive', 'diodes'],
			initial: { drive: 6, diodes: 1 }
		},
		{
			file: 'examples/patches/sidechain.crm',
			entry: 'sidechain',
			controls: ['bpm', 'release'],
			initial: { bpm: 115, release: 120 }
		},
		{
			file: 'examples/patches/spring.crm',
			entry: 'spring',
			controls: ['rate', 'pitch', 'damping'],
			initial: { rate: 3, pitch: 250, damping: 0.012 }
		}
	]
}

for (const [group, examples] of Object.entries(groups)) {
	for (const example of examples) {
		if (Object.hasOwn(exports, example.entry))
			throw new Error('Duplicate example: ' + example.entry)
		exports[example.entry] = { group, ...example }
	}
}
