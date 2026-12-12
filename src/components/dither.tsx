"use client";

import { useEffect, useRef } from "react";

const vertexShaderSource = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const fragmentShaderSource = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_waveSpeed;
uniform float u_waveFrequency;
uniform float u_waveAmplitude;
uniform vec3 u_waveColor;
uniform vec2 u_mousePos;
uniform int u_enableMouseInteraction;
uniform float u_mouseRadius;
uniform float u_colorNum;
uniform float u_pixelSize;

vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec2 fade(vec2 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

float cnoise(vec2 P) {
  vec4 Pi = floor(P.xyxy) + vec4(0.0, 0.0, 1.0, 1.0);
  vec4 Pf = fract(P.xyxy) - vec4(0.0, 0.0, 1.0, 1.0);
  Pi = mod289(Pi);
  vec4 ix = Pi.xzxz;
  vec4 iy = Pi.yyww;
  vec4 fx = Pf.xzxz;
  vec4 fy = Pf.yyww;
  vec4 i = permute(permute(ix) + iy);
  vec4 gx = fract(i * (1.0 / 41.0)) * 2.0 - 1.0;
  vec4 gy = abs(gx) - 0.5;
  vec4 tx = floor(gx + 0.5);
  gx = gx - tx;
  vec2 g00 = vec2(gx.x, gy.x);
  vec2 g10 = vec2(gx.y, gy.y);
  vec2 g01 = vec2(gx.z, gy.z);
  vec2 g11 = vec2(gx.w, gy.w);
  vec4 norm = taylorInvSqrt(vec4(dot(g00, g00), dot(g01, g01), dot(g10, g10), dot(g11, g11)));
  g00 *= norm.x;
  g01 *= norm.y;
  g10 *= norm.z;
  g11 *= norm.w;
  float n00 = dot(g00, vec2(fx.x, fy.x));
  float n10 = dot(g10, vec2(fx.y, fy.y));
  float n01 = dot(g01, vec2(fx.z, fy.z));
  float n11 = dot(g11, vec2(fx.w, fy.w));
  vec2 fade_xy = fade(Pf.xy);
  vec2 n_x = mix(vec2(n00, n01), vec2(n10, n11), fade_xy.x);
  return 2.3 * mix(n_x.x, n_x.y, fade_xy.y);
}

const int OCTAVES = 4;

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 1.0;
  float freq = u_waveFrequency;
  for (int i = 0; i < OCTAVES; i++) {
    value += amp * abs(cnoise(p));
    p *= freq;
    amp *= u_waveAmplitude;
  }
  return value;
}

float pattern(vec2 p) {
  vec2 p2 = p - u_time * u_waveSpeed;
  return fbm(p + fbm(p2));
}

float bayer2(vec2 a) {
  a = floor(mod(a, 2.0));
  return mod(3.0 * a.x + 2.0 * a.y, 4.0);
}

float bayer8(vec2 cell) {
  vec2 p = floor(mod(cell, 8.0));
  return (bayer2(p) * 16.0 + bayer2(floor(p * 0.5)) * 4.0 + bayer2(floor(p * 0.25))) / 64.0;
}

