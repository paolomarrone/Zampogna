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
`
