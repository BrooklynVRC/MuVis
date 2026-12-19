// MuVis — GLSL shaders
// Scene pass renders one of the fractal/generative scenes, mixes in the media
// layer, and blends with a warped copy of the previous frame (Milkdrop-style trails).
// Post pass adds RGB split, mirroring, hue rotation, posterize, vignette, flash.

window.MV = window.MV || {};

MV.SCENES = [
  'Julia Bloom',
  'Mandelbrot Dive',
  'Warp Tunnel',
  'Spectrum Halo',
  'Kaliset Nebula',
  'Liquid Wave',
  'Media Glitch',
  'Apollonian Lace',
];

MV.VERT = `#version 300 es
in vec2 a;
out vec2 v_uv;
void main(){ v_uv = a*.5+.5; gl_Position = vec4(a,0.,1.); }`;

MV.SCENE_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;

uniform vec2 R;
uniform float T;
uniform float uBass, uMid, uHigh, uLevel, uBeat;
uniform sampler2D uPrev, uMedia, uSpec;
uniform float uHasMedia, uMediaAspect, uMediaFlip, uScene;
uniform float uFb, uFbZoom, uFbRot, uFbHue, uWarp, uMediaMix, uMediaLayer, uMediaDisp, uBlend, uPulse;
uniform float uKal, uColorT, uIterJ, uIterM, uIterK, uZoom, uRot;
uniform vec2 uC, uCenter, uK;
uniform vec3 pa, pb, pc, pd;

#define TAU 6.28318530718
#define PI 3.14159265359

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec3 pal(float t){ return pa + pb*cos(TAU*(pc*t + pd)); }
float spec(float x){ return texture(uSpec, vec2(clamp(x,0.,1.), .25)).r; }
float wave(float x){ return texture(uSpec, vec2(fract(x), .75)).r*2.-1.; }
float lum(vec3 c){ return dot(c, vec3(.299,.587,.114)); }

float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+1.),f.x), f.y);
}
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+17.1; a*=.5; } return v; }

vec3 hueRot(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.-ca);
}

vec2 kal(vec2 p, float n){
  if(n < 1.5) return p;
  float a = atan(p.y,p.x), r = length(p), s = TAU/n;
  a = mod(a, s); a = abs(a - s*.5);
  return r*vec2(cos(a), sin(a));
}

// screen uv (0..1) -> media uv with "cover" fit
vec2 coverUV(vec2 suv){
  float sa = R.x/R.y;
  vec2 m = suv - .5;
  if(sa > uMediaAspect) m.y *= uMediaAspect/sa; else m.x *= sa/uMediaAspect;
  m += .5;
  if(uMediaFlip > .5) m.x = 1.-m.x;
  return m;
}
vec3 mediaUV(vec2 uv){ uv = 1.-abs(mod(uv,2.)-1.); return texture(uMedia, uv).rgb; }
// centered aspect coords -> media color (procedural stand-in when no media)
vec3 mediaP(vec2 p){
  if(uHasMedia < .5) return pal(length(p)*.5+uColorT+.5)*(.35+.35*sin(p.x*6.+T)*sin(p.y*6.-T));
  vec2 suv = p/vec2(R.x/R.y,1.)*.5+.5;
  return mediaUV(coverUV(suv));
}

// ---------- scenes ----------
vec3 sJulia(vec2 p){
  p *= 1.35;
  vec2 z = p, tz = vec2(0.);
  float trap = 1e9, i = 0.;
  for(; i<240.; i++){
    if(i >= uIterJ) break;
    z = vec2(z.x*z.x - z.y*z.y, 2.*z.x*z.y) + uC;
    float d = length(z);
    if(d < trap){ trap = d; tz = z; }
    if(dot(z,z) > 64.) break;
  }
  vec3 c;
  if(i >= uIterJ){
    c = pal(trap*2.+uColorT)*.25;
  } else {
    float sm = i - log2(log2(dot(z,z))) + 4.;
    c = pal(sm*.025 + uColorT) * (.55 + spec(fract(sm*.03))*1.4);
  }
  vec3 m = mediaP(tz*.8);
  c = mix(c, m*(1.3-trap)*1.4, uMediaMix*smoothstep(1.2,0.,trap));
  return c;
}

vec3 sMandel(vec2 p){
  vec2 c = uCenter + rot(T*.04)*p*uZoom;
  vec2 z = vec2(0.);
  float i = 0.;
  for(; i<500.; i++){
    if(i >= uIterM) break;
    z = vec2(z.x*z.x - z.y*z.y, 2.*z.x*z.y) + c;
    if(dot(z,z) > 256.) break;
  }
  if(i >= uIterM) return mediaP(z*.5)*uMediaMix*.7;
  float sm = i - log2(log2(dot(z,z)));
  return pal(sm*.018 + uColorT) * (.6 + spec(fract(sm*.012))*1.5);
}

