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
</script>
</head>
<body>
  <h1>{{=it.class_name}}</h1>
  
  {{~it.control_inputs:c}}
  <label for="{{=c}}">{{=c}}</label>
  <input type="range" id="{{=c}}" name="{{=c}}" min="0" max="1" value="{{=it.defaults[c]}}" step="any"><br>{{~}}

  <button onclick="begin()">Start</button>
</body>
</html>
`
