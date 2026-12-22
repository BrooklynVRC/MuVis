// MuVis — GLSL shaders
// Scene pass: one of the scenes, the media layer, and a warped copy of the previous
// frame (Milkdrop-style trails). Post pass: mirror, RGB split, glow, hue, grain,
// posterize, vignette, flash, optional transparent output for OBS.

window.MV = window.MV || {};

// m: true = media-focused scene (still works without media, using a procedural stand-in)
MV.SCENES = [
  { name: 'Julia Bloom' },
  { name: 'Mandelbrot Dive' },
  { name: 'Warp Tunnel' },
  { name: 'Spectrum Halo' },
  { name: 'Kaliset Nebula' },
  { name: 'Liquid Wave' },
  { name: 'Media Glitch', m: true },
  { name: 'Apollonian Lace' },
  { name: 'Media Mandala', m: true  },
  { name: 'Droste Zoom', m: true  },
  { name: 'Mosaic Grid', m: true },
  { name: 'Complex Mirror', m: true },
  { name: 'Neon Edges', m: true },
  { name: 'Ripple Pool', m: true  },
  { name: 'Halftone Pop', m: true  },
  { name: 'VHS Tape', m: true },
  { name: 'Fractal Mirror', m: true  },
  { name: 'Shattered Glass', m: true },
  { name: 'Pixel Rain', m: true },
  { name: 'Anime Cel', m: true, anime: true },
  { name: 'Speed Lines', m: true, anime: true },
  { name: 'Sakura Drift', m: true, anime: true },
  { name: 'Sparkle Burst', m: true, anime: true },
  { name: 'Manga Panels', m: true, anime: true },
  { name: 'Picture Tunnel', m: true  },
  { name: 'LED Wall', m: true  },
  { name: 'Prism Split', m: true  },
  { name: 'Light Trails', grp: 'lights', tags: ['lights', 'space', 'op'] },
  { name: 'Bokeh Lights', grp: 'lights', tags: ['lights', 'op'] },
  { name: 'Light Ring', grp: 'lights', tags: ['lights', 'op'] },
  { name: 'Triangle Mirror', m: true, grp: 'lights', tags: ['op'] },
  { name: 'Fisheye Lens', m: true, grp: 'lights', tags: ['op'] },
  { name: 'Stained Glass', m: true, grp: 'lights', tags: ['op'] },
  { name: 'Mirror Corridor', m: true, grp: 'lights', tags: ['lights', 'op'] },
  { name: 'Starfield Warp', grp: 'lights', tags: ['lights', 'space'] },
  { name: 'Aurora Curtains', grp: 'lights', tags: ['lights', 'space'] },
  { name: 'Synthwave Sun', grp: 'lights', tags: ['lights'] },
  { name: 'Ink Bloom' },
  { name: 'Honeycomb', m: true  },
  { name: 'Lava Lamp' },
  { name: 'Pulse Ridges' },
  { name: 'Vinyl', m: true },
  { name: 'Cover Float', m: true },
  { name: 'Motion Echo', m: true, dance: 2 },
  { name: 'Neon Aura', m: true, dance: 2 },
  { name: 'Club Lights', m: true, dance: 2 },
  { name: 'Dance Crew', m: true, dance: 2 },
  { name: 'Clean View', m: true, chat: true },
];
// extra tags on older scenes (used by the scene pools)
MV.SCENES[1].tags = ['space']; MV.SCENES[4].tags = ['space']; MV.SCENES[7].tags = ['space'];
MV.SCENES[19].tags = ['op']; MV.SCENES[23].tags = ['op'];

// scenes where someone dancing in the footage stays easy to see
// (dance: 2 = made for it, 1 = works well; clr: the clean footage can be blended in without doubling up)
[14, 19, 21, 22].forEach(i => { MV.SCENES[i].dance = 1; MV.SCENES[i].clr = true; });
[13, 15].forEach(i => { MV.SCENES[i].dance = 1; });
// heavier scenes for the breaks: abstract enough that nobody has to be dancing
MV.HEAVY = [0, 1, 2, 4, 7, 8, 11, 16, 30, 34, 37, 9];

MV.VERT = `#version 300 es
in vec2 a;
out vec2 v_uv;
void main(){ v_uv = a*.5+.5; gl_Position = vec4(a,0.,1.); }`;

// Compiled once per scene: the renderer inserts "#define SCENE n" so each program
// only contains the code for its own scene (fast compiles, especially on Windows).
MV.SCENE_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;

uniform vec2 R;
uniform float T, uTime;
uniform float uBass, uMid, uHigh, uLevel, uBeat;
uniform float uSub, uMidBass, uLowMid, uUpMid;   // the six bands: sub, bass, midBass, lowMid, upMid, treble(=uHigh)
uniform sampler2D uPrev, uMedia, uSpec, uMediaB;

// media: two slots (current A, previous B) for transitions
uniform float uHasMedia, uHasB, uAspA, uAspB, uFlipA, uFlipB, uXf, uXType;
uniform float uKBz, uKBzB;
uniform vec2 uKBpan, uKBpanB;
uniform float uFit, uTiles, uMZoom, uMRot, uBright, uContrast, uSat, uCMode, uEdge, uMPix, uMBass, uKey, uMFlash;

uniform float uCrisp;
uniform float uClear;          // dance stream: how clearly the footage shows (0..1)
uniform sampler2D uHist0, uHist1, uHist2, uHist3;   // small copies of the footage from a moment ago
uniform sampler2D uFreeze;     // last frame of the previous scene
uniform float uSx, uSxType;    // scene transition progress (0..1) and style
uniform float uFb, uFbZoom, uFbRot, uFbHue, uWarp, uMediaMix, uMediaLayer, uMediaDisp, uBlend, uPulse;
uniform float uKal, uColorT, uIterJ, uIterM, uIterK, uZoom, uRot, uFn;
uniform vec2 uC, uCenter, uK;
uniform sampler2D uPal;   // 256x1 looping palette gradient
uniform float uTint;      // how much the palette tints photos/videos
uniform vec3 uRip[6];

#define TAU 6.28318530718
#define PI 3.14159265359

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec3 pal(float t){ return textureLod(uPal, vec2(fract(t), .5), 0.).rgb; }
float spec(float x){ return textureLod(uSpec, vec2(clamp(x,0.,1.), .25), 0.).r; }
float wave(float x){ return textureLod(uSpec, vec2(fract(x), .75), 0.).r*2.-1.; }
float lum(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b){ return vec2(a.x*b.x+a.y*b.y, a.y*b.x-a.x*b.y)/max(dot(b,b),1e-6); }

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

// ---------- media pipeline ----------
// suv: screen-space uv (0..1). Applies zoom/spin/Ken Burns, fit mode, pixelate, wrap.
vec3 sampleTex(sampler2D tex, vec2 suv, float asp, float flip, float kbz, vec2 kbp){
  float ar = R.x/R.y;
  vec2 m = suv - .5;
  m.x *= ar; m = rot(uMRot)*m; m.x /= ar;
  m /= uMZoom*kbz*(1. + uSub*uMBass*.18);
  m += kbp;
  int f = int(uFit + .5);
  if(f == 0 || f == 3){ if(ar > asp) m.y *= asp/ar; else m.x *= ar/asp; }   // cover / tile
  else if(f == 1){ if(ar > asp) m.x *= ar/asp; else m.y *= asp/ar; }        // contain
  if(f == 3) m *= uTiles;
  vec2 uv = m + .5;
  if(f == 1 && (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.)) return vec3(0.);
  if(uMPix > .001){ vec2 px = mix(320., 10., uMPix)*vec2(max(asp,1.), max(1./asp,1.)); uv = (floor(uv*px) + .5)/px; }
  uv = 1. - abs(mod(uv, 2.) - 1.);   // mirror wrap
  if(flip > .5) uv.x = 1. - uv.x;
  return textureLod(tex, uv, 0.).rgb;
}

// both slots + transition (types match MV.Media.TRANSITIONS)
vec3 mediaRaw(vec2 suv){
  if(uHasB < .5 || uXf >= 1.) return sampleTex(uMedia, suv, uAspA, uFlipA, uKBz, uKBpan);
  int t = int(uXType + .5);
  float x = uXf, e = x*x*(3. - 2.*x);
  vec2 sa = suv, sb = suv;
  if(t == 3) sb = (suv - .5)/(1. + x*2.) + .5;                                  // zoom through
  if(t == 6){ sb = suv + vec2(e, 0.); sa = suv - vec2(1. - e, 0.); }             // push
  if(t == 8){ float pz = mix(420., 14., 1. - abs(2.*x - 1.)); vec2 g = vec2(pz*R.x/R.y, pz); sa = sb = (floor(suv*g) + .5)/g; } // pixel morph
  if(t == 10){ vec2 w = (vec2(noise(suv*5. + T), noise(suv*5. - T + 9.)) - .5)*.3*sin(x*PI); sa += w; sb -= w; } // liquid
  float sp = sin(x*PI);
  if(t == 12){ float row = floor(suv.y*18.); float sh = floor((hash(vec2(row, floor(x*12.))) - .5)*sp*.5*24.)/24.; sb.x += sh; sa.x += sh*.5; }   // bitshift
  if(t == 13){                                                                                  // morph: old photo flows along the new one's shapes
    float e2 = .004;
    float la = lum(sampleTex(uMedia, suv, uAspA, uFlipA, uKBz, uKBpan));
    vec2 gr = vec2(lum(sampleTex(uMedia, suv + vec2(e2, 0.), uAspA, uFlipA, uKBz, uKBpan)) - la, lum(sampleTex(uMedia, suv + vec2(0., e2), uAspA, uFlipA, uKBz, uKBpan)) - la)/e2;
    sb -= gr*.03*sp; sa += gr*.012*sp*(1. - x);
  }
  if(t == 14){ float sl = floor(suv.y*(12. + 18.*hash(vec2(floor(T*8.), 3.)))); float off = (hash(vec2(sl, floor(T*12.))) - .5)*.3*sp; sb.x += off; sa.x -= off*.5; }   // glitch slice
  if(t == 15){ float hc = hash(vec2(floor(suv.x*R.x/3.), 1.)); sb.y += step(.55 - sp*.3, lum(sampleTex(uMediaB, suv, uAspB, uFlipB, uKBzB, uKBpanB)))*e*(.15 + hc*.5); }   // pixel sort
  vec3 a = sampleTex(uMedia, sa, uAspA, uFlipA, uKBz, uKBpan);
  vec3 b = sampleTex(uMediaB, sb, uAspB, uFlipB, uKBzB, uKBpanB);
  if(t == 0) return mix(b, a, e);                                                            // crossfade
  if(t == 1) return mix(b, a, step(noise(suv*vec2(R.x/R.y,1.)*9.)*.9 + hash(suv*R)*.1, x)); // dissolve
  if(t == 2) return mix(b, a, step(suv.x + .04*sin(suv.y*25. + T*3.), x*1.12 - .04));     // wipe
  if(t == 3) return mix(b, a, smoothstep(.35, 1., x));                                    // zoom through
  if(t == 4) return hash(floor(suv*vec2(8.,22.)) + floor(x*14.)) < x ? a : b;             // glitch blocks
  if(t == 5) return mix(b, a, step(lum(b), x*1.05));                                      // luma burn
  if(t == 6) return suv.x < 1. - e ? b : a;                                               // push
  if(t == 7){ float r = length((suv - .5)*vec2(R.x/R.y, 1.)); float rad = e*1.15;         // iris
              return mix(a, b, smoothstep(rad - .015, rad + .015, r)); }
  if(t == 8) return mix(b, a, smoothstep(.4, .6, x));                                     // pixel morph
  if(t == 9) return mix(b, a, step(.5, x)) + exp(-pow((x - .5)*7., 2.))*1.2;              // flash
  if(t == 10) return mix(b, a, e);                                                        // liquid
  if(t == 11) return x > .001 ? a : b;                                                    // cut
  if(t == 12){ float lv = mix(32., 3., sp); vec3 bb = floor(b*lv)/lv;                       // bitshift
               return mix(bb, a, step(hash(vec2(floor(suv.y*18.), 7.)), x*1.15 - .07)); }
  if(t == 13){ float n = noise(suv*vec2(R.x/R.y, 1.)*5. + T*.3);                             // morph
               return mix(b, a, smoothstep(0., .25, lum(a)*.7 + n*.3 - (1. - x*1.25))); }
  if(t == 14){ float sl = floor(suv.y*(12. + 18.*hash(vec2(floor(T*8.), 3.))));               // glitch slice
               vec3 bs = vec3(sampleTex(uMediaB, sb + vec2(.02*sp, 0.), uAspB, uFlipB, uKBzB, uKBpanB).r, b.g, sampleTex(uMediaB, sb - vec2(.02*sp, 0.), uAspB, uFlipB, uKBzB, uKBpanB).b);
               return mix(bs, a, step(hash(vec2(sl, floor(T*12.)))*.8 + .1, x)); }
  if(t == 15){ float hc = hash(vec2(floor(suv.x*R.x/3.), 1.)); return mix(b, a, step(1. - x*1.3 + hc*.3, suv.y)); }   // pixel sort
  vec2 q = suv - .5;                                                                          // chroma warp
  vec3 bw = vec3(sampleTex(uMediaB, q/(1. + e*.8) + .5, uAspB, uFlipB, uKBzB, uKBpanB).r, sampleTex(uMediaB, q/(1. + e*.4) + .5, uAspB, uFlipB, uKBzB, uKBpanB).g, b.b);
  return mix(bw, a, smoothstep(.25, 1., x));
}

