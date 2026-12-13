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
`
