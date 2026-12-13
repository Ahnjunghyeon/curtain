const vertexShader = 'attribute vec2 position; void main() { gl_Position = vec4(position, 0., 1.); }';

const fabricShader = `precision highp float;
uniform vec2 size;
uniform vec3 motion;
uniform sampler2D textile;
uniform float edge;
void main() {
  float p = motion.x, lag = motion.y, density = motion.z;
  float t = 1. - gl_FragCoord.y / size.y;
  float dist = abs(2. * t - 1.);
  float sway = lag * dist * dist * (.6 + .65*t);
  float d = gl_FragCoord.x / density - edge - sway;
  if (d < 0.) {
    float shadow = max(0., 1. + d / 26.);
    gl_FragColor = vec4(.1,.06,.02,.38*shadow*shadow);
    return;
  }
  float width = size.x / density;
  float u = d / width;
  // The leading pleats stretch first. The far folds bunch up near the rail.
  float tension = (1. - p) * smoothstep(0., .16, p);
  float phase = d / (13. + 9.*p) + 1.5*t + sway*.013;
  float depth = sin(phase);
  float offset = (tension * 3.5 * depth + lag * .14 * t) * smoothstep(0., 45., d);
  vec2 uv = vec2(u + offset/width, t + .006*tension*cos(phase));
  vec3 color = texture2D(textile, uv).rgb;
  color *= 1. + tension * (.14 * depth - .07 * cos(phase * 2.));
  color *= .74 + .26 * smoothstep(0., 4., d);
  if (abs(d - 16.) < .8 && mod(t*size.y/density, 7.) < 4.)
    color = mix(color, vec3(.83,.65,.42),.53);
  gl_FragColor = vec4(color,1.);
}
`;

export function attachLinen(canvas, fallback, repaint) {
  let gl, program, buffer, texture, sizeUniform, motionUniform, edgeUniform;
  let shaders = [];
  let selected = 'teal';
  let disposed = false, unavailable = false, pending = null;
  let releaseTimer;

  function release() {
    clearTimeout(releaseTimer);
    if (pending) pending.onload = pending.onerror = null;
    pending = null;
    if (texture) gl.deleteTexture(texture);
    texture = null;
  }

  function onLost(event) {
    event.preventDefault();
    unavailable = true;
    release();
    repaint();
  }
  canvas.addEventListener('webglcontextlost', onLost);

  function init() {
    gl = canvas.getContext('webgl', {
      alpha: true, premultipliedAlpha: false, antialias: false, depth: false, stencil: false,
    });
    if (!gl) { unavailable = true; return; }
    try {
      shaders = [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fabricShader]].map(([kind, source]) => {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
      });
      program = gl.createProgram();
      for (const shader of shaders) gl.attachShader(program, shader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      sizeUniform = gl.getUniformLocation(program, 'size');
      motionUniform = gl.getUniformLocation(program, 'motion');
      edgeUniform = gl.getUniformLocation(program, 'edge');
    } catch (error) {
      unavailable = true;
      console.warn(error);
    }
  }

  function load() {
    const image = new Image();
    pending = image;
    image.onload = () => {
      if (disposed || image !== pending || unavailable) return;
      pending = null;
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      repaint();
    };
    image.onerror = () => { unavailable = true; pending = null; };
    image.src = '/' + selected + '.webp';
  }

  return {
    select(key) {
      if (selected !== key) release();
      selected = key;
      fallback.dataset.theme = selected;
      repaint();
    },
    draw({ progress, lag, edge, moving, width, height }) {
      clearTimeout(releaseTimer);
      if (!moving) {
        canvas.hidden = true;
        fallback.hidden = progress === 0;
        fallback.style.clipPath = 'none';
        fallback.style.setProperty('--edge', '0px');
        if (canvas.width > 1) canvas.width = canvas.height = 1;
        if (texture || pending) releaseTimer = setTimeout(release, 1500);
        return;
      }
      if (!gl && !unavailable) init();
      if (!unavailable && !texture && !pending) load();
      if (!texture || unavailable) {
        canvas.hidden = true;
        fallback.hidden = false;
        const top = edge + .6 * lag;
        const bottom = edge + 1.25 * lag;
        fallback.style.clipPath = 'polygon(' + top + 'px 0,100% 0,100% 100%,' + bottom + 'px 100%,' + edge + 'px 50%)';
        fallback.style.setProperty('--edge', Math.max(0, edge) + 'px');
        return;
      }
      canvas.hidden = false;
      fallback.hidden = true;
      const density = Math.min(devicePixelRatio || 1, 1.5, 1920 / width, 1200 / height);
      const w = Math.max(1, Math.round(width * density));
      const h = Math.max(1, Math.round(height * density));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(sizeUniform, w, h);
      gl.uniform3f(motionUniform, progress, lag, w / width);
      gl.uniform1f(edgeUniform, edge);
      const left = Math.max(0, Math.floor((edge - 28 - Math.abs(lag) * 1.25) * w / width));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, 0, w - left, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose() {
      disposed = true;
      release();
      canvas.removeEventListener('webglcontextlost', onLost);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      for (const shader of shaders) gl.deleteShader(shader);
    },
  };
}