// dark orange reads as brown and dark yellow as murk: lean those shadows to plum and teal instead (bright golds stay gold)
vec3 noBrown(vec3 c, float k){
  float mx = max(c.r, max(c.g, c.b)), rg = (c.r - c.g)/max(mx, 1e-3);
  float d = k*clamp((min(c.r, c.g) - c.b)/max(mx, 1e-3)*2.2, 0., 1.)*(1. - smoothstep(.2, .7, mx));
  return mix(c, vec3(c.r*mix(1., .5, smoothstep(0., .25, -rg)), c.g*mix(1., .5, smoothstep(0., .25, rg)), max(c.b, mx*.72)), d);
}
vec3 grade(vec3 c){
  c = ((c - .5)*uContrast + .5 + uBright)*(1. + uBeat*uMFlash);
  c = mix(vec3(lum(c)), c, uSat);
  c = max(c, 0.);
  { float sh = 1. - smoothstep(0., .55, lum(c)); c += pal(uColorT + .5)*sh*uTint*.16*(1. - uClear*.6); }   // the vibe's color settles into the shadows
  int m = int(uCMode + .5);
  float l = lum(c);
  if(m == 1) c = pal(l*.8 + uColorT);                                          // palette map
  else if(m == 2) c = mix(pal(uColorT)*.12, pal(uColorT + .5)*1.1, l);         // duotone
  else if(m == 3) c = vec3(smoothstep(.15,.55,l), smoothstep(.45,.85,l), smoothstep(0.,.3,l) - smoothstep(.35,.6,l) + smoothstep(.85,1.,l)); // thermal
  else if(m == 4) c = vec3(l);                                                 // mono
  else if(m == 5) c = 1. - c;                                                  // negative
  else if(m == 6) c = floor(c*4. + .5)/4.;                                     // poster
  else if(m == 7) c = hueRot(c, uColorT*TAU);                                  // hue cycle
  return c;
}

vec3 mediaT(vec2 suv){
  if(uHasMedia < .5){
    // stand-in when no media is loaded: flowing marbled shapes with crisp edges
    vec2 q = suv*vec2(R.x/R.y, 1.)*2.5;
    float n = fbm(q + vec2(T*.15, -T*.1));
    float n2 = fbm(q*1.7 - n*2. + T*.05);
    return pal(n2*1.5 + uColorT)*(.2 + smoothstep(.42, .62, n2)*.95);
  }
  vec3 c = grade(mediaRaw(suv));
  if(uEdge > .001){
    float e = .0025;
    float l0 = lum(mediaRaw(suv)), lx = lum(mediaRaw(suv + vec2(e,0.))), ly = lum(mediaRaw(suv + vec2(0.,e)));
    float ed = smoothstep(.04, .3, length(vec2(lx - l0, ly - l0))*6.);
    c = c*(1. - uEdge*.6) + pal(l0 + uColorT + .3)*ed*uEdge*(1.2 + uBass*1.5);
  }
  return c;
}
// centered aspect coords -> media color
vec3 mediaP(vec2 p){ return mediaT(p/vec2(R.x/R.y,1.)*.5 + .5); }
// the current picture as a centered square; q in 0..1
vec3 coverTex(vec2 q){
  if(uHasMedia < .5) return mediaT(q);
  vec2 m = q - .5;
  if(uAspA > 1.) m.x /= uAspA; else m.y *= uAspA;
  vec2 uv = clamp(m + .5, 0., 1.);
  if(uFlipA > .5) uv.x = 1. - uv.x;
  return grade(textureLod(uMedia, uv, 0.).rgb);
}

// ---------- fractal scenes ----------
#if SCENE == 0
vec3 sJulia(vec2 p){
  p *= 1.35;
  vec2 z = p, tz = vec2(0.);
  float trap = 1e9, i = 0.;
  for(; i<240.; i++){
    if(i >= uIterJ) break;
    z = cmul(z,z) + uC;
    float d = length(z);
    if(d < trap){ trap = d; tz = z; }
    if(dot(z,z) > 64.) break;
  }
  vec3 c;
  if(i >= uIterJ) c = pal(trap*2. + uColorT)*.25;
  else {
    float sm = i - log2(log2(dot(z,z))) + 4.;
    float nr = smoothstep(1.5, 13., sm);                          // glows near the shape, falls into the dark away from it
    c = pal(sm*.04 + uColorT)*(.5 + spec(fract(sm*.03))*1.3)*(.07 + .93*nr*nr);
  }
  return mix(c, mediaP(tz*.8)*(1.3 - trap)*1.4, uMediaMix*smoothstep(1.2, 0., trap));
}
#endif

#if SCENE == 1
vec3 sMandel(vec2 p){
  vec2 c = uCenter + rot(T*.04)*p*uZoom;
  vec2 z = vec2(0.);
  float i = 0.;
  for(; i<500.; i++){
    if(i >= uIterM) break;
    z = cmul(z,z) + c;
    if(dot(z,z) > 256.) break;
  }
  if(i >= uIterM) return mediaP(z*.5)*uMediaMix*.7;
  float sm = i - log2(log2(dot(z,z)));
  return pal(sm*.026 + uColorT)*(.6 + spec(fract(sm*.012))*1.5)*mix(.14, 1., smoothstep(2., 16., sm));
}
#endif

#if SCENE == 2
vec3 sTunnel(vec2 p){
  p = kal(p, uKal);
  float r = length(p) + 1e-3, a = atan(p.y,p.x);
  vec2 tuv = vec2(a/TAU*2. + T*.03, .35/r + T*.2);              // gentle forward drift
  float rings = spec(fract(tuv.y*.08))*.5 + .25;                  // rings breathe instead of strobing
  vec3 c = pal(tuv.y*.05 + uColorT)*rings*(.75 + .25*sin(tuv.x*TAU*4.));
  // glowing hoops and rails give it depth
  float hoop = floor(tuv.y), hp = abs(fract(tuv.y) - .5), rl = abs(fract(tuv.x*5.) - .5);
  c = c*.45 + pal(hoop*.13 + uColorT)*(smoothstep(.44, .5, hp)*(.35 + 1.1*spec(fract(hoop*.11 + .03))) + smoothstep(.47, .5, rl)*.22);
  c += mediaT(tuv*vec2(1., .5))*uMediaMix*(.45 + uLevel*.25);
  c *= smoothstep(.04, .45, r);                                   // fades out before the stripes get tight
  c += pal(uColorT + .5)*.012/(r*r + .04)*.6;
  return c;
}
#endif

#if SCENE == 3
vec3 sHalo(vec2 p){
  p = kal(p, uKal);
  float r = length(p), a = atan(p.y,p.x);
  float x = abs(a)/PI;
  float seg = floor(x*48.)/48.;
  float bh = spec(seg*.85);
  float inner = .38 + uBass*.06;
  float bar = step(inner, r)*smoothstep(inner + bh*.62 + .004, inner + bh*.62 - .004, r)*step(fract(x*48.), .72);
  vec3 c = pal(seg + uColorT + (r - inner)*.35)*bar*(.55 + bh*1.2 + (r - inner)*1.2);
  c += pal(seg + uColorT)*exp(-abs(r - inner)*7.)*bh*.35;            // light spilling off the ring
  c += pal(x + uColorT)*.004/(abs(r - inner - .02) + .004);
  float w = .25 + wave(x*.5)*.1*(1. + uLevel*2.);
  c += pal(x + .5 + uColorT)*.003/(abs(r - w) + .003);
  float pl = sin(p.x*4. + T) + sin(p.y*5. - T*.7) + sin(length(p)*8. - T*2.);
  c += pal(pl*.2 + uColorT)*.07*(.3 + uLevel);
  c += mediaP(p)*uMediaMix*.45*(.3 + bh);
  return c;
}
#endif

#if SCENE == 4
vec3 sKali(vec2 p){
  p = kal(p, uKal);
  p *= .9 + .25*sin(T*.08);
  vec2 q = p;
  float mn = 1e9, acc = 0.;
  float N = min(uIterK, 11.);
  for(float i=0.; i<14.; i++){
    if(i >= N) break;
    q = abs(q)/dot(q,q) - uK;
    mn = min(mn, abs(q.y)*(1. + i*.15));   // orbit trap on an axis -> glowing filaments
    acc += exp(-length(q)*4.);
  }
  vec3 c = pal(acc*.25 + uColorT)*exp(-mn*14.)*(.5 + spec(fract(acc*.1))*1.6);
  c += pal(acc*.25 + uColorT + .5)*exp(-mn*60.)*(.4 + uHigh*1.5);
  return mix(c, c*mediaP(q*.15)*2.5, uMediaMix*.7);
}
#endif

