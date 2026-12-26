// 以第二版坐姿原图的像素定位肩胸。网格只在顶点上求形变，纹理始终取自同一张原图。
const columns = 48;
const rows = 36;
const cycleSeconds = 4.8;
const vertex = `#version 300 es
uniform float breath;
out vec2 uv;
const int columns = ${columns};
const vec2 grid = vec2(float(columns), ${rows}.0);
const vec2 corner[6] = vec2[6](
  vec2(0,0), vec2(1,0), vec2(0,1), vec2(0,1), vec2(1,0), vec2(1,1)
);
void main() {
  int cell = gl_VertexID / 6;
  uv = (vec2(cell % columns, cell / columns) + corner[gl_VertexID % 6]) / grid;
  vec2 size = vec2(1448., 1086.);
  vec2 p = uv * size;
  float x = p.x - 944.;
  float lateral = 1. - smoothstep(185., 445., abs(x));
  float torso = lateral * (1. - smoothstep(452., 815., p.y));
  float chest = (p.y - 530.) / 134.;
  float ribs = exp(-chest * chest) * torso;
  // 肩胸承担主要起伏，头部只轻微跟随，发顶和膝上的双手保持原位。
  float lift = (.31 * torso + 1.05 * ribs) * smoothstep(0., 130., p.y);
  vec2 offset = vec2(x * .0036 * ribs, -lift);
  vec2 position = uv + offset * breath / size;
  gl_Position = vec4(position * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D portrait;
in vec2 uv;
out vec4 color;
void main() {
  color = texture(portrait, uv);
}`;

export function createPortraitBreath(canvas: HTMLCanvasElement, image: HTMLImageElement) {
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
      [gl.VERTEX_SHADER, vertex],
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
    const breath = gl.getUniformLocation(program, "breath");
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
        gl.drawArrays(gl.TRIANGLES, 0, columns * rows * 6);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    console.warn("桌面立绘已回退至静态显示", error);
  }
}
