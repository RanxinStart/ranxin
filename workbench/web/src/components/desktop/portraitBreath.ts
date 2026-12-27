import type { DesktopPortraitId } from "@shared/preferences";

// 每张立绘按原图像素定位肩胸和发束，切换时只编译当前立绘的形变。
const columns = 48;
const rows = 36;
const cycleSeconds = 4.8;
const motion = {
  silver: `
  float x = p.x - 944.;
  float lateral = 1. - smoothstep(185., 445., abs(x));
  float torso = lateral * (1. - smoothstep(452., 815., p.y));
  float chest = (p.y - 530.) / 134.;
  float ribs = exp(-chest * chest) * torso;
  float lift = (.31 * torso + 1.05 * ribs) * smoothstep(0., 130., p.y);
  vec2 offset = vec2(x * .0036 * ribs, -lift);
  // 按两侧袖线和裙摆收窄活动区，发根、衣服和贴画框的发梢保持稳定。
  float right = step(0., x);
  float innerEdge = mix(210. + .60 * max(p.y - 540., 0.), 252. + .38 * max(p.y - 740., 0.), right);
  float hair = smoothstep(innerEdge, innerEdge + 125., abs(x))
    * smoothstep(350., 680., p.y) * (1. - smoothstep(850., 1000., p.y))
    * (1. - smoothstep(1370., size.x, p.x));
  float delay = .0025 * (p.y - 350.) + .65 * right;
  vec2 direction = vec2(1., mix(.24, -.24, right));`,
  reader: `
  // 胸前蝴蝶结随肩胸起伏，帽顶与腰线以下的手和书固定。
  float x = p.x - 1120.;
  float torso = (1. - smoothstep(155., 350., abs(x))) * (1. - smoothstep(438., 665., p.y));
  float chest = (p.y - 470.) / 108.;
  float ribs = exp(-chest * chest) * torso;
  float lift = (.29 * torso + .99 * ribs) * smoothstep(0., 144., p.y);
  vec2 offset = vec2(x * .0036 * ribs, -lift);
  // 左侧长发横向展开，沿披风上缘收束；右侧发束顺肩垂落。
  float cape = 710. - .16 * max(0., p.x - 280.) - .52 * max(0., p.x - 650.);
  float leftLock = (1. - smoothstep(640., 945., p.x)) * smoothstep(254., 408., p.y)
    * (1. - smoothstep(cape - 105., cape, p.y));
  float rightLock = smoothstep(0., 92., p.x - 1235. - .44 * (p.y - 260.))
    * smoothstep(248., 460., p.y) * (1. - smoothstep(610., 741., p.y));
  float hair = leftLock + rightLock;
  float right = step(0., x);
  float delay = mix((945. - p.x) * .0027, .6 + (p.y - 260.) * .0025, right);
  vec2 direction = mix(vec2(.48, .88), vec2(1., -.26), right);`,
} satisfies Record<DesktopPortraitId, string>;

function vertex(id: DesktopPortraitId) {
  return `#version 300 es
uniform float breath;
uniform float time;
uniform vec2 size;
out vec2 uv;
const int columns = ${columns};
const vec2 grid = vec2(float(columns), ${rows}.0);
const vec2 corner[6] = vec2[6](
  vec2(0,0), vec2(1,0), vec2(0,1), vec2(0,1), vec2(1,0), vec2(1,1)
);
void main() {
  int cell = gl_VertexID / 6;
  uv = (vec2(cell % columns, cell / columns) + corner[gl_VertexID % 6]) / grid;
  vec2 p = uv * size;
  ${motion[id]}
  float drift = 1.84 * sin(.93 * time - delay) + .56 * sin(1.61 * time - 1.4 * delay + .009 * x);
  vec2 sway = direction * drift * hair;
  vec2 position = uv + (offset * breath + sway) / size;
  gl_Position = vec4(position * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;
}

const fragment = `#version 300 es
precision highp float;
uniform sampler2D portrait;
in vec2 uv;
out vec4 color;
void main() {
  color = texture(portrait, uv);
}`;

export function createPortraitBreath(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  id: DesktopPortraitId,
) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) return;

  const program = gl.createProgram();
  const texture = gl.createTexture();
  const dispose = () => {
    gl.useProgram(null);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  };

  try {
    if (!program || !texture) throw new Error("无法创建桌面立绘资源");
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex(id)],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("无法创建桌面立绘着色器");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "无法链接桌面立绘程序");
    }
    gl.useProgram(program);
    gl.uniform2f(gl.getUniformLocation(program, "size"), image.naturalWidth, image.naturalHeight);
    const breath = gl.getUniformLocation(program, "breath");
    const time = gl.getUniformLocation(program, "time");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("桌面立绘纹理上传失败");
    return {
      draw(seconds: number) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        // 吸气略快，呼气稍长，换向时自然减速。
        const phase = (seconds * 2 * Math.PI) / cycleSeconds;
        gl.uniform1f(breath, Math.sin(phase + 0.14 * Math.sin(phase)));
        gl.uniform1f(time, seconds);
        gl.drawArrays(gl.TRIANGLES, 0, columns * rows * 6);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    console.warn("桌面立绘已回退至静态显示", error);
  }
}