#if SCENE == 5
vec3 sWave(vec2 p){
  float x = v_uv.x;
  float w = wave(x)*(.25 + uLevel*.8);
  vec3 c = pal(x + uColorT)*.006/(abs(p.y - w*.7) + .006);
  float a = atan(p.y,p.x)/TAU + .5, r = length(p);
  c += pal(a + .3 + uColorT)*.004/(abs(r - .45 - wave(a)*.18) + .004)*(.3 + uBass*1.5);
  float sp = hash(floor(p*40.) + floor(T*20.));
  c += pal(sp + uColorT)*step(.997 - uHigh*.01, sp)*2.;
  c += mediaP(p)*uMediaMix*.12;
  return c;
}
#endif

#if SCENE == 7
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
  vec3 col = pal(orb*1.5 + uColorT)*(.35 + spec(fract(orb*2.))*1.5)*smoothstep(0., .01, d)*.7;
  col += pal(orb + .5 + uColorT)*.0025/(d + .0025)*(.5 + uHigh*2.);
  col += mediaP(p*(1. + orb))*uMediaMix*.5*smoothstep(0., .02, d);
  return col;
}
#endif

// ---------- media scenes ----------
#if SCENE == 6
vec3 sGlitch(vec2 p){
  vec2 q = kal(p, uKal);
  float n = fbm(q*2. + T*.2);
  vec2 off = vec2(fbm(q*3. + vec2(T*.3,0.)), fbm(q*3. + vec2(0.,T*.3))) - .5;
  q += off*(uWarp + .2)*(.25 + uBass*.8);
  float blk = step(.85 - uBeat*.35, hash(vec2(floor(p.x*4.), floor(p.y*14.)) + floor(T*8.)));
  q.x += blk*(hash(vec2(floor(p.y*14.), floor(T*8.))) - .5)*.4*(.3 + uLevel);
  float s = .012*(.3 + uHigh*2.);
  vec3 m = vec3(mediaP(q + vec2(s,0.)).r, mediaP(q).g, mediaP(q - vec2(s,0.)).b);
  vec3 tint = pal(n*.5 + uColorT);
  return mix(m, m*tint*1.8, uTint*(.6 + .4*sin(T*.2))) + blk*pal(uColorT + .5)*.15;
}
#endif

#if SCENE == 8
vec3 sMandala(vec2 p){
  float n = max(uKal, 6.);
  vec2 q = kal(rot(T*.08)*p, n);
  float r = length(q);
  float ring = floor(r*4.5);
  q = rot(ring*(.4*sin(T*.21) + T*.04*(mod(ring,2.)*2. - 1.)))*q;
  float z = 1. + ring*.35 - spec(ring*.08)*.4;
  vec3 m = mediaP(q*z);
  m *= .65 + spec(fract(ring*.13))*1.1;
  float band = fract(r*4.5);
  m += pal(ring*.15 + uColorT)*smoothstep(.07, 0., min(band, 1. - band))*(.5 + uBass);
  return m;
}
#endif

#if SCENE == 9
vec3 sDroste(vec2 p){
  p = kal(p, uKal);
  float r = length(p) + 1e-4, a = atan(p.y,p.x);
  float sc = log(3.);
  float lr = log(r) - T*.1;
  float k = floor(lr/sc), f = lr - k*sc;
  float ang = a + f*.3 + k*.2 + T*.03;
  vec2 q = exp(f)*vec2(cos(ang), sin(ang));
  vec3 m = mediaP(q*.42);
  m *= .85 + spec(fract(k*.17))*.3;
  float edge = min(f, sc - f);
  m += pal(k*.2 + uColorT)*smoothstep(.05, 0., edge)*.3;
  return m*smoothstep(.03, .2, r);
}
#endif

#if SCENE == 10
vec3 sMosaic(vec2 p){
  float n = 7.;
  vec2 g = p*n*.5;
  vec2 id = floor(g), f = fract(g) - .5;
  float h = hash(id);
  float s = spec(h*.8);
  float pop = 1. + uBeat*.25*step(.6, h);
  f *= pop;
  vec3 part = mediaP((id + .5)/(n*.5) + f*(2./n)*(1. - s*.4));
  vec3 mini = mediaP(f*2.*vec2(R.x/R.y,1.)*.98);
  vec3 c = mix(part, mini, step(.82, hash(id + floor(T*.25))));
  c *= .45 + s*1.6;
  c = mix(c, c*pal(h + uColorT)*1.6, uTint);
  float frame = smoothstep(.5, .46, max(abs(f.x), abs(f.y)));
  return c*frame + pal(h + uColorT + .5)*(1. - frame)*.15;
}
#endif

#if SCENE == 11
vec3 sComplex(vec2 p){
  vec2 z = p*1.2;
  int f = int(uFn + .5);
  if(f == 0) z = cmul(z,z) + uC*.5;
  else if(f == 1) z = cdiv(vec2(1.,0.), z)*.6;
  else if(f == 2) z = vec2(sin(z.x)*cosh(z.y), cos(z.x)*sinh(z.y));
  else if(f == 3) z = exp(z.x)*vec2(cos(z.y*2.), sin(z.y*2.));
  else z = cdiv(z - vec2(.6, 0.), z + vec2(.6, 0.))*1.5;
  z = rot(T*.1)*z + vec2(T*.05, 0.);
  z = clamp(z, -60., 60.);
  vec3 m = mediaP(z*.5);
  vec2 gz = abs(fract(z*2.) - .5);
  float line = .015/(min(gz.x, gz.y) + .015);
  m *= .7 + spec(fract(length(z)*.2))*.8;
  return m + pal(length(z)*.2 + uColorT)*line*.15*(.3 + uHigh*2.);
}
#endif

#if SCENE == 12
vec3 sNeon(vec2 p){
  vec2 q = kal(p, uKal);
  vec2 suv = q/vec2(R.x/R.y,1.)*.5 + .5;
  float e = .003;
  float l = lum(mediaT(suv)), lx = lum(mediaT(suv + vec2(e,0.))), ly = lum(mediaT(suv + vec2(0.,e)));
  float ed = smoothstep(.03, .25, length(vec2(lx - l, ly - l))*5.);
  vec3 col = pal(l + uColorT + length(q)*.2)*ed*(1.2 + uBass*2.);
  return col + mediaT(suv)*.1*uMediaMix;
}
#endif

#if SCENE == 13
vec3 sRipple(vec2 p){
  vec2 q = p;
  float glow = 0.;
  for(int i=0; i<6; i++){
    vec3 r = uRip[i];
    float age = uTime - r.z;
    if(age < 0. || age > 4.) continue;
    vec2 d = p - r.xy;
    float dist = length(d);
    float front = age*.55;
    float w = sin((dist - front)*38.)*exp(-abs(dist - front)*7.)*exp(-age*.9);
    q += d/(dist + 1e-4)*w*.035;
    glow += max(w, 0.);
  }
  q += .01*vec2(sin(p.y*7. + T), cos(p.x*6. + T))*uLevel;
  return mediaP(q)*(.8 + uLevel*.4) + pal(glow + uColorT)*glow*.5;
}
#endif

#if SCENE == 14
vec3 sHalftone(vec2 p){
  float n = 70. - uBass*12.;
  vec2 q = rot(.4)*p*n*.5;
  vec2 id = floor(q), f = fract(q) - .5;
  vec2 cp = rot(-.4)*((id + .5)/(n*.5));
  vec3 m = mediaP(cp);
  float l = lum(m);
  float rad = sqrt(l)*.6*(1. + uBass*.2);
  float d = smoothstep(rad, rad - .1, length(f));
  vec3 ink = mix(pal(l*.6 + uColorT), m, .45)*1.3;
  return mix(pal(uColorT + .5)*.06, ink, d);
}
#endif

#if SCENE == 15
vec3 sVHS(vec2 p){
  vec2 uv = v_uv;
  float line = floor(uv.y*240.);
  float w = wave(uv.y)*.025*(.3 + uLevel*2.);
  float track = step(.982 - uBeat*.06, hash(vec2(line*.1, floor(T*15.))))*(hash(vec2(line, floor(T*30.))) - .5)*.25;
  uv.x += w + track;
  vec2 pp = (uv*2. - 1.)*vec2(R.x/R.y, 1.);
  float s = .007 + uHigh*.01;
  vec3 c = vec3(mediaP(pp + vec2(s,0.)).r, mediaP(pp).g, mediaP(pp - vec2(s,0.)).b);
  c *= .82 + .18*sin(uv.y*R.y*PI*.5);
  c += (hash(uv*R + fract(T)) - .5)*.1;
  c = mix(c, vec3(lum(c))*pal(.1 + uColorT)*1.6, uTint*.6);
  float band = smoothstep(.04, 0., abs(fract(uv.y*.5 - T*.05) - .5));
  return c + band*.08;
}
#endif

#if SCENE == 16
vec3 sJuliaTex(vec2 p){
  p = kal(p, uKal)*1.2;
  vec2 z = p;
  float i = 0., N = min(3. + uIterK*.25, 10.);
  for(; i<16.; i++){
    if(i >= N) break;
    vec2 nz = cmul(z,z) + uC;
    if(dot(nz,nz) > 9.) break;
    z = nz;
  }
  vec3 m = mediaP(z*.55);
  return m*(.45 + .55*i/N)*(.75 + uLevel*.5) + pal(i*.08 + uColorT)*.12;
}
#endif

#if SCENE == 17
vec3 sShards(vec2 p){
  vec2 g = p*3.2;
  vec2 id = floor(g), f = fract(g);
  float md = 8., md2 = 8.;
  vec2 mid = vec2(0.);
  for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec2 o = vec2(x,y);
    vec2 h = vec2(hash(id + o), hash(id + o + 19.));
    h = .5 + .4*sin(T*.4 + TAU*h);
    float d = length(o + h - f);
    if(d < md){ md2 = md; md = d; mid = id + o; } else if(d < md2) md2 = d;
  }
  float edge = md2 - md;
  float h = hash(mid);
  vec2 q = rot((h - .5)*(.5 + uBeat*.8))*p*(1. + (h - .5)*.6) + (vec2(hash(mid + 3.), hash(mid + 7.)) - .5)*.35;
  vec3 m = mediaP(q);
  m *= .7 + spec(h*.8)*.8;
  m = mix(m, m*pal(h + uColorT)*1.6, uTint);
  return m + pal(h + uColorT + .5)*smoothstep(.07, 0., edge)*(.35 + uBeat*1.5);
}
#endif

#if SCENE == 18
vec3 sRain(vec2 p){
  vec3 m = mediaP(p);
  float thr = .72 - uBass*.35;
  float k = smoothstep(thr, thr + .12, lum(m));
  return m*(.22 + k*1.2);
}
#endif

