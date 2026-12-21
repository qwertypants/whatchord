#version 300 es
precision highp float;
in vec2 uv;
in vec3 normal;
in float opacity;
uniform highp int part;
uniform vec3 tint;
out vec4 color;
uniform sampler2D waves;
uniform sampler2D grain;
uniform float aspect, time, hue, swell, light, flow;
uniform vec3 pools[10], poolColors[10];
uniform vec3 waterColors[4];
uniform vec2 currentHueRange;

vec3 pigment(float h) {
  vec3 c = 0.5 + 0.5 * cos(6.28318 * (h + vec3(0., -0.33333, 0.33333)));
  return 0.035 + c * c;
}

vec3 currentPigment(float h) {
  if (currentHueRange.y > 0.) h = currentHueRange.x + currentHueRange.y * sin(6.28318 * h);
  return pigment(h);
}

// Smooth, tileable currents from independent bands of moving noise.
vec2 eddy(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return texture(grain, (i + f*f*(3.-2.*f) + 0.5) / 128.).rg - 0.5;
}

vec3 ocean(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(aspect, 1.55);
  float t = time * 0.13;
  vec2 drift = vec2(t * 0.58, -t * 0.35);
  vec2 big = eddy(p * 2.2 + drift);
  vec2 curl = eddy(4.8*p + big * 1.4 - drift.yx);
  vec2 q = p + 0.13 * big + 0.064 * curl;
  vec2 fine = eddy(q * vec2(12., 19.) + drift);
  vec2 small = eddy(q * vec2(37., 53.) - drift + fine);
  vec2 chop = big * 0.48 + curl * 0.34 + fine * 0.17 + small * 0.075;
  vec2 cell = 1.0 / vec2(textureSize(waves, 0));
  vec2 st = uv + chop * vec2(0.017/aspect, 0.009);
  float h = texture(waves, st).r - 0.502;
  float l = texture(waves, st - vec2(cell.x, 0)).r - 0.502;
  float r = texture(waves, st + vec2(cell.x, 0)).r - 0.502;
  float u = texture(waves, st - vec2(0, cell.y)).r - 0.502;
  float d = texture(waves, st + vec2(0, cell.y)).r - 0.502;
  vec2 slope = vec2(l-r, u-d);
  float crest = clamp(5. * length(slope) + 5. * abs(4.*h-l-r-u-d), 0., 1.);
  vec2 n = chop * (0.53 + 0.23*swell) + slope * 2.6;
  vec2 deep = q + n * 0.15;
  deep.x += flow * 0.18 * sin(deep.y * 5. + t);
  float ribbon = deep.y + 0.17*sin(deep.x*4. + t) + 0.23 * cos(deep.x*2.3 - 1.4*t);
  float band = exp(-4.0 * ribbon*ribbon);
  vec3 tide = currentPigment(hue + 0.29*deep.x + 0.52*ribbon + big.y*0.3);
  vec3 sea = mix(waterColors[0], waterColors[1], smoothstep(-0.5,0.65,big.x + curl.y*0.5 + ribbon*0.42));
  vec3 dye = mix(sea, tide, 0.18 + 0.64*swell);
  vec3 under = vec3(0.);
  for (int i=0; i<10; ++i) {
    vec3 a = pools[i];
    if (a.z <= 0.) break;
    vec2 v = (uv-a.xy)*vec2(aspect,1.55) + n*0.102 + big*0.05;
    under += poolColors[i] * a.z / (1.+max(32.,25./aspect)*dot(v,v));
  }
  under /= max(1., dot(under,vec3(0.58)));
  // Focus the transmitted light in thin, moving seams below the surface.
  vec2 z = deep*10.0 + 0.72*fine;
  z += sin(z.yx*1.6 + t*2.0) * 0.55;
  float lens = abs(sin(z.x + t) + sin(z.y - t) + cos((z.x+z.y)*0.8+t));
  float caustic = 0.045/(0.055 + lens*lens*5.);
  vec3 base = waterColors[2] + (0.13+0.26*band+0.52*swell) * dye;
  base += under * 0.66 + caustic * (0.19+0.44*light) * (dye + under);
  base *= 0.71 + 0.4 * sin(ribbon*14. + t + 1.6*curl.x) + caustic*0.32;
  // Reflect streaks of sky and pinpoint highlights in the disturbed surface.
  vec2 sky = p + n * 1.7;
  float line = sky.y + 0.14*sin(sky.x*4.1+t) - 0.08;
  float sheen = 0.002 / (0.002 + line*line);
  float sparkle = pow(sheen, 7.) * smoothstep(0.12,0.52,small.x+fine.y*0.5);
  vec3 rim = mix(waterColors[3], currentPigment(hue + 0.48 + sky.x*0.33), 0.38 + 0.55*swell);
  base += (0.16 + 0.46*light) * sheen * (rim + 0.22) + sparkle * 1.8;
  base += crest * (0.18 + 0.9*smoothstep(-0.1,0.14,n.y)) * (rim + 1.45*under + 0.10);
  base += pow(max(0., 1.-abs(line)*3.), 20.) * crest * 2.5;
  float shade = smoothstep(0.,0.29,uv.y) * (1. - smoothstep(0.70,1.06,uv.y)*0.78);
  base *= (0.11+0.89*shade) * (1.-0.84*dot(uv-0.5,uv-0.5));
  return 1. - exp(-base*1.56);
}

void main() {
  if (part == 0) {
    color = vec4(ocean(uv), 1.);
    return;
  }
  vec3 eye = vec3(0., 0.764, 0.645);
  vec3 N = normalize(normal);
  float facing = dot(eye,N);
  if (facing < 0. || opacity <= 0.) discard;
  vec3 ray = reflect(-eye,N);
  vec3 bent = refract(-eye,N,1./1.333);
  vec2 offset = vec2(bent.x, 0.645*bent.y - 0.764*bent.z);
  vec3 water = ocean(uv + 0.16 * offset / vec2(aspect,1.));
  float fresnel = 0.02 + 0.98*pow(1.-min(facing,1.),5.);
  // Curved reflections of the bright sky, dark horizon and water below.
  float horizon = ray.z + 0.16 * ray.x;
  float strip = 1. - smoothstep(0.015,0.085,abs(horizon-0.31));
  float key = pow(max(0.,dot(ray,normalize(vec3(-0.61,0.58,0.56)))),24.);
  float edge = pow(max(0.,dot(ray,normalize(vec3(0.87,-0.44,0.18)))),42.);
  vec3 sky = mix(tint*0.22, vec3(0.62,0.81,0.96),smoothstep(0.13,0.80,horizon));
  float lens = smoothstep(-0.91,-0.54,horizon) * (1.-smoothstep(-0.39,-0.14,horizon));
  vec3 glass = mix(water * (0.23 + 0.58*smoothstep(-0.25,0.16,horizon) + 0.76*lens), sky, 0.11 + 0.85*fresnel);
  float side = pow(max(0.,dot(ray,normalize(vec3(-0.78,0.24,-0.57)))),19.);
  glass += (0.11 + 0.16*ray.x + 0.12*lens)*tint;
  glass += (0.41*strip + 1.3*key + edge + 0.83*side)*vec3(0.91,0.98,1.);
  color = vec4(glass,opacity);
}
