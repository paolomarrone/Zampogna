module.exports = `function [{{=it.outputs.join(', ')}}] = {{=it.class_name}}({{=it.audio_inputs.join(', ')}}{{?it.audio_inputs.length > 0}},{{??}}{{=it.nSamples}},{{?}} fs{{?it.control_inputs.length > 0}},{{?}} {{=it.control_inputs.join(', ')}})

  % constants

  {{~it.constant_rate:c}}{{=c}};
  {{~}}

  % declarations
  {{~it.state:d}}
  {{=d}} = 0;{{~}}

  % fs

  {{~it.sampling_rate:s}}{{=it.statement(s, 1)}}
  {{~}}


  % control coefficients

  {{~it.controls_rate:c}} 
  % {{=c.label}}
  {{~c.stmts: s}}
  {{=it.statement(s, 1)}}{{~}}
  {{~}}
  

  
  % init delay

  {{~it.reset:r}}{{=r}};
  {{~}}
  
  
  for {{=it.index}} = 1:{{?it.audio_inputs.length > 0}}length({{=it.audio_inputs[0]}}){{??}}{{=it.nSamples}}{{?}}

    % audio rate

    {{~it.audio_rate: a}}
    {{=it.statement(a, 2)}}{{~}}

    % delay updates
    
    {{~it.delay_updates:u}}{{=u}};
    {{~}}

    % output

    {{~it.output_updates:u}}
    {{=u}};{{~}}
    
  endfor

endfunction
`