#if SCENE == 19
// anime cel shading: flat tone bands, ink outlines, screentone dots in the shadows
vec3 sCel(vec2 p){
  vec2 suv = p/vec2(R.x/R.y, 1.)*.5 + .5;
  vec3 m = mediaT(suv);
  float l = lum(m);
  float lq = floor(l*4. + .5)/4.;
  vec3 cel = clamp(m/max(l, .05)*max(lq, .08), 0., 1.);
  cel = mix(cel, cel*pal(lq*.5 + uColorT)*1.3, uTint);
  float e = .0022;
  float lx = lum(mediaT(suv + vec2(e, 0.))), ly = lum(mediaT(suv + vec2(0., e)));
  float ink = smoothstep(.05, .14, length(vec2(lx - l, ly - l))*4.);
  vec2 g = rot(.785)*p*95.;
  float tone = step(length(fract(g) - .5), .34*(1. - smoothstep(.12, .45, l)));
  cel *= 1. - tone*.35;
  cel *= 1. - ink*.92;
  return cel*(1. + uBeat*.12);
}
#endif
#if SCENE == 20
// manga speed lines that burst on the bass
vec3 sSpeed(vec2 p){
  float z = 1. + uSub*.15 + uBeat*.05;
  vec3 m = mediaP(p/z);
  float a = atan(p.y, p.x), r = length(p);
  float k = a/TAU*180.;
  float n = hash(vec2(floor(k), floor(T*14.)));
  float line = step(.8 - uBeat*.12 - uLevel*.05, n)*smoothstep(.55 + uBass*.1, 1.4, r);   // fewer, only toward the edges
  line *= smoothstep(.5, .4, abs(fract(k) - .5));                                           // thinner
  vec3 c = mix(m, vec3(1.), line*.5);                                                       // softer
  c += pal(uColorT)*exp(-r*4.)*uBeat*.3;
  return c;
}
#endif
#if SCENE == 21
// falling cherry blossom petals over your media
vec3 sSakura(vec2 p){
  vec3 c = mediaP(p)*.85 + .04;
  c = mix(c, c*pal(.1 + uColorT)*1.3, uTint*.6);
  for(int L=0; L<3; L++){
    float fl = float(L), sc = 4. + fl*3.;
    vec2 q = p*sc + vec2(T*(.25 + fl*.08) + sin(T*.5 + fl)*.3, T*(.5 + fl*.15)*(1. + uLevel*.4));
    vec2 id = floor(q), f = fract(q) - .5;
    float h = hash(id + fl*7.);
    if(h > .42) continue;
    vec2 off = (vec2(hash(id + 3.), hash(id + 5.)) - .5)*.45;
    vec2 d = rot(T*(1. + h*2.) + h*6.)*(f - off);
    d.x *= 1.7;
    float petal = smoothstep(.13, .09, length(d + vec2(0., abs(d.x)*.55)));
    vec3 pc = mix(vec3(1., .74, .84), pal(h + uColorT), .3);
    c = mix(c, pc*(1. + uBeat*.25), petal*(.95 - fl*.2));
  }
  return c;
}
#endif
#if SCENE == 22
// magical-girl sparkles that twinkle with the highs
vec3 sSparkle(vec2 p){
  vec3 c = mediaP(p)*.8;
  float ar = R.x/R.y;
  for(int i=0; i<14; i++){
    float fi = float(i), ph = hash(vec2(fi, 1.));
    float cyc = floor(T*.7 + ph), life = fract(T*.7 + ph);
    vec2 pos = (vec2(hash(vec2(fi, cyc)), hash(vec2(cyc, fi + 3.)))*2. - 1.)*vec2(ar*.9, .9);
    float tw = sin(life*PI)*(.6 + uHigh*1.2 + uBeat*.5);
    vec2 d = rot(.3*fi)*(p - pos);
    float s = .0009/(abs(d.x*d.y) + .0009)*exp(-length(d)*9.) + .006/(dot(d, d)*80. + .02);
    c += pal(fi*.13 + uColorT)*s*tw;
  }
  return c;
}
#endif
#if SCENE == 23
// manga panels: rotates between three layouts, each panel framing your media differently
vec3 panelView(int i, vec2 p){
  if(i == 0) return mediaP(p*.7 + vec2(.1, 0.));                                  // wide shot
  if(i == 1) return vec3(lum(mediaP(p*1.6 - vec2(.3, .4))));                      // black & white close-up
  if(i == 2){ vec3 c = mediaP(rot(.1)*p*1.2 + vec2(-.2, .3)); return mix(c, c*pal(.3 + uColorT)*1.5, .4); }   // tinted
  vec3 c = mediaP(p*1.1 + vec2(.25, -.15));                                        // screentone print
  float d = step(length(fract(rot(.785)*p*80.) - .5), .5*(1. - lum(c)));
  return mix(vec3(.96), vec3(.06), d);
}
vec3 sPanels(vec2 p){
  int lay = int(mod(floor(T*.08), 3.));
  float g1, g2, gut;
  int id;
  if(lay == 0){
    g1 = p.x - .25*p.y + .2 - .1*sin(T*.2); g2 = p.y + .15*p.x - .1;
    id = g1 < 0. ? 0 : (g2 > 0. ? 1 : 2);
    gut = g1 < 0. ? abs(g1) : min(abs(g1), abs(g2));
  } else if(lay == 1){
    g1 = p.x + .2*p.y - .05; g2 = p.y - .1*p.x + .05*sin(T*.3);
    id = (g1 < 0. ? 0 : 1) + (g2 < 0. ? 2 : 0);
    if(id == 3) id = 3;
    gut = min(abs(g1), abs(g2));
  } else {
    g1 = p.x + .3*p.y + .5; g2 = p.x + .3*p.y - .45;
    id = g1 < 0. ? 0 : (g2 < 0. ? 3 : 2);
    gut = min(abs(g1), abs(g2));
  }
  vec3 c = panelView(id, p);
  float bw = .018 + uBeat*.01;
  float gutter = smoothstep(bw, bw - .004, gut);
  float ink = smoothstep(bw + .012, bw + .006, gut) - gutter;
  c = mix(c, vec3(.97), gutter);
  return mix(c, vec3(0.), ink);
}
#endif
#if SCENE == 24
// endless picture-in-picture zoom
vec3 sPicTunnel(vec2 p){
  float ar = R.x/R.y;
  float t = fract(T*.12 + uSub*.01);
  vec2 q = p/pow(1.6, t);
  vec3 c = vec3(0.);
  for(int i=0; i<8; i++){
    vec2 a = abs(q)/vec2(ar, 1.);
    float m = max(a.x, a.y);
    if(m > .6 || i == 7){
      c = mediaP(rot((float(i) - t)*.12)*q)*(1. - .06*float(i));
      if(m < .63) c = pal(float(i)*.2 + uColorT)*(1. + uBeat);
      break;
    }
    q *= 1.6;
  }
  return c;
}
#endif
#if SCENE == 25
// your media as an LED wall
vec3 sLED(vec2 p){
  vec2 g = p*34.;
  vec2 id = floor(g), f = fract(g) - .5;
  vec3 m = mediaP((id + .5)/34.);
  float r = length(f);
  vec3 c = m*smoothstep(.42, .3, r)*1.45 + m*smoothstep(.75, 0., r)*.2;
  return c*(.85 + .3*sin(id.y*.3 - T*6.)*uBeat);
}
#endif
#if SCENE == 26
// colors split through a prism
vec3 sPrism(vec2 p){
  vec2 q = kal(p, max(uKal, 3.));
  vec2 dir = vec2(cos(T*.3), sin(T*.3))*(.04 + uBass*.06);
  vec3 c = vec3(mediaP(q + dir).r, mediaP(q).g, mediaP(q - dir).b);
  return c*1.1 + pal(length(q) + uColorT)*.08*uHigh;
}
#endif