vec3 dither(vec2 cell, vec3 color) {
  float threshold = bayer8(cell) - 0.25;
  float stepSize = 1.0 / (u_colorNum - 1.0);
  color += threshold * stepSize;
  color = clamp(color - 0.2, 0.0, 1.0);
  return floor(color * (u_colorNum - 1.0) + 0.5) / (u_colorNum - 1.0);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy / u_pixelSize);
  vec2 uv = (cell * u_pixelSize) / u_resolution;
  uv -= 0.5;
  uv.x *= u_resolution.x / u_resolution.y;

  float f = pattern(uv);
  if (u_enableMouseInteraction == 1) {
    vec2 mouseNDC = (u_mousePos / u_resolution - 0.5) * vec2(1.0, -1.0);
    mouseNDC.x *= u_resolution.x / u_resolution.y;
    float dist = length(uv - mouseNDC);
    float effect = 1.0 - smoothstep(0.0, u_mouseRadius, dist);
    f -= 0.5 * effect;
  }

  vec3 col = clamp(mix(vec3(0.0), u_waveColor, f), 0.0, 1.0);
  gl_FragColor = vec4(dither(cell, col), 1.0);
}
`;

export type DitherProps = {
  waveSpeed?: number;
  waveFrequency?: number;
  waveAmplitude?: number;
  waveColor?: [number, number, number];
  colorNum?: number;
  pixelSize?: number;
  disableAnimation?: boolean;
  enableMouseInteraction?: boolean;
  mouseRadius?: number;
};

type Uniforms = {
  resolution: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  waveSpeed: WebGLUniformLocation | null;
  waveFrequency: WebGLUniformLocation | null;
  waveAmplitude: WebGLUniformLocation | null;
  waveColor: WebGLUniformLocation | null;
  mousePos: WebGLUniformLocation | null;
  enableMouseInteraction: WebGLUniformLocation | null;
  mouseRadius: WebGLUniformLocation | null;
  colorNum: WebGLUniformLocation | null;
  pixelSize: WebGLUniformLocation | null;
};

type GlState = {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  uniforms: Uniforms;
};

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function activateProgram(gl: WebGLRenderingContext, program: WebGLProgram) {
  const method: "useProgram" = "useProgram";
  gl[method](program);
}

function initGl(canvas: HTMLCanvasElement): GlState | null {
  const options: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
  };
  const gl =
    canvas.getContext("webgl2", options) ?? canvas.getContext("webgl", options);
  if (!gl) return null;

  const vert = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );

  const posLoc = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  activateProgram(gl, program);

  const uniforms: Uniforms = {
    resolution: gl.getUniformLocation(program, "u_resolution"),
    time: gl.getUniformLocation(program, "u_time"),
    waveSpeed: gl.getUniformLocation(program, "u_waveSpeed"),
    waveFrequency: gl.getUniformLocation(program, "u_waveFrequency"),
    waveAmplitude: gl.getUniformLocation(program, "u_waveAmplitude"),
    waveColor: gl.getUniformLocation(program, "u_waveColor"),
    mousePos: gl.getUniformLocation(program, "u_mousePos"),
    enableMouseInteraction: gl.getUniformLocation(
      program,
      "u_enableMouseInteraction",
    ),
    mouseRadius: gl.getUniformLocation(program, "u_mouseRadius"),
    colorNum: gl.getUniformLocation(program, "u_colorNum"),
    pixelSize: gl.getUniformLocation(program, "u_pixelSize"),
  };

  return { gl, program, buffer, uniforms };
}

export default function Dither({
  waveSpeed = 0.05,
  waveFrequency = 3,
  waveAmplitude = 0.3,
  waveColor = [0.5, 0.35, 0.85],
  colorNum = 4,
  pixelSize = 2,
  disableAnimation = false,
  enableMouseInteraction = true,
  mouseRadius = 1,
}: DitherProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({
    waveSpeed,
    waveFrequency,
    waveAmplitude,
    waveColor,
    colorNum,
    pixelSize,
    disableAnimation,
    enableMouseInteraction,
    mouseRadius,
  });
  const mouseRef = useRef({ x: 0, y: 0 });
  const elapsedRef = useRef(0);
  const controllerRef = useRef<{ sync: () => void } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let state = initGl(canvas);
    let rafId = 0;
    let lastNow = 0;

    const resize = () => {
      const width = Math.max(1, Math.floor(canvas.clientWidth));
      const height = Math.max(1, Math.floor(canvas.clientHeight));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (state) {
        state.gl.viewport(0, 0, canvas.width, canvas.height);
      }
    };

    const draw = () => {
      if (!state || state.gl.isContextLost()) return;
      const { gl, uniforms } = state;
      const p = propsRef.current;
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, elapsedRef.current);
      gl.uniform1f(uniforms.waveSpeed, p.waveSpeed);
      gl.uniform1f(uniforms.waveFrequency, p.waveFrequency);
      gl.uniform1f(uniforms.waveAmplitude, p.waveAmplitude);
      gl.uniform3f(
        uniforms.waveColor,
        p.waveColor[0],
        p.waveColor[1],
        p.waveColor[2],
      );
      gl.uniform2f(uniforms.mousePos, mouseRef.current.x, mouseRef.current.y);
      gl.uniform1i(
        uniforms.enableMouseInteraction,
        p.enableMouseInteraction ? 1 : 0,
      );
      gl.uniform1f(uniforms.mouseRadius, p.mouseRadius);
      gl.uniform1f(uniforms.colorNum, p.colorNum);
      gl.uniform1f(uniforms.pixelSize, p.pixelSize);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      if (lastNow > 0) {
        const delta = Math.min((now - lastNow) / 1000, 0.1);
        elapsedRef.current += delta;
      }
      lastNow = now;
      draw();
      rafId = window.requestAnimationFrame(tick);
    };

    const sync = () => {
      stopLoop();
      if (!state) return;
      if (document.hidden) return;
      if (propsRef.current.disableAnimation) {
        draw();
        return;
      }
      lastNow = performance.now();
      draw();
      rafId = window.requestAnimationFrame(tick);
    };

    controllerRef.current = { sync };
    resize();
    sync();

    const observer = new ResizeObserver(() => {
      resize();
      draw();
    });
    observer.observe(canvas);

    const onVisibilityChange = () => {
      sync();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      stopLoop();
    };

    const onContextRestored = () => {
      state = initGl(canvas);
      resize();
      sync();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    return () => {
      controllerRef.current = null;
      stopLoop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      if (state) {
        state.gl.deleteBuffer(state.buffer);
        state.gl.deleteProgram(state.program);
      }
    };
  }, []);

  useEffect(() => {
    propsRef.current = {
      waveSpeed,
      waveFrequency,
      waveAmplitude,
      waveColor,
      colorNum,
      pixelSize,
      disableAnimation,
      enableMouseInteraction,
      mouseRadius,
    };
    controllerRef.current?.sync();
  }, [
    waveSpeed,
    waveFrequency,
    waveAmplitude,
    waveColor,
    colorNum,
    pixelSize,
    disableAnimation,
    enableMouseInteraction,
    mouseRadius,
  ]);

  useEffect(() => {
    if (!enableMouseInteraction) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current.x = e.clientX - rect.left;
      mouseRef.current.y = e.clientY - rect.top;
      if (propsRef.current.disableAnimation) {
        controllerRef.current?.sync();
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [enableMouseInteraction]);

  return <canvas ref={canvasRef} className="block h-full w-full" />;
}
