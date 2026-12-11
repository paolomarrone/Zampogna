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
`