#if SCENE == 27
// neon light streaks spiraling on black
vec3 sTrails(vec2 p){
  vec3 c = vec3(0.);
  float r = length(p) + 1e-3, a = atan(p.y, p.x), lr = log(r + .05);
  for(int i=0; i<5; i++){
    float fi = float(i);
    float dirn = mod(fi, 2.)*2. - 1.;
    float k = 3. + fi;
    float ang = a*k + lr*(3. + fi)*dirn - T*(.7 + fi*.18)*dirn;
    float s = abs(sin(ang*.5));
    float core = smoothstep(.06, 0., s*(.4 + r));          // crisp bright streak
    float halo = .05/(s*(.4 + r*1.2) + .05);               // soft glow around it
    float dash = .3 + .7*smoothstep(-.4, .8, sin(lr*8. - T*(4. + fi) + fi*2.));   // long arcs, not dots
    float fade = smoothstep(.04, .25, r)*smoothstep(2., .55, r);
    vec3 col = pal(fi*.21 + r*.25 + uColorT);
    c += (mix(col, vec3(1.), core*.5)*core*1.4 + col*halo*.35)*dash*fade*(.45 + spec(fi*.15)*1.2);
  }
  return c + mediaP(p)*uMediaMix*.1;
}
#endif
#if SCENE == 28
// soft bokeh orbs with an X lens flare on the beat
vec3 sBokeh(vec2 p){
  vec3 c = mediaP(p)*uMediaMix*.2;
  float ar = R.x/R.y;
  for(int i=0; i<18; i++){
    float fi = float(i);
    vec2 pos = (vec2(hash(vec2(fi, 7.)), hash(vec2(fi, 13.)))*2. - 1.)*vec2(ar, 1.)*.95 + .15*vec2(sin(T*.3 + fi), cos(T*.25 + fi*1.7));
    float rad = (.06 + hash(vec2(fi, 3.))*.16)*(1. + spec(hash(vec2(fi, 9.))*.6)*.35);
    float d = length(p - pos);
    float disk = smoothstep(rad, rad*.86, d);
    float rim = smoothstep(rad*.65, rad*.95, d)*disk;
    c += pal(hash(vec2(fi, 5.)) + uColorT)*(disk*.45 + rim*.6)*(.45 + .8*spec(hash(vec2(fi, 11.))));
  }
  vec2 q1 = rot(.6)*p, q2 = rot(-.6)*p;
  float x = .0025/(abs(q1.y) + .0025)*exp(-abs(q1.x)*1.6) + .0025/(abs(q2.y) + .0025)*exp(-abs(q2.x)*1.6);
  return c + pal(uColorT + .5)*x*(.12 + uBeat*.5);
}
#endif
#if SCENE == 29
// a ring of stadium lights around your media, chasing with the beat
vec3 sRing(vec2 p){
  float r = length(p), a = atan(p.y, p.x);
  float R0 = .5 + uSub*.04;
  vec3 c = mediaP(p*1.4)*smoothstep(R0, R0 - .02, r)*(.5 + uMediaMix*.5);
  for(int k=0; k<2; k++){
    float fk = float(k);
    float n = 24. + fk*12., rr = R0 + .12 + fk*.15;
    float aa = a + T*(.12 - fk*.22);
    float u = aa/TAU*n;
    float d = length(vec2((fract(u) - .5)*TAU/n*rr, r - rr));
    float id = floor(u);
    float lit = .35 + .65*step(.5, fract(id*.25 + T*(.6 + fk*.4)))*(.6 + uBeat*.8);
    vec3 bulb = mix(vec3(1.), pal(id*.05 + uColorT), .4);
    c += bulb*(smoothstep(.02, .011, d) + .004/(d + .004)*.25)*lit*(.6 + spec(fk*.3 + .1)*.7);
  }
  return c + pal(uColorT)*.03/(abs(r - R0) + .03)*.12;
}
#endif
#if SCENE == 30
// triangle-mirror kaleidoscope with thin colored edges
vec3 sTriMirror(vec2 p){
  p = rot(T*.05)*p*(1.1 + .15*sin(T*.13));
  vec2 q = p*1.6 + vec2(T*.05, 0.);
  vec2 a = vec2(q.x - q.y*.57735, q.y*1.1547);
  vec2 f = 1. - abs(mod(a, 2.) - 1.);
  if(f.x + f.y > 1.) f = vec2(1. - f.y, 1. - f.x);
  vec2 t = vec2(f.x + f.y*.5, f.y*.8660254);
  vec3 m = mediaP((t - vec2(.5, .29))*1.6);
  float e = min(min(f.x, f.y), 1. - f.x - f.y);
  vec3 c = mix(m*1.05 + .03, pal(uColorT + .02)*1.2, smoothstep(.012, 0., e)*.9);
  return c + pal(uColorT)*smoothstep(.06, 0., e)*uBeat*.25;
}
#endif
#if SCENE == 31
// fisheye lens with color fringing at the edges and lens rings
vec3 sFisheye(vec2 p){
  float r = length(p);
  vec2 q = rot(T*.08 + uLowMid*.15)*p*(1. + (1.1 + uSub*.3)*r*r)*.55;
  float ca = .015 + .05*r*r + uBeat*.015;
  vec3 c = vec3(mediaP(q*(1. + ca)).r, mediaP(q).g, mediaP(q*(1. - ca)).b);
  float rings = sin(r*26. - T*3.)*.5 + .5;
  c += pal(r*.6 + uColorT)*smoothstep(.92, 1., rings)*.2*smoothstep(.3, 1., r);
  c *= mix(.12, 1., smoothstep(1.02, .86, r));
  return c + pal(uColorT + .5)*.02/(abs(r - .97) + .02)*.2;
}
#endif
#if SCENE == 32
// stained glass: each pane takes its color from your media
vec3 sStained(vec2 p){
  vec2 g = p*4.5, id = floor(g), f = fract(g);
  float md = 8., md2 = 8.;
  vec2 mid = vec2(0.), mpt = vec2(0.);
  for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec2 o = vec2(x, y);
    vec2 h = .5 + .35*sin(T*.2 + TAU*vec2(hash(id + o), hash(id + o + 19.)));
    float d = length(o + h - f);
    if(d < md){ md2 = md; md = d; mid = id + o; mpt = (id + o + h)/4.5; } else if(d < md2) md2 = d;
  }
  float hh = hash(mid);
  vec3 glass = mix(mediaP(mpt), pal(hh + uColorT), .3);
  glass = max(mix(vec3(lum(glass)), glass, 1.5), 0.)*(.7 + .5*spec(hh*.8))*(1. - .3*md);
  return glass*smoothstep(.03, .06, md2 - md) + pal(uColorT)*.03/(length(p) + .3)*uBeat;
}
#endif
#if SCENE == 33
// mirrored corridor rushing toward a bright light
vec3 sCorridor(vec2 p){
  float ar = R.x/R.y;
  vec2 a = abs(p);
  float ax = a.x/ar*1.2;
  float d = max(ax, a.y);
  float z = .3/max(d, .02) + T*.3;
  vec2 w = ax > a.y ? vec2(p.y/max(a.x, 1e-3), z) : vec2(p.x/max(a.y, 1e-3), z);
  vec2 cell = fract(w*vec2(2., 1.));
  vec3 tex = mediaT(fract(w*vec2(.5, .25)));
  float frame = smoothstep(.03, .1, cell.x)*smoothstep(.03, .1, cell.y)*smoothstep(.97, .9, cell.x)*smoothstep(.97, .9, cell.y);
  float fog = smoothstep(.06, .6, d);                             // far walls melt into soft light, no shimmer
  vec3 c = mix(pal(floor(z)*.17 + uColorT)*.55, tex, mix(1., frame, .7))*fog;
  c += mix(vec3(1.), pal(uColorT), .3)*exp(-d*7.)*.5;
  return c + pal(uColorT + .5)*.003/(abs(ax - a.y) + .006)*.3*fog + pal(floor(z)*.17 + uColorT)*(1. - smoothstep(.03, .09, cell.y))*fog*(.25 + uBeat*.35);
}
#endif
#if SCENE == 34
// hyperspace star streaks with a faint nebula
vec3 sStars(vec2 p){
  float speed = .12 + uLevel*.06;
  float n1 = fbm(p*1.3 + T*.02);
  vec3 c = pal(n1 + uColorT)*smoothstep(.4, .85, fbm(p*2.1 - T*.03 + n1))*.5;
  c += pal(n1*1.4 + uColorT + .35)*pow(fbm(p*3.4 + T*.02 - n1*2.), 3.)*.55;      // second cloud layer
  vec2 dir = normalize(p + 1e-4);
  for(int L=0; L<4; L++){
    float fl = float(L);
    float z = fract(T*speed*.12 + fl*.25);
    float sc = mix(16., 1., z);
    vec2 q = p*sc + fl*13.;
    vec2 id = floor(q), f = fract(q) - .5;
    float h = hash(id + fl);
    if(h < .55) continue;
    vec2 d = f - (vec2(hash(id + 3.), hash(id + 7.)) - .5)*.6;
    float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
    float len = .03 + speed*z*z*length(p)*.6;
    float st = smoothstep(.05, 0., abs(across))*smoothstep(len, 0., abs(along));
    float life = smoothstep(0., .35, z)*smoothstep(1., .75, z);   // fade in and out, never pop
    c += mix(vec3(1.), pal(h + uColorT), .35)*st*life*(1.35 + uHigh*.4);
  }
  return c;
}
#endif

#if SCENE == 35
// aurora curtains rippling over a starry sky
vec3 sAurora(vec2 p){
  vec2 sg = floor(p*70.);
  float tw = step(.994, hash(sg))*(.55 + .45*sin(T*1.5 + hash(sg + 3.)*40.));
  vec3 c = vec3(tw)*.45*smoothstep(-.3, .9, p.y);
  for(int i=0; i<4; i++){
    float fi = float(i);
    float x = p.x*(.75 + fi*.12) + fi*1.9;
    float h = -.35 + fi*.17 + .35*fbm(vec2(x*.8 - T*.04*(1. + fi*.3), fi*3.7)) + .05*sin(x*2.3 + T*.25)*(1. + uBass*.8);
    float d = p.y - h;
    float curtain = smoothstep(-.025, .015, d)*exp(-max(d, 0.)*(3.2 - fi*.35));
    float rays = .45 + .55*noise(vec2(x*16., T*.3 + fi*5.));
    vec3 col = pal(fi*.17 + uColorT + max(d, 0.)*.5);
    c += col*curtain*rays*(.3 + spec(.04 + fi*.14)*.9);
  }
  return c + mediaP(p)*uMediaMix*.08;
}
#endif
#if SCENE == 36
// retro sun over a scrolling neon grid
vec3 sSynth(vec2 p){
  float hz = -.12;
  vec3 c = pal(uColorT + .6)*.1*smoothstep(.95, hz, p.y);
  // striped sun
  vec2 sp = p - vec2(0., .22);
  float sr = .46 + uSub*.03, sd = length(sp);
  float gap = clamp(-sp.y/sr, 0., 1.)*.55;
  float slat = step(gap, fract(sp.y*11. + T*.25));
  vec3 sun = mix(pal(uColorT + .05), pal(uColorT + .3), smoothstep(sr, -sr, sp.y));
  c += sun*smoothstep(sr, sr - .008, sd)*slat*(.85 + uBass*.2) + sun*.05/(abs(sd - sr) + .05)*.15;
  // mountains in front of the sun
  float mt = hz + .02 + .2*fbm(vec2(p.x*1.6 + 3., 2.))*smoothstep(.05, .9, abs(p.x));
  float hill = step(p.y, mt)*step(hz, p.y);
  c = mix(c, pal(uColorT + .65)*.05 + pal(uColorT + .4)*.35*exp(-(mt - p.y)*60.), hill);
  // the grid
  float dz = max(hz - p.y, .002);
  vec2 g = vec2(p.x/dz*.35, .35/dz + T*(.7 + uLevel*.5));
  vec2 gw = fwidth(g)*1.2;
  vec2 gl = abs(fract(g) - .5);
  float ln = max(1. - smoothstep(0., gw.x*1.5, .5 - gl.x), 1. - smoothstep(0., gw.y*1.5, .5 - gl.y));
  float fade = smoothstep(0., .35, hz - p.y);
  vec3 gc = pal(uColorT + .45)*ln*fade*(.7 + uBeat*.4) + pal(uColorT + .6)*.06*fade;
  c = p.y < hz ? gc + pal(uColorT + .5)*.25*exp(-(hz - p.y)*25.) : c;
  return c;
}
#endif
#if SCENE == 37
// swirling ink blooming in water
vec3 sInk(vec2 p){
  float t = T*.05;
  vec2 b = p*1.1;
  vec2 q = vec2(fbm(b + t), fbm(b - t + 5.2));
  vec2 r = vec2(fbm(b + q*2.2 + vec2(1.7, 9.2) + t*1.4 + uBass*.15), fbm(b + q*2.2 + vec2(8.3, 2.8) - t));
  float f = fbm(b + r*2.4);
  vec3 col = pal(f*1.4 + length(r)*.6 + uColorT);
  float ink = smoothstep(.38, .78, f);
  float edge = exp(-abs(f - .55)*35.);
  ink = .12 + ink*.88;
  return col*ink*(.75 + spec(.15)*.6) + mix(col, vec3(1.), .3)*edge*(.3 + uHigh*.6) + mediaP(p)*uMediaMix*.08;
}
#endif
#if SCENE == 38
// honeycomb windows onto your media, lit by the spectrum
vec4 hexCell(vec2 p){
  vec2 sz = vec2(1., 1.7320508), h = sz*.5;
  vec2 a = mod(p, sz) - h, b = mod(p - h, sz) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return vec4(g, p - g);
}
vec3 sHoney(vec2 p){
  float sc = 4.5;
  vec2 off = vec2(T*.04, T*.07);
  vec4 hc = hexCell(p*sc + off);
  vec2 g = hc.xy, id = hc.zw;
  vec2 cp = (id - off)/sc;
  vec2 ag = abs(g);
  float hd = max(dot(ag, vec2(.5, .8660254)), ag.x);
  float hh = hash(id);
  float f = clamp(length(cp)/1.8, 0., 1.);
  float lvl = spec(f*.8 + .02);
  float inner = smoothstep(.47, .45, hd);
  vec3 m = mediaP(cp + g/sc*(1. - .25*lvl));
  vec3 rim = pal(hh*.25 + f + uColorT);
  return m*inner*(.3 + lvl*.9) + rim*exp(-abs(hd - .48)*70.)*(.25 + lvl*1.1);
}
#endif
#if SCENE == 39
// lava lamp blobs merging and splitting
vec3 sLava(vec2 p){
  float ar = R.x/R.y, f = 0.;
  for(int i=0; i<7; i++){
    float fi = float(i);
    vec2 c0 = vec2(sin(T*.11*(1. + fi*.17) + fi*2.1)*ar*.55, sin(T*.08*(1. + fi*.23) + fi*1.3)*.72);
    float r = .17 + .08*hash(vec2(fi, 2.)) + spec(fi*.11 + .02)*.05;
    vec2 d = p - c0;
    f += r*r/(dot(d, d) + 1e-4);
  }
  float body = smoothstep(.85, 1.15, f);
  float rim = exp(-abs(f - 1.)*5.);
  vec3 col = pal(min(f, 6.)*.08 + p.y*.15 + uColorT);
  vec3 bg = pal(uColorT + .5)*.05*(1. - length(p)*.35);
  return bg + col*body*(.45 + .25*smoothstep(1., 5., f)) + mix(col, vec3(1.), .3)*rim*(.25 + uHigh*.45) + mediaP(p)*uMediaMix*.06;
}
#endif
#if SCENE == 40
// mountain ridges drawn by the spectrum, one line per band
vec3 sRidges(vec2 p){
  vec3 c = vec3(0.);
  float x = p.x/.95;
  float side = smoothstep(1.2, 1.05, abs(x));
  for(int i=0; i<22; i++){
    float fi = float(i);
    float y0 = .78 - fi*.074;
    float env = exp(-x*x*3.5);
    float n = noise(vec2(x*5.5 + fi*3.1, T*.3 + fi*.7));
    float amp = env*(.03 + (n*.7 + .3)*spec(fi/22.*.75 + .02)*.32);
    float d = p.y - (y0 + amp*side);
    c *= smoothstep(-.006, .002, d);                 // nearer ridges hide the ones behind
    float ln = smoothstep(.007, 0., abs(d))*side;
    c += mix(vec3(1.), pal(fi*.035 + uColorT), .55)*ln*(.55 + env*.7);
  }
  return c;
}
#endif