vec3 sTunnel(vec2 p){
  p = kal(p, uKal);
  float r = length(p) + 1e-3, a = atan(p.y,p.x);
  vec2 tuv = vec2(a/TAU*2. + T*.04, .35/r + T*.6);
  float rings = spec(fract(tuv.y*.15));
  vec3 c = pal(tuv.y*.08 + uColorT) * (.15 + rings*1.8) * (.6+.4*sin(tuv.x*TAU*4.));
  vec3 m = uHasMedia > .5 ? mediaUV(tuv*vec2(1.,.5)) : pal(tuv.y*.3+uColorT+.3)*(.5+.5*sin(tuv.x*25.+tuv.y*6.));
  c += m * uMediaMix * (.6 + uBass*.8);
  c *= smoothstep(0., .45, r);
  c += pal(uColorT+.5)*.02/(r*r+.02)*uBass;
  return c;
}

vec3 sHalo(vec2 p){
  p = kal(p, uKal);
  float r = length(p), a = atan(p.y,p.x);
  float x = abs(a)/PI;
  float seg = floor(x*48.)/48.;
  float bh = spec(seg*.85);
  float inner = .28 + uBass*.06;
  float bar = step(inner, r) * step(r, inner + bh*.55) * step(fract(x*48.), .72);
  vec3 c = pal(seg + uColorT) * bar * (.6 + bh*1.5);
  float ring = inner + .02;
  c += pal(x + uColorT)*.004/(abs(r-ring)+.004);
  float w = .18 + wave(x*.5)*.08*(1.+uLevel*2.);
  c += pal(x + .5 + uColorT)*.003/(abs(r-w)+.003);
  float pl = sin(p.x*4.+T) + sin(p.y*5.-T*.7) + sin(length(p)*8.-T*2.);
  c += pal(pl*.2 + uColorT)*.12*(.3+uLevel);
  c += mediaP(p)*uMediaMix*.45*(.3+bh);
  return c;
}

vec3 sKali(vec2 p){
  p = kal(p, uKal);
  p *= 1.1 + .3*sin(T*.08);
  vec2 q = p;
  vec3 acc = vec3(0.);
  float fl = 0.;
  for(float i=0.; i<24.; i++){
    if(i >= uIterK) break;
    q = abs(q)/dot(q,q) - uK;
    float l = length(q);
    acc += pal(i*.06 + l*.15 + uColorT) * exp(-l*2.5) * (.4 + spec(i/uIterK)*2.2);
    fl = l;
  }
  vec3 c = acc*.35;
  c = mix(c, c*mediaP(q*.15)*2.5, uMediaMix*.7);
  return c;
}

vec3 sWave(vec2 p){
  float x = v_uv.x;
  float w = wave(x)*(.25 + uLevel*.8);
  vec3 c = pal(x + uColorT)*.006/(abs(p.y - w*.7)+.006);
  float a = atan(p.y,p.x)/TAU + .5, r = length(p);
  c += pal(a + .3 + uColorT)*.004/(abs(r - .45 - wave(a)*.18)+.004)*(.3+uBass*1.5);
  float sp = hash(floor(p*40.) + floor(T*20.));
  c += pal(sp + uColorT) * step(.997 - uHigh*.01, sp) * 2.;
  c += mediaP(p)*uMediaMix*.12;
  return c;
}

vec3 sGlitch(vec2 p){
  vec2 q = kal(p, uKal);
  float n = fbm(q*2. + T*.2);
  vec2 off = vec2(fbm(q*3. + vec2(T*.3,0.)), fbm(q*3. + vec2(0.,T*.3))) - .5;
  q += off*(uWarp+.2)*(.25 + uBass*.8);
  float blk = step(.85 - uBeat*.35, hash(vec2(floor(p.x*4.), floor(p.y*14.)) + floor(T*8.)));
  q.x += blk*(hash(vec2(floor(p.y*14.), floor(T*8.))) - .5)*.4*(.3+uLevel);
  vec3 m;
  if(uHasMedia > .5){
    float s = .012*(.3+uHigh*2.);
    m = vec3(mediaP(q+vec2(s,0.)).r, mediaP(q).g, mediaP(q-vec2(s,0.)).b);
  } else {
    m = pal(n + uColorT)*(.3 + n*1.2);
  }
  vec3 tint = pal(n*.5 + uColorT);
  return mix(m, m*tint*1.8, .3 + .3*sin(T*.2)) + blk*pal(uColorT+.5)*.15;
}

