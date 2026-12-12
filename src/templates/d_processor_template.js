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
`