#if SCENE == 41
// the album cover as a sleeve, with a spinning record sliding out of it
vec3 sVinyl(vec2 p){
  vec3 c = coverTex(vec2(.5) + p*.12 + vec2(sin(T*.07), cos(T*.05))*.04)*.16*(1. - .3*length(p));
  float ar = R.x/R.y;
  float h = .6;
  vec2 c1 = vec2(-min(.58, ar*.34), 0.);
  vec2 c2 = c1 + vec2(h*(1.02 + .06*sin(T*.21)), 0.);
  float rr = h*.96*(1. + uBeat*.015);
  // record
  vec2 d = p - c2; float r = length(d);
  float spin = T*2.4*(.7 + uLevel*.5);
  if(r < rr){
    float a0 = atan(d.y, d.x);
    float t = (r - rr*.34)/(rr*.66);
    float groove = .5 + .5*sin(r*520.);
    float sheen = pow(max(0., cos(2.*(a0 - .8))), 10.) + .5*pow(max(0., cos(2.*(a0 + 1.2))), 16.);
    vec3 vin = vec3(.03) + vec3(.07)*groove;
    vin += mix(vec3(.8), pal(t*.6 + uColorT), .6)*sheen*(.3 + .6*spec(clamp(t, 0., 1.)*.8 + .02));
    vin += vec3(.25)*smoothstep(.012, 0., abs(r - rr + .01));                   // rim light
    vin += pal(t + uColorT + .3)*smoothstep(.55, 1., spec(clamp(t, 0., 1.)*.8 + .02))*.12*groove;
    if(r < rr*.34){
      vec2 q = rot(spin)*d/(rr*.68) + .5;
      vin = coverTex(q)*(.9 + uBeat*.1);
      vin *= smoothstep(.0, .015, abs(r - rr*.05) - .01);   // spindle hole
    }
    c = mix(c, vin, smoothstep(rr, rr - .006, r));
  }
  // sleeve shadow then sleeve
  vec2 e = abs(p - c1 - vec2(.025, -.03)) - h;
  c *= 1. - .6*exp(-max(max(e.x, e.y), 0.)*14.);
  vec2 sq = (p - c1)/(2.*h) + .5;
  vec2 ins = step(vec2(0.), sq)*step(sq, vec2(1.));
  vec3 sleeve = coverTex(sq) + .06*exp(-abs(sq.x - .5 - sin(T*.3)*.7)*20.);
  c = mix(c, sleeve, ins.x*ins.y);
  return c;
}
#endif
#if SCENE == 42
// the album cover floating with a gentle 3D tilt, glow and reflection
vec3 sFloat(vec2 p){
  vec2 bq = vec2(.5) + p*.16 + vec2(sin(T*.05), cos(T*.04))*.06;
  vec3 c = (coverTex(bq) + coverTex(bq + vec2(.07, .03)) + coverTex(bq - vec2(.05, .06)) + coverTex(bq + vec2(-.06, .05)))*.25;
  c *= .3*(1. - .35*length(p));
  float s = .58*(1. + uBeat*.025 + uSub*.03);
  vec2 cc = vec2(0., .1 + sin(T*.5)*.025);
  vec2 q = p - cc;
  float w = 1. + q.x*sin(T*.23)*.22 + q.y*sin(T*.31)*.16;
  vec2 uv = q/w/(2.*s) + .5;
  vec2 o = max(abs(uv - .5) - .5, 0.);
  float out_ = length(o);
  // glow and soft shadow around the cover
  c += pal(uColorT + uv.x*.3)*exp(-out_*14.)*(.12 + uBass*.15);
  if(out_ <= 0.){
    c = coverTex(uv);
    c += .14*exp(-pow((uv.x + uv.y) - fract(T*.12)*4. + 1., 2.)*60.);    // a light glint sweeping across
  } else if(uv.y < 0. && uv.y > -.4 && uv.x > 0. && uv.x < 1.){
    c += coverTex(vec2(uv.x, -uv.y))*.22*(1. + uv.y/.4);                  // reflection
  }
  // spectrum bars along the bottom
  float bx = (p.x/(R.x/R.y))*.5 + .5;
  float bi = floor(bx*56.);
  float bh = spec(bi/56.*.75 + .01)*.32;
  float bar = step(p.y, -1. + bh)*step(.18, fract(bx*56.));
  c += pal(bi/56. + uColorT)*bar*.55;
  return c;
}
#endif

// ---------- dance stream scenes: the dancer stays readable, effects happen around the movement ----------
#if SCENE >= 43
vec2 toSuv(vec2 p){ return p/vec2(R.x/R.y, 1.)*.5 + .5; }
// a small copy of the footage from a moment ago (0 = just now .. 3 = about half a second)
vec3 past(int i, vec2 suv){
  if(uHasMedia < .5) return mediaT(suv);
  if(i == 0) return sampleTex(uHist0, suv, uAspA, uFlipA, uKBz, uKBpan);
  if(i == 1) return sampleTex(uHist1, suv, uAspA, uFlipA, uKBz, uKBpan);
  if(i == 2) return sampleTex(uHist2, suv, uAspA, uFlipA, uKBz, uKBpan);
  return sampleTex(uHist3, suv, uAspA, uFlipA, uKBz, uKBpan);
}
float moved(vec3 a, vec3 b){ vec3 d = abs(a - b); return smoothstep(.07, .3, max(d.r, max(d.g, d.b))); }
#endif
#if SCENE == 43
// every move leaves colored echoes behind it
vec3 sEcho(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), c = grade(now)*(1.05 - uClear*.05);
  // where you are right now differs from every earlier picture: the echoes stay behind you there
  vec3 s0 = past(0, suv);
  float you = min(moved(past(1, suv), s0), min(moved(past(2, suv), s0), moved(past(3, suv), s0)));
  float keep = 1. - you*.85;
  for(int i=0; i<3; i++){
    float fi = float(i);
    vec2 q = (suv - .5)*(1. - (fi + 1.)*(.006 + uBass*.012)) + .5;    // older echoes sit slightly larger
    vec3 h = past(i + 1, q);
    float g = moved(h, past(0, q))*(.9 - fi*.2)*(1.15 - uClear*.45)*keep;
    vec3 ec = pal(uColorT + fi*.24)*(.25 + lum(h)*1.1)*(.8 + uBeat*.6);
    c = 1. - (1. - min(c, 1.))*(1. - min(ec*g, 1.));
  }
  return c*1.5;
}
#endif
#if SCENE == 44
// neon outline that flares where you move, with the world dimmed behind it
vec3 sAura(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv);
  vec2 e = vec2(1.6/640., 1.6/360.);
  float l1 = lum(mediaRaw(suv + vec2(e.x, 0.))), l2 = lum(mediaRaw(suv - vec2(e.x, 0.)));
  float l3 = lum(mediaRaw(suv + vec2(0., e.y))), l4 = lum(mediaRaw(suv - vec2(0., e.y)));
  float ed = smoothstep(.07, .4, length(vec2(l1 - l2, l3 - l4)));
  float halo = 0.;
  for(int i=0; i<8; i++){
    float a = float(i)*.7854; vec2 o2 = vec2(cos(a), sin(a)*R.x/R.y)*(.014 + uBass*.012);
    halo += moved(past(1, suv + o2), past(0, suv + o2));
  }
  halo /= 8.;
  vec3 c = grade(now)*mix(.45, .95, uClear);
  vec3 nc = pal(uColorT + suv.y*.35 + halo*.2);
  c += nc*ed*(.35 + halo*1.6 + uBeat*.45);
  c += pal(uColorT + .3 + suv.x*.2)*halo*(.4 + uBass*.7);
  return c*1.4;
}
#endif
#if SCENE == 45
// club lights: beams sweep down and light up the footage, with a small spectrum along the floor
vec3 sClub(vec2 p){
  vec2 suv = toSuv(p);
  vec3 m = grade(mediaRaw(suv));
  float ar = R.x/R.y;
  vec3 li = vec3(0.);
  for(int i=0; i<5; i++){
    float fi = float(i);
    vec2 src = vec2((fi - 2.)*.42*ar, 1.18);
    float ang = sin(T*(.32 + fi*.05) + fi*2.4)*.5 - (fi - 2.)*.14;
    vec2 d = p - src; vec2 dir = vec2(sin(ang), -cos(ang));
    float along = dot(d, dir), off = abs(d.x*dir.y - d.y*dir.x);
    float w = .035 + along*.13;
    float b = exp(-pow(off/w, 2.)*1.6)*smoothstep(0., .25, along)*exp(-along*.42);
    li += pal(uColorT + fi*.19)*b*(.35 + spec(.03 + fi*.13)*1.1);
  }
  float haze = .65 + .35*noise(p*2.3 + vec2(T*.15, -T*.05));
  vec3 c = m*(mix(.5, .95, uClear) + li*1.1) + li*haze*(.42 - uClear*.14);
  float bi = floor(suv.x*64.);
  float bh = spec(abs(bi/64. - .5)*1.5 + .01)*.1;
  c += pal(bi/64.*.5 + uColorT)*step(suv.y, bh)*step(.2, fract(suv.x*64.))*.55;
  return c*1.4;
}
#endif
#if SCENE == 46
// dance crew: you in the middle, delayed mirrored copies on both sides
vec3 sCrew(vec2 p){
  vec2 suv = toSuv(p);
  float sl = (suv.y - .5)*.07;
  float half_ = .185 + uBeat*.008;
  float x = suv.x - .5 - sl;
  float k = floor((x + half_)/(2.*half_));
  float lx = x - k*2.*half_;
  float ak = abs(k);
  vec2 q = vec2(.5 + (mod(ak, 2.) > .5 ? -lx : lx) + sl, suv.y);
  vec3 c;
  if(ak < .5) c = grade(mediaRaw(q))*1.05;
  else {
    vec3 h = grade(ak < 1.5 ? past(1, q) : past(2, q));
    c = mix(h, pal(lum(h)*.7 + k*.17 + uColorT)*(.25 + lum(h)*1.2), .55 - uClear*.25)*(.92 - ak*.12);
  }
  float edge = half_ - abs(lx);
  c *= smoothstep(0., .006, edge);
  c += pal(uColorT + k*.2 + suv.y*.3)*exp(-edge*130.)*(.35 + uBeat*.6);
  return c*1.4;
}
#endif