vec3 sApo(vec2 p){
  p = kal(p, uKal);
  vec2 q = p*(1.1 + .15*sin(T*.1)) + vec2(T*.03, 0.);
  float sc = 1., orb = 1e9;
  float k0 = 1.15 + .12*sin(T*.17) + uBass*.08;
  for(int i=0; i<9; i++){
    q = -1. + 2.*fract(.5*q + .5);
    float r2 = dot(q,q);
    orb = min(orb, r2);
    float k = k0/r2;
    q *= k; sc *= k;
  }
  float d = .25*abs(q.y)/sc;
  vec3 col = pal(orb*1.5 + uColorT) * (.35 + spec(fract(orb*2.))*1.5) * smoothstep(0., .01, d) * .7;
  col += pal(orb + .5 + uColorT) * .0025/(d+.0025) * (.5 + uHigh*2.);
  col += mediaP(p*(1.+orb))*uMediaMix*.5*smoothstep(0., .02, d);
  return col;
}

void main(){
  float ar = R.x/R.y;
  vec2 p0 = (v_uv*2.-1.)*vec2(ar,1.);
  vec2 p = p0;
  p += uWarp*.12*vec2(sin(p.y*3.+T*.9), cos(p.x*3.+T*1.1))*(.3+uLevel);
  p = rot(uRot)*p;
  p /= 1. + uBass*.12*uPulse;

  int s = int(uScene + .5);
  vec3 c;
  if(s==0) c = sJulia(p);
  else if(s==1) c = sMandel(p);
  else if(s==2) c = sTunnel(p);
  else if(s==3) c = sHalo(p);
  else if(s==4) c = sKali(p);
  else if(s==5) c = sWave(p);
  else if(s==6) c = sGlitch(p);
  else c = sApo(p);

  c = 1. - exp(-max(c, 0.)*1.4); // soft tonemap

  // raw media layer on top
  if(uHasMedia > .5 && uMediaLayer > .001){
    vec2 mp = kal(p0, uKal)/(1. + uBass*.1*uPulse);
    vec3 m = mediaP(mp);
    int bm = int(uBlend + .5);
    vec3 b;
    if(bm==0) b = 1. - (1.-c)*(1.-m);          // screen
    else if(bm==1) b = c*m*1.8;                // multiply
    else if(bm==2) b = abs(c - m);             // difference
    else if(bm==3) b = mix(m, c, smoothstep(.2,.6,lum(c)));   // visuals over media
    else b = m;                                // replace
    c = mix(c, b, uMediaLayer);
  }

  // feedback / trails
  vec2 fp = v_uv - .5;
  fp.x *= ar; fp = rot(uFbRot)*fp; fp /= uFbZoom; fp.x /= ar;
  fp += .004*uWarp*vec2(sin(v_uv.y*9.+T), cos(v_uv.x*9.+T*1.3));
  if(uHasMedia > .5 && uMediaDisp > .001){
    vec2 cu = coverUV(v_uv); float e = .004;
    float l0 = lum(mediaUV(cu)), lx = lum(mediaUV(cu+vec2(e,0.))), ly = lum(mediaUV(cu+vec2(0.,e)));
    fp += vec2(lx-l0, ly-l0)*uMediaDisp*.12;
  }
  vec3 prev = texture(uPrev, fp + .5).rgb;
  prev = hueRot(prev, uFbHue);
  prev = max(prev*uFb - .003, 0.);
  c = max(c, prev);

  o = vec4(c, 1.);
}`;

MV.POST_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uTex;
uniform float uChroma, uHue, uVign, uMirror, uInvert, uBeat, uFlash, uPoster, uHigh;
vec3 hueRot(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.-ca);
}
void main(){
  vec2 uv = v_uv;
  int m = int(uMirror + .5);
  if(m==1 || m==3) uv.x = .5 - abs(uv.x - .5);
  if(m==2 || m==3) uv.y = .5 - abs(uv.y - .5);
  vec2 d = (uv - .5)*uChroma*(.006 + uBeat*.02 + uHigh*.006);
  vec3 c = vec3(texture(uTex, uv+d).r, texture(uTex, uv).g, texture(uTex, uv-d).b);
  c = hueRot(c, uHue);
  if(uPoster > 1.5) c = floor(c*uPoster + .5)/uPoster;
  vec2 q = uv - .5;
  c *= 1. - uVign*dot(q,q)*2.;
  c += uBeat*uFlash*.12;
  if(uInvert > .5) c = 1. - c;
  o = vec4(clamp(c, 0., 1.), 1.);
}`;
