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
`