#if SCENE == 47
// for talking to chat: the footage as it is, with a soft glow breathing around the frame
vec3 sChat(vec2 p){
  vec2 suv = toSuv(p);
  vec3 c = grade(mediaRaw(suv))*1.06;
  vec2 d = min(suv, 1. - suv)*vec2(R.x/R.y, 1.);
  float e = min(d.x, d.y);
  float a = atan(p.y, p.x)/TAU;
  c += pal(a + uColorT)*exp(-e*(15. - uBass*4.))*(.2 + uLevel*.3);
  float w = suv.y - .035 - wave(suv.x)*.02*(.3 + uLevel);
  c += pal(suv.x*.6 + uColorT)*smoothstep(.0035, 0., abs(w))*.45*smoothstep(0., .12, suv.x)*smoothstep(1., .88, suv.x);
  return c*1.5;
}
#endif

// ---------- scene transitions: blend the frozen last frame of the old scene into the new one ----------
vec3 sceneMix(vec3 nw){
  if(uSx >= 1.) return nw;
  float x = uSx, e = x*x*(3. - 2.*x);
  int t = int(uSxType + .5);
  vec2 uv = v_uv, q = uv - .5;
  float ar = R.x/R.y;
  if(t == 2) q /= 1. + e*1.5;                                              // zoom through
  if(t == 3){ q.x *= ar; q = rot(e*1.6)*q*(1. + e*.6); q.x /= ar; }        // spin out
  if(t == 6){ q += (vec2(noise(uv*6. + T), noise(uv*6. - T + 5.)) - .5)*.22*e; q.y += e*e*.45*noise(vec2(uv.x*9., 1.)); }   // melt
  vec3 old = textureLod(uFreeze, q + .5, 0.).rgb;
  if(t == 0) return mix(old, nw, e);                                                          // crossfade
  if(t == 1) return mix(old, nw, step(noise(uv*vec2(ar, 1.)*7.)*.9 + hash(uv*R)*.1, x));       // dissolve
  if(t == 2) return mix(old, nw, smoothstep(.2, 1., x));                                      // zoom through
  if(t == 3) return mix(old, nw, smoothstep(.15, .9, x));                                     // spin out
  if(t == 4) return mix(old, nw, step(uv.x + .05*sin(uv.y*18. + T*4.), x*1.1 - .05));         // wipe
  if(t == 5) return mix(old, nw, step(.5, x)) + exp(-pow((x - .5)*6., 2.))*.9;                // flash
  if(t == 6) return mix(old, nw, e);                                                          // melt
  if(t == 7) return hash(floor(uv*vec2(10., 24.)) + floor(x*16.)) < x ? nw : old;             // glitch
  if(t == 8){ float r = length((uv - .5)*vec2(ar, 1.));                                       // iris
              return mix(nw, old, smoothstep(e*1.2 - .02, e*1.2 + .02, r)); }
  float sp = sin(x*PI);                                     // peaks in the middle of the transition
  if(t == 9){                                               // bitshift: rows slide in quantized steps, colors crunch, rows snap over
    float rows = 14. + 26.*hash(vec2(floor(x*6.), 2.));
    float row = floor(uv.y*rows);
    float h = hash(vec2(row, floor(x*12.)));
    float sh = floor((h - .5)*sp*(1. + uBass)*.5*24.)/24.;
    vec2 u2 = uv + vec2(sh, 0.);
    vec3 o2 = vec3(textureLod(uFreeze, u2 + vec2(.012*sp, 0.), 0.).r, textureLod(uFreeze, u2, 0.).g, textureLod(uFreeze, u2 - vec2(.012*sp, 0.), 0.).b);
    float lv = mix(32., 3., sp);
    o2 = floor(o2*lv)/lv;
    return mix(o2, nw, step(hash(vec2(row, 7.)), x*1.15 - .07));
  }
  if(t == 10){                                              // morph: old frame flows along the new effect's own motion,
    vec2 pp = q*vec2(ar, 1.);                               // and the new scene's brightest shapes surface first
    vec2 flow = vec2(sin(pp.y*3. + T*.9), cos(pp.x*3. + T*1.1))*(.05 + uWarp*.08);
    vec2 q2 = rot(uFbRot*40.*e)*(q + flow*e)/(1. + (uFbZoom - 1.)*30.*e);
    vec3 o2 = textureLod(uFreeze, q2 + .5, 0.).rgb;
    float n = noise(uv*vec2(ar, 1.)*5. + T*.3);
    return mix(o2, nw, smoothstep(0., .25, lum(nw)*.7 + n*.3 - (1. - x*1.25)));
  }
  if(t == 11){                                              // glitch slices that jolt on the beat
    float sl = floor(uv.y*(10. + 20.*hash(vec2(floor(T*8.), 3.))));
    float h = hash(vec2(sl, floor(T*12.)));
    float off = (h - .5)*.3*sp*(1. + uBeat*2.);
    vec2 u2 = uv + vec2(off, 0.);
    vec3 o2 = vec3(textureLod(uFreeze, u2 + vec2(.02*sp, 0.), 0.).r, textureLod(uFreeze, u2, 0.).g, textureLod(uFreeze, u2 - vec2(.02*sp, 0.), 0.).b);
    vec3 col = mix(o2, nw, step(h*.8 + .1, x));
    return col + step(.97 - sp*.05, hash(vec2(sl, floor(T*20.))))*.12*sp;
  }
  if(t == 12){                                              // pixel sort: bright old pixels streak down, the new scene rains in
    float colm = floor(uv.x*R.x/3.);
    float hc = hash(vec2(colm, 1.));
    float stre = step(.55 - sp*.3, lum(textureLod(uFreeze, uv, 0.).rgb))*e*(.15 + hc*.5);
    vec3 o2 = textureLod(uFreeze, uv + vec2(0., stre), 0.).rgb;
    return mix(o2, nw, step(1. - x*1.3 + hc*.3, uv.y));
  }
  if(t == 13){                                              // chroma warp: the color channels zoom apart
    vec3 o2 = vec3(textureLod(uFreeze, q/(1. + e*.8) + .5, 0.).r, textureLod(uFreeze, q/(1. + e*.4) + .5, 0.).g, textureLod(uFreeze, rot(e*.3)*q/(1. + e*.1) + .5, 0.).b);
    return mix(o2, nw, smoothstep(.25, 1., x));
  }
  if(t == 15){                                              // shockwave: a ring blasts out from the center and the new scene rides it in
    vec2 d = q*vec2(ar, 1.); float r = length(d);
    float front = e*1.45;
    float w = exp(-pow((r - front)*8., 2.));
    vec3 o2 = textureLod(uFreeze, uv + d/max(r, 1e-4)*w*.06*(1. + uBass), 0.).rgb;
    vec3 col = mix(nw, o2, smoothstep(front - .03, front + .03, r));
    return col + pal(r*.8 + uColorT)*w*.35*sp;
  }
  if(t == 16){                                              // kaleido fold: the old frame folds into a spinning kaleidoscope and dissolves
    vec2 pp = q*vec2(ar, 1.); float a = atan(pp.y, pp.x), r = length(pp);
    float seg = 6.2832/6.;
    float af = abs(mod(a + e*1.1, seg) - seg*.5) + e*1.1;
    vec2 k = vec2(cos(af), sin(af))*r*(1. - e*.35);
    vec2 plain = rot(e*1.1)*pp*(1. - e*.35);
    vec3 o2 = mix(textureLod(uFreeze, plain/vec2(ar, 1.) + .5, 0.).rgb, textureLod(uFreeze, k/vec2(ar, 1.) + .5, 0.).rgb, smoothstep(0., .5, x));
    return mix(o2, nw, smoothstep(.35, 1., x));
  }
  if(t == 17){                                              // burn: the old frame burns away along glowing edges
    vec2 pp = uv*vec2(ar, 1.);
    float n = noise(pp*3.5 + 7.)*.65 + noise(pp*10.)*.35;
    float th = x*1.3 - .15;
    float edge = smoothstep(.07, 0., abs(n - th));
    return mix(old, nw, step(n, th)) + pal(n*2. + uColorT)*edge*1.3*sp;
  }
  // 14 shatter: the old frame breaks into shards that fly outward
  vec2 g = uv*vec2(ar, 1.)*5., gid = floor(g), gf = fract(g);
  float md = 8.;
  vec2 mid = vec2(0.);
  for(int yy=-1; yy<=1; yy++) for(int xx=-1; xx<=1; xx++){
    vec2 o = vec2(xx, yy);
    vec2 hh = vec2(hash(gid + o), hash(gid + o + 11.));
    float d = length(o + hh - gf);
    if(d < md){ md = d; mid = gid + o + hh; }
  }
  float hs = hash(floor(mid));
  float lt = clamp((x - hs*.4)/(1. - hs*.36), 0., 1.);
  vec2 cc = mid/5./vec2(ar, 1.);
  vec2 dirv = normalize(cc - .5 + 1e-3);
  vec3 o2 = textureLod(uFreeze, cc + rot(-lt*(hs - .5)*2.)*(uv - cc - dirv*lt*lt*.5)/(1. + lt*.4), 0.).rgb;
  return mix(o2, nw, smoothstep(.55, 1., lt));
}

