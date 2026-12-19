#version 300 es
out vec2 uv;
out vec3 normal;
out float opacity;
uniform int part;
uniform vec4 profile[49];
uniform vec4 placement;
uniform vec4 shape;
uniform vec4 bead;

void main() {
  if (part == 0) {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    uv = vec2(p.x, 1. - p.y);
    gl_Position = vec4(p * 2. - 1., 0., 1.);
    normal = vec3(0.,0.,1.);
    opacity = 1.;
    return;
  }
  // Draw the far half from the outside in, then the near half from the
  // axis out. Each instance sweeps a strip between two neighboring rings.
  int count = part == 1 ? 48 : 20;
  int row = gl_InstanceID - count + (gl_VertexID & 1);
  float a = float(gl_VertexID / 2) * 3.14159265 / 32.;
  vec2 radial = vec2(cos(a), sin(a) * (gl_InstanceID < count ? -1. : 1.));
  float seed = shape.x;
  float phase = shape.y;
  vec4 meridian = profile[abs(row)];
  float r = meridian.x;
  float z = meridian.y;
  normal = vec3(radial * meridian.z, meridian.w);
  opacity = smoothstep(0., 0.19, shape.z) * (1. - smoothstep(0.42, 1., r / shape.w));
  float lean = 0.038 * sin(seed);
  if (part == 2) {
    float b = float(abs(row)) * 3.14159265 / 20.;
    float s = sin(b), c = cos(b);
    float stretch = bead.z, taper = bead.w;
    // Narrow the waist as the bead lengthens and bend the highlights with it.
    float width = inversesqrt(stretch);
    r = bead.x * width * s * (1. + taper*c);
    z = bead.y + bead.x * stretch * c;
    normal = vec3(radial * stretch * s, width * (c + taper*(c*c - s*s)));
    opacity = smoothstep(-0.15, 0.17, z);
  } else {
    float wave = sin(3.*a + seed + z*0.84 + phase*7.);
    r *= 1. + 0.028 * wave;
    normal.xy += 0.042 * wave * radial;
  }
  vec2 xy = radial * r;
  xy.x += lean*z;
  uv = placement.xy + placement.zw * vec2(xy.x, 0.645*xy.y - 0.764*z);
  gl_Position = vec4(uv * vec2(2.,-2.) + vec2(-1.,1.), 0., 1.);
}
