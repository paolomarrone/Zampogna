module.exports = `{{~it.constant_rate:c}}const {{=c}};
{{~}}

const Plugin = {
	init: function () {
		this.fs = 0;
		this.{{=it.firstRun}} = 1;

		this.{{=it.params}} = [{{=it.control_inputs.map(c => '"' + c + '"').join(", ")}}];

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
		if (this.{{=it.firstRun}} || this.{{=c}} !== this.{{=it.previous[c]}})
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
		this.{{=it.previous[c]}} = this.{{=c}};{{~}}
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
				const value = Number(e.data.value);
				if (this.instance.{{=it.params}}.includes(e.data.id) && Number.isFinite(value))
					this.instance[e.data.id] = value;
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
`