void main(){
  float ar = R.x/R.y;
  vec2 p0 = (v_uv*2. - 1.)*vec2(ar, 1.);
  vec2 p = p0;
  p += uWarp*.12*vec2(sin(p.y*3. + T*.9), cos(p.x*3. + T*1.1))*(.25 + uMidBass*1.3);   // mid-bass warps space
  p = rot(uRot)*p;
  p /= 1. + uSub*.16*uPulse;                                                            // sub-bass pumps the zoom

  vec3 c;
#if SCENE == 0
  c = sJulia(p);
#elif SCENE == 1
  c = sMandel(p);
#elif SCENE == 2
  c = sTunnel(p);
#elif SCENE == 3
  c = sHalo(p);
#elif SCENE == 4
  c = sKali(p);
#elif SCENE == 5
  c = sWave(p);
#elif SCENE == 6
  c = sGlitch(p);
#elif SCENE == 7
  c = sApo(p);
#elif SCENE == 8
  c = sMandala(p);
#elif SCENE == 9
  c = sDroste(p);
#elif SCENE == 10
  c = sMosaic(p);
#elif SCENE == 11
  c = sComplex(p);
#elif SCENE == 12
  c = sNeon(p);
#elif SCENE == 13
  c = sRipple(p);
#elif SCENE == 14
  c = sHalftone(p);
#elif SCENE == 15
  c = sVHS(p);
#elif SCENE == 16
  c = sJuliaTex(p);
#elif SCENE == 17
  c = sShards(p);
#elif SCENE == 18
  c = sRain(p);
#elif SCENE == 19
  c = sCel(p);
#elif SCENE == 20
  c = sSpeed(p);
#elif SCENE == 21
  c = sSakura(p);
#elif SCENE == 22
  c = sSparkle(p);
#elif SCENE == 23
  c = sPanels(p);
#elif SCENE == 24
  c = sPicTunnel(p);
#elif SCENE == 25
  c = sLED(p);
#elif SCENE == 26
  c = sPrism(p);
#elif SCENE == 27
  c = sTrails(p);
#elif SCENE == 28
  c = sBokeh(p);
#elif SCENE == 29
  c = sRing(p);
#elif SCENE == 30
  c = sTriMirror(p);
#elif SCENE == 31
  c = sFisheye(p);
#elif SCENE == 32
  c = sStained(p);
#elif SCENE == 33
  c = sCorridor(p);
#elif SCENE == 34
  c = sStars(p);
#elif SCENE == 35
  c = sAurora(p0/(1. + uSub*.05*uPulse));   // horizon scenes stay upright
#elif SCENE == 36
  c = sSynth(p0/(1. + uSub*.05*uPulse));   // horizon scenes stay upright
#elif SCENE == 37
  c = sInk(p);
#elif SCENE == 38
  c = sHoney(p);
#elif SCENE == 39
  c = sLava(p);
#elif SCENE == 40
  c = sRidges(p0/(1. + uSub*.05*uPulse));   // horizon scenes stay upright
#elif SCENE == 41
  c = sVinyl(p0);
#elif SCENE == 42
  c = sFloat(p0);
#elif SCENE == 43
  c = sEcho(p);
#elif SCENE == 44
  c = sAura(p);
#elif SCENE == 45
  c = sClub(p);
#elif SCENE == 46
  c = sCrew(p);
#elif SCENE == 47
  c = sChat(p0);
#endif

  // tonemap on the brightest channel so colors keep their hue and saturation
  // instead of washing out to grey-white
  c = max(c, 0.);
  float mx = max(max(c.r, c.g), c.b);
  c *= (1. - exp(-mx*1.4))/max(mx, 1e-4);
#if PHOTO == 0
  c = noBrown(c, .9);
#endif

#if SCENE < 43
  // dance stream: keep the dancer readable by blending the clean footage back in
  if(uClear > .001 && uHasMedia > .5) c = mix(c, max(mediaP(p), c*.35), uClear*.6);
#endif

  // raw media layer on top
  if(uHasMedia > .5 && uMediaLayer > .001){
    vec2 mp = kal(p0, uKal)/(1. + uSub*.12*uPulse);
    vec3 m = mediaP(mp);
    int bm = int(uBlend + .5);
    vec3 b;
    if(bm == 0) b = 1. - (1. - c)*(1. - m);
    else if(bm == 1) b = c*m*1.8;
    else if(bm == 2) b = abs(c - m);
    else if(bm == 3) b = mix(m, c, smoothstep(.2, .6, lum(c)));
    else if(bm == 4) b = c + m*.8;
    else b = m;
    float key = uKey > .001 ? smoothstep(uKey, uKey + .08, lum(m)) : 1.;
    c = mix(c, b, uMediaLayer*key);
  }

  // feedback / trails
  vec2 fp = v_uv - .5;
  fp.x *= ar; fp = rot(uFbRot)*fp; fp /= uFbZoom; fp.x /= ar;
  fp += .004*uWarp*(.5 + uMidBass)*vec2(sin(v_uv.y*9. + T), cos(v_uv.x*9. + T*1.3));
#if SCENE == 18
  fp.y += .006*(.4 + uBass*1.5);   // pixel rain falls
#endif
  if(uHasMedia > .5 && uMediaDisp > .001){
    float e = .004;
    float l0 = lum(mediaRaw(v_uv)), lx = lum(mediaRaw(v_uv + vec2(e,0.))), ly = lum(mediaRaw(v_uv + vec2(0.,e)));
    fp += vec2(lx - l0, ly - l0)*uMediaDisp*.12;
  }
  vec3 prev = textureLod(uPrev, fp + .5, 0.).rgb;
  prev = hueRot(prev, uFbHue);
  prev = max(prev*uFb - .003, 0.);
  prev = mix(prev, min(prev*prev*1.25, prev), uCrisp);   // dim trail edges fade first, so colors don't smear together
  c = max(c, prev);
  c = sceneMix(c);

  o = vec4(c, 1.);
}`;

MV.POST_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uTex, uPal, uOv;
uniform vec2 R;
uniform float uChroma, uHue, uVign, uMirror, uInvert, uBeat, uFlash, uPoster, uHigh, uGlow, uGrain, uAlpha, uTime, uBright, uVib, uPunch;
uniform float uMono, uMonoHard;            // black & white
uniform float uLimit, uMaxLod;             // brightness limiter (uses the frame's average brightness)
uniform sampler2D uEma;                    // recent average brightness (1x1)
uniform float uGuard;                      // flash guard: caps sudden whole-screen brightness jumps
uniform float uStrobe, uStrobeKind;        // 0..1 flash envelope; 0 white flash, 1 invert, 2 gate
uniform float uBlack;                      // blackout fade
uniform float uOvOn, uOvAlpha, uOvPulse, uOvStyle, uOvGlow, uOvKeep;
uniform vec2 uOvAnchor;
vec3 hueRot(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.-ca);
}
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
void main(){
  vec2 uv = v_uv;
  int m = int(uMirror + .5);
  if(m == 1 || m == 3) uv.x = .5 - abs(uv.x - .5);
  if(m == 2 || m == 3) uv.y = .5 - abs(uv.y - .5);
  vec2 d = (uv - .5)*uChroma*(.006 + uBeat*.02 + uHigh*.006)*(1. - uMono);
  vec3 c = vec3(textureLod(uTex, uv + d, 0.).r, textureLod(uTex, uv, 0.).g, textureLod(uTex, uv - d, 0.).b);
  if(uGlow > .001){
    vec3 g = vec3(0.);
    vec2 px = 1./R;
    for(int i=0; i<12; i++){
      float a = float(i)*.5236 + .26;
      vec3 t = textureLod(uTex, uv + vec2(cos(a), sin(a))*px*20.*(1. + uBeat), 1.5).rgb;   // a blurrier mip level does the soft spread
      g += max(t - .55, 0.);
    }
    c += g/12.*uGlow*1.8;
  }
  if(uLimit > .001){
    float al = lum(textureLod(uTex, vec2(.5), uMaxLod).rgb);
    c *= mix(1., clamp(.42/max(al, .01), .45, 1.), uLimit);
  }
  c = hueRot(c, uHue);
  c *= uBright;
  // vibrance: lifts dull, greyish colors the most and leaves vivid ones alone
  c = max(c, 0.);
  float l = lum(c);
  float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
  c = max(mix(vec3(l), c, 1. + uVib*1.1*(1. - sat)), 0.);
  // punch: gentle S-curve so darks go properly black instead of muddy
  c = clamp(c, 0., 1.);
  c = mix(c, c*c*(3. - 2.*c), uPunch);
  // black & white: soft greyscale -> hard graphic black/white
  if(uMono > .001){
    float y = lum(c);
    float hard = smoothstep(.5 - .3*(1. - uMonoHard), .5 + .3*(1. - uMonoHard) + .001, y);
    c = mix(c, vec3(mix(y, hard, uMonoHard)), uMono);
  }
  if(uPoster > 1.5) c = floor(c*uPoster + .5)/uPoster;
  vec2 q = uv - .5;
  c *= 1. - uVign*dot(q,q)*2.;
  c += uBeat*uFlash*.12;
  if(uGuard > .001){
    // compare this frame's brightness with the recent average and cap sudden spikes
    float cur = lum(textureLod(uTex, vec2(.5), uMaxLod).rgb)*uBright + uBeat*uFlash*.12;
    float ema = textureLod(uEma, vec2(.5), 0.).r;
    float allowed = ema*1.45 + .05;
    if(cur > allowed) c *= mix(1., allowed/cur, uGuard);
  }
  if(uInvert > .5) c = 1. - c;
  // strobe
  int sk = int(uStrobeKind + .5);
  if(sk == 0) c = mix(c, vec3(1.), uStrobe);
  else if(sk == 1) c = mix(c, 1. - c, step(.5, uStrobe));
  else c *= uStrobe;
  c += (hash(v_uv*R + fract(uTime)*91.) - .5)*uGrain*.15;
  c = clamp(c, 0., 1.);
  float alpha = 1.;
  if(uAlpha > .5) alpha = clamp(max(c.r, max(c.g, c.b))*1.6, 0., 1.);
  // blackout (the overlay can stay on top)
  c *= 1. - uBlack;
  alpha *= 1. - uBlack*(uAlpha > .5 ? 1. : 0.);

  // overlay: event name / tagline / logo, drawn into the picture so OBS and recordings get it
  if(uOvOn > .5 && uOvAlpha > .001){
    vec2 ouv = (v_uv - uOvAnchor)/(1. + uOvPulse) + uOvAnchor;
    vec4 ov = textureLod(uOv, ouv, 0.);
    float g = 0.;
    vec2 px = 1./R;
    for(int i=0; i<10; i++){
      float a = float(i)*.6283;
      g += textureLod(uOv, ouv + vec2(cos(a), sin(a))*px*10., 0.).a + textureLod(uOv, ouv + vec2(cos(a), sin(a))*px*22., 0.).a*.6;
    }
    g /= 16.;
    float keep = mix(1., uOvKeep, uBlack);
    int st = int(uOvStyle + .5);
    vec3 palC = textureLod(uPal, vec2(fract(ouv.x*.7 + uTime*.04), .5), 0.).rgb;
    vec3 col = ov.rgb;
    if(st == 1) col = ov.rgb*palC*1.15;           // palette fill (text is drawn white)
    vec3 glowC = st == 1 ? palC : vec3(1.);
    if(uMono > .5) { col = vec3(lum(col)); glowC = vec3(1.); }
    float A = uOvAlpha*keep;
    c += glowC*g*uOvGlow*A*(1. - ov.a)*(1. + uBeat*.6);
    c = c*(1. - clamp(ov.a*A, 0., 1.)) + col*A;     // overlay texture is premultiplied
    alpha = max(alpha, clamp((ov.a + g*uOvGlow)*A, 0., 1.));
  }
  o = uAlpha > .5 ? vec4(min(c*min(1., alpha*1.2), vec3(alpha)), alpha) : vec4(c, 1.);
}`;

// keeps a running average of frame brightness for the flash guard
MV.EMA_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uTex, uPrevEma;
uniform float uMaxLod, uK;
void main(){
  float cur = dot(textureLod(uTex, vec2(.5), uMaxLod).rgb, vec3(.2126, .7152, .0722));
  float prev = textureLod(uPrevEma, vec2(.5), 0.).r;
  o = vec4(mix(prev, cur, uK), 0., 0., 1.);
}`;

// makes the small footage copies used by the dance stream scenes
MV.COPY_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uTex;
void main(){ vec2 e = vec2(.25/640., .25/360.); o = vec4((textureLod(uTex, v_uv + e, 0.).rgb + textureLod(uTex, v_uv - e, 0.).rgb)*.5, 1.); }`;
