// MuVis — GLSL shaders
// Scene pass: one of the scenes, the media layer, and a warped copy of the previous
// frame (Milkdrop-style trails). Post pass: mirror, RGB split, glow, hue, grain,
// posterize, vignette, flash, optional transparent output for OBS.

window.MV = window.MV || {};

// m: true = media-focused scene (still works without media, using a procedural stand-in)
MV.SCENES = [
  { name: 'Julia Bloom', soft: true },
  { name: 'Mandelbrot Dive', soft: true },
  { name: 'Warp Tunnel' },
  { name: 'Spectrum Halo' },
  { name: 'Kaliset Nebula', soft: true },
  { name: 'Silk Waves' },
  { name: 'Media Glitch', m: true },
  { name: 'Apollonian Lace', soft: true },
  { name: 'Media Mandala', m: true  },
  { name: 'Droste Zoom', m: true  },
  { name: 'Mosaic Grid', m: true },
  { name: 'Complex Mirror', m: true },
  { name: 'Neon Edges', m: true },
  { name: 'Ripple Pool', m: true  },
  { name: 'Screen Print', m: true  },
  { name: 'VHS Tape', m: true },
  { name: 'Fractal Mirror', m: true, soft: true  },
  { name: 'Shattered Glass', m: true },
  { name: 'Pixel Rain', m: true },
  { name: 'Anime Cel', m: true, anime: true },
  { name: 'Speed Lines', m: true, anime: true },
  { name: 'Cherry Blossom', m: true, anime: true },
  { name: 'Lens Glints', m: true, anime: true },
  { name: 'Manga Panels', m: true, anime: true },
  { name: 'Picture Tunnel', m: true  },
  { name: 'LED Wall', m: true  },
  { name: 'Prism Glass', m: true  },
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
  { name: 'Ink Bloom', soft: true },
  { name: 'Hex Glass', m: true  },
  { name: 'Liquid Chrome' },
  { name: 'Pulse Ridges' },
  { name: 'Vinyl', m: true },
  { name: 'Cover Float', m: true },
  { name: 'Motion Echo', m: true, dance: 2 },
  { name: 'Neon Aura', m: true, dance: 2 },
  { name: 'Club Lights', m: true, dance: 2 },
  { name: 'Dance Crew', m: true, dance: 2 },
  { name: 'Clean View', m: true, chat: true },
  { name: 'Laser Show', m: true, dance: 2 },
  { name: 'Hologram Stage', m: true, dance: 2 },
  { name: 'Color Cut', m: true, dance: 2, anime: true, tags: ['op'] },
  { name: 'Stardust', m: true, dance: 2 },
  { name: 'Big Screen', m: true, dance: 2 },
  { name: 'Overdrive', m: true, dance: 2, anime: true, tags: ['op'] },
  { name: 'Mirror Lake', m: true, dance: 2 },
  { name: 'Kaleido Frame', m: true, dance: 2 },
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

// Every scene is its own program: the renderer inserts "#define SCENE n". Windows' shader compiler gets very slow
// when a lot of code is repeated (every call is pasted in full), so anything big that scenes share is kept out of
// them: photo transitions (MV.MEDIA_FRAG) and scene transitions (MV.SX_FRAG) are small programs of their own.
const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;

uniform vec2 R;
uniform float T, uTime;
uniform float uBass, uMid, uHigh, uLevel, uBeat;
uniform float uSub, uMidBass, uLowMid, uUpMid;   // the six bands: sub, bass, midBass, lowMid, upMid, treble(=uHigh)
uniform sampler2D uPrev, uMedia, uSpec;

// your photo, video or footage. While one photo changes into another, this is the finished mix of the two.
uniform float uHasMedia, uAspA, uFlipA, uKBz;
uniform vec2 uKBpan;
uniform float uFit, uTiles, uMZoom, uMRot, uBright, uContrast, uSat, uCMode, uEdge, uMPix, uMBass, uKey, uMFlash;

uniform float uCrisp;
uniform float uClear;          // dance stream: how clearly the footage shows (0..1)
uniform sampler2D uHist0, uHist1, uHist2, uHist3;   // small copies of the footage from a moment ago
uniform float uFb, uFbZoom, uFbRot, uFbHue, uWarp, uMediaMix, uMediaLayer, uMediaDisp, uBlend, uPulse;
uniform float uKal, uColorT, uIterJ, uIterM, uIterK, uZoom, uRot, uFn;
uniform vec2 uC, uCenter, uK;
uniform sampler2D uPal;   // 256x1 looping palette gradient
uniform float uLift, uStep, uStepT, uBarT;   // how hard the song goes; a slow beat counter, seconds since its last step and since every 4th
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

`;

MV.SCENE_FRAG = HEAD + `
uniform sampler2D uCover;      // the current photo by itself, for scenes that show it as a sleeve or a frame
uniform float uAspC, uFlipC;
vec3 mediaRaw(vec2 suv){ return sampleTex(uMedia, suv, uAspA, uFlipA, uKBz, uKBpan); }

// dark orange reads as brown and dark yellow as murk: lean those shadows to plum and teal instead (bright golds stay gold)
vec3 noBrown(vec3 c, float k){
  float mx = max(c.r, max(c.g, c.b)), rg = (c.r - c.g)/max(mx, 1e-3);
  float d = k*clamp((min(c.r, c.g) - c.b)/max(mx, 1e-3)*2.2, 0., 1.)*(1. - smoothstep(.2, .7, mx));
  return mix(c, vec3(c.r*mix(1., .5, smoothstep(0., .25, -rg)), c.g*mix(1., .5, smoothstep(0., .25, rg)), max(c.b, mx*.72)), d);
}
// the same hue with the grey taken out: pale palette colors stay colorful as light on dark
vec3 rich(vec3 c){ float mn = min(c.r, min(c.g, c.b)), mx = max(c.r, max(c.g, c.b)); return (c - mn*.75)*mx/max(mx - mn*.75, 1e-3); }
// a dark version of a palette color that never turns brown
vec3 deep(float t, float k){ return noBrown(rich(pal(t))*k, 1.); }
// your picture as light in the palette's colors, for showing it inside fractals and tunnels
vec3 ghost(vec3 m){ float l = lum(m); return rich(pal(uColorT + .12 + l*.3))*l*l*1.5; }
vec3 evening(vec3 m, float k){
  vec3 n = mix(m, rich(m), .45);
  return n*k*mix(vec3(1.), mix(rich(pal(uColorT + .5)), vec3(.3, .36, 1.), .6)*.8, smoothstep(.2, .7, lum(m))*.8);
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
  vec3 m = mediaRaw(suv);
  if(uHasMedia < .5) return m;                 // the stand-in pattern (see MV.MEDIA_FRAG)
  vec3 c = grade(m);
  if(uEdge > .001){
    float e = .0025;
    float l0 = lum(m), lx = lum(mediaRaw(suv + vec2(e,0.))), ly = lum(mediaRaw(suv + vec2(0.,e)));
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
  if(uAspC > 1.) m.x /= uAspC; else m.y *= uAspC;
  vec2 uv = clamp(m + .5, 0., 1.);
  if(uFlipC > .5) uv.x = 1. - uv.x;
  return grade(textureLod(uCover, uv, 0.).rgb);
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
  if(i >= uIterJ) c = rich(pal(trap*1.2 + uColorT))*(.05 + .3*trap*trap);          // the inside: dark, lit toward its edge
  else {
    float sm = i - log2(log2(dot(z,z))) + 4.;
    float nr = smoothstep(1.5, 13., sm);                          // glows near the shape, falls into the dark away from it
    c = pal(sm*.04 + uColorT)*(.5 + spec(fract(sm*.03))*1.3)*(.07 + .93*nr*nr);
  }
  return c + ghost(mediaP(tz*.8))*uMediaMix*smoothstep(1.1, 0., trap)*1.2;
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
  if(i >= uIterM) return deep(uColorT + .2, .07) + ghost(mediaP(z*.5))*uMediaMix*.6;
  float sm = i - log2(log2(dot(z,z)));
  return pal(sm*.026 + uColorT)*(.6 + spec(fract(sm*.012))*1.5)*mix(.14, 1., smoothstep(2., 16., sm));
}
#endif

#if SCENE == 2
vec3 sTunnel(vec2 p){
  p = kal(p, uKal);
  float r = length(p) + 1e-3, a = atan(p.y,p.x);
  vec2 tuv = vec2(a/TAU*2. + T*.03, .72/r + T*.32);              // gentle forward drift
  float rings = spec(fract(tuv.y*.08))*.5 + .25;                  // rings breathe instead of strobing
  vec3 c = rich(pal(tuv.y*.05 + uColorT))*rings*(.75 + .25*sin(tuv.x*TAU*4.));
  // glowing hoops and rails give it depth
  float hoop = floor(tuv.y), hp = abs(fract(tuv.y) - .5), rl = abs(fract(tuv.x*5.) - .5);
  c = c*.22 + pal(hoop*.13 + uColorT)*(smoothstep(.455, .5, hp)*(.9 + 2.6*spec(fract(hoop*.11 + .03))) + exp(-(.5 - hp)*9.)*.42 + smoothstep(.478, .5, rl)*.75);
  c *= smoothstep(.04, .45, r);                                   // fades out before the stripes get tight
  c += rich(pal(uColorT + .5))*.03/(r*r + .03)*(.5 + uBass*.6);
  return c;
}
#endif

#if SCENE == 3
// a precise ring of spectrum bars around a thin waveform
vec3 sHalo(vec2 p){
  p = kal(p, uKal);
  float r = length(p), a = atan(p.x, p.y);
  float x = abs(a)/PI, n = 84.;
  float seg = floor(x*n)/n, bh = spec(seg*.85 + .01), px = 2./R.y;
  float inner = .5 + uBass*.05, len = .012 + bh*.62;
  float w = step(abs(fract(x*n) - .5), .28);
  float bar = w*smoothstep(-px, px, r - inner)*smoothstep(px, -px, r - inner - len);
  float up = clamp((r - inner)/.6, 0., 1.);
  vec3 A = rich(pal(uColorT + seg*.5 + up*.35));
  vec3 c = A*bar*(.7 + up*2.6 + bh*.7);
  c += A*w*smoothstep(-px, px, inner - r)*smoothstep(px, -px, inner - r - len*.32)*.35;        // short reflection inward
  c += mix(A, vec3(1.), .5)*smoothstep(px*2.5, 0., abs(r - inner + .012))*.7;
  c += rich(pal(uColorT + .1))*exp(-abs(r - inner)*4.5)*(.08 + uBass*.28);                     // its light on the haze
  float wv = .33 + wave(x*.5)*.07*(1. + uLevel*2.);
  c += mix(rich(pal(uColorT + .5)), vec3(1.), .4)*smoothstep(px*2.5, 0., abs(r - wv))*(.55 + uLevel);
  c += deep(uColorT + .45, .07)*(1.3 - r*.6);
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
  return c*(1. + uMediaMix*(lum(mediaP(q*.15))*1.6 - .4));
}
#endif

#if SCENE == 5
// silk: a sheet of fine lines rolling through the dark, each one listening to its own part of the music
vec3 sWave(vec2 p){
  vec3 c = deep(uColorT + .5, .055)*(1.25 - length(p)*.45);
  float px = 2./R.y, calm = exp(-p.x*p.x*.22);
  float amp = (.2 + uBass*.2 + uLift*.08)*calm;
  for(int i=0; i<28; i++){
    float f = float(i)/27.;
    float y = sin(p.x*1.25 + T*.42 + f*2.1)*amp*1.5 + sin(p.x*2.6 - T*.31 + f*3.7)*amp*.62 + (f - .5)*(.34 + .3*sin(p.x*.8 + T*.17));
    y += wave(fract(p.x*.12 + f*.31 + .5))*.05*uLevel*calm;
    float s = spec(f*.75 + .02), d = abs(p.y - y);
    float ln = px*1.1/(d + px*1.1);
    c += pal(uColorT + f*.45 + p.x*.05)*(ln*ln*(.35 + s*1.5) + exp(-d*22.)*.012*(1. + s*2.))*(.35 + .65*sin(f*PI));
  }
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
  float far = clamp(log(sc)*.17, 0., 1.);                                            // small bubbles sit deeper in the dark
  vec3 A = rich(pal(orb*.8 + uColorT)); A = (A - min(A.r, min(A.g, A.b))*.85)*1.25;          // deep, pure color inside the bubbles
  vec3 col = A*(.03 + orb*.13 + spec(fract(orb*2.))*.42)*smoothstep(0., .02, d)*(1. - far*.6);
  vec3 L = pal(orb*.5 + .3 + uColorT);
  col += mix(rich(L), L, .3)*.0018/(d + .0018)*(.75 + uHigh*2.)*(1. - far*.35);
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
// a pool of light: ripples bend your footage, caustic threads drift over it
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
  vec2 u = p*2.1 + vec2(T*.12, -T*.07); float ca = 0.;
  for(int i=0; i<3; i++){                                                  // caustics: light folding through moving water
    float f = float(i);
    u += vec2(sin(u.y*1.7 + T*(.5 + f*.13) + f), cos(u.x*1.5 - T*(.42 + f*.1) + f*2.))*.55;
    ca += .055/(abs(sin(u.x + f)*cos(u.y - f*.7)) + .055);
  }
  ca = smoothstep(.55, 2.1, ca);
  q += .012*vec2(sin(p.y*7. + T), cos(p.x*6. + T))*(.4 + uLevel) + ca*.006;
  vec3 m = mediaP(q);
  vec3 A = rich(pal(uColorT + p.y*.12)), B = rich(pal(uColorT + .3 + p.x*.1));
  vec3 c = mix(m, rich(m)*1.12, .5)*(.86 + uLevel*.3);
  c += A*ca*(.2 + uMid*.35)*(1.1 - lum(m)) + mix(B, vec3(1.), .35)*min(glow, 1.2)*.75;
  return c + B*smoothstep(.2, 1.5, length(p))*.1;
}
#endif

#if SCENE == 14
// screen print: your picture in two inks through a fine dot screen
vec3 sHalftone(vec2 p){
  float n = 78., px = n/R.y*1.4;
  vec2 q = rot(.52)*p*n*.5, id = floor(q), f = fract(q) - .5;
  vec3 m = mediaP(rot(-.52)*((id + .5)/(n*.5)));
  float l = smoothstep(.02, .85, lum(m)*.55 + max(m.r, max(m.g, m.b))*.45);
  float a = sqrt(l)*.74*(1. + uBeat*.07);
  float d1 = smoothstep(a + px, a - px, length(f));
  float l2 = lum(mediaP(p + vec2(.012 + uBass*.01, 0.))), a2 = sqrt(l2)*.62;               // second ink, a hair out of register like a real print
  float d2 = smoothstep(a2 + px, a2 - px, length(fract(rot(1.31)*p*n*.5) - .5));
  vec3 paper = deep(uColorT + .5, .13) + vec3(.012, .012, .03);
  vec3 i1 = mix(rich(pal(uColorT + l*.25)), rich(m)/max(max(m.r, max(m.g, m.b)), .3), .45), i2 = rich(pal(uColorT + .4));
  vec3 c = paper + i2*d2*.3;
  c = mix(c, i1*(.35 + l*1.05), d1*.93);
  return mix(c, vec3(1.), smoothstep(.72, 1., l)*d1*.5);
}
#endif

#if SCENE == 15
// a worn party tape: tracking wobble, color bleed, light leaks and a PLAY badge
float glyph(vec2 q, int bits){ ivec2 g = ivec2(floor(q*5.)); if(g.x < 0 || g.x > 4 || g.y < 0 || g.y > 4) return 0.; return float((bits >> (g.y*5 + 4 - g.x)) & 1); }
vec3 sVHS(vec2 p){
  vec2 uv = v_uv;
  float line = floor(uv.y*240.);
  float w = wave(uv.y)*.025*(.3 + uLevel*2.);
  float track = step(.982 - uBeat*.06, hash(vec2(line*.1, floor(T*15.))))*(hash(vec2(line, floor(T*30.))) - .5)*.25;
  float bandY = fract(uv.y*.5 - T*.05), band = smoothstep(.05, 0., abs(bandY - .5));
  float foot = smoothstep(.055, .035, uv.y);                                // the torn strip at the bottom of every tape
  uv.x += w + track + band*.02*sin(uv.y*90. + T*20.) + foot*(.05 + .12*hash(vec2(line, floor(T*12.))));
  vec2 pp = (uv*2. - 1.)*vec2(R.x/R.y, 1.);
  float s = .012 + uHigh*.014;
  vec3 mid = mediaP(pp);
  vec3 c = vec3(mediaP(pp + vec2(s, 0.)).r, mid.g, mediaP(pp - vec2(s, 0.)).b);
  vec3 bleed = mediaP(pp - vec2(.045, 0.));                                 // color runs to the side, the shapes stay
  c += (bleed - lum(bleed))*.45;
  float l = lum(c);
  vec3 A = rich(pal(uColorT + .05)), B = rich(pal(uColorT + .5));
  c = mix(c, c*mix(B, A, smoothstep(.0, .9, uv.y + (l - .5)*.4))*1.7, .22 + uTint*.35);
  c += mix(B, A, uv.y)*.13*(1. - smoothstep(0., .6, l));                     // blacks lift into color, not grey
  c += A*smoothstep(.62, 1.15, uv.x + .12*sin(uv.y*3. + T*.4))*(.3 + uBass*.35) + B*smoothstep(.3, -.12, uv.x + .1*sin(uv.y*2.5 - T*.3))*(.2 + uMid*.3);   // light leaks
  c *= .84 + .16*sin(uv.y*R.y*PI*.5);
  float n = hash(uv*R + fract(T));
  c += (n - .5)*.09 + band*(.05 + .16*step(.8, n)) + foot*step(.55, n)*.45;
  // PLAY >
  vec2 g = (vec2(v_uv.x*R.x/R.y, v_uv.y) - vec2(.07, .885))/.045;
  float t = glyph(g, 0x1E8FA10) + glyph(g - vec2(1.2, 0.), 0x108421F) + glyph(g - vec2(2.4, 0.), 0x0E8FE31) + glyph(g - vec2(3.6, 0.), 0x1151084);
  g -= vec2(5., 0.);
  t += step(0., g.x)*step(g.x, .85 - abs(g.y - .5)*1.7);
  return mix(c, vec3(.92, 1., .96), clamp(t, 0., 1.)*.8);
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
// shattered glass: big shards that shift apart on the beat, thin bright fractures between them
vec3 sShards(vec2 p){
  vec2 g = rot(.5)*p*vec2(2.1, 2.9), id = floor(g), f = fract(g), mo = vec2(0.), mr = vec2(0.); float md = 8.;
  for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec2 o = vec2(x, y), r = o + .5 + .45*sin(T*.16 + TAU*vec2(hash(id + o), hash(id + o + 19.))) - f;
    float d = dot(r, r); if(d < md){ md = d; mr = r; mo = o; }
  }
  float ed = 8.; vec2 en = vec2(0.);
  for(int y=-2; y<=2; y++) for(int x=-2; x<=2; x++){
    vec2 o = mo + vec2(x, y), r = o + .5 + .45*sin(T*.16 + TAU*vec2(hash(id + o), hash(id + o + 19.))) - f, q = r - mr;
    if(dot(q, q) > 1e-4){ vec2 nn = normalize(q); float d = dot(.5*(mr + r), nn); if(d < ed){ ed = d; en = nn; } }
  }
  vec2 mid = id + mo; float h = hash(mid), px = 5./R.y;
  vec2 tilt = vec2(hash(mid + 3.), hash(mid + 7.)) - .5;
  vec2 q = rot(tilt.x*(.14 + uBeat*.2))*p*(1. + tilt.y*.22) + tilt*(.16 + uBass*.1);
  float bev = smoothstep(.07, 0., ed); vec2 sp = en*(.004 + bev*.022*(1. + uHigh));
  vec3 m = vec3(mediaP(q + sp).r, mediaP(q).g, mediaP(q - sp).b);                         // color fringes only near the fractures
  vec3 A = rich(pal(uColorT + h*.35));
  float sheen = pow(max(0., .5 + .5*sin(dot(p, normalize(tilt + .01))*2.2 + T*.35 + h*20.)), 9.);      // each shard catches the light at its own angle
  vec3 c = m*(.62 + spec(h*.8)*.75 + tilt.x*.25) + mix(A, vec3(1.), .4)*sheen*(.1 + uHigh*.25);
  c = mix(c, c*A*1.7, uTint*.6);
  c += mix(A, vec3(1.), .6)*(smoothstep(.006 + px, .006, ed)*(.55 + uBeat*.7) + bev*max(dot(en, vec2(.5, .8)), 0.)*.28);
  return c*(1. - smoothstep(.03, .008, abs(ed - .022))*.35);
}
#endif

#if SCENE == 18
// digital rain: your footage in glowing pixels, with bright drops running down it
vec3 sRain(vec2 p){
  float n = 30.;
  vec2 g = p*n, id = floor(g), f = abs(fract(g) - .5);
  vec3 m = mediaP(p), k = mediaP((id + .5)/n);
  float l = max(k.r, max(k.g, k.b));
  float h = hash(vec2(id.x, 5.)), h2 = hash(vec2(id.x, 9.)), col = abs(id.x/n)/(R.x/R.y);
  float drop = 0., head = 0.;
  for(int i=0; i<2; i++){                                                  // two drops per column
    float d = fract((id.y/n)*(.3 + h*.12) + T*(.16 + h2*.2) + h*7. + float(i)*.47);
    drop = max(drop, pow(1. - d, 4.)); head = max(head, step(1. - .013, 1. - d));
  }
  drop *= .45 + spec(col*.8 + .03)*1.1;
  float cell = smoothstep(.5, .4, max(f.x, f.y));
  vec3 A = rich(pal(uColorT + h*.18 + id.y*.006));
  vec3 c = mix(rich(k), m, .4)*(.38 + smoothstep(.45, .9, l)*.5) ;
  c += (A*(.12 + l*1.1) + rich(k)*.5)*drop*cell*1.35;
  c += mix(A, vec3(1.), .65)*head*cell*(.35 + spec(col*.8 + .03));
  return c + A*.045*cell;
}
#endif

#if SCENE == 19
// anime cel shading: flat tone bands, ink outlines, screentone dots in the shadows
vec3 sCel(vec2 p){
  vec2 suv = p/vec2(R.x/R.y, 1.)*.5 + .5;
  vec3 m = mediaT(suv);
  float l = lum(m);
  float ls = pow(l, .8)*5., lq = (floor(ls) + smoothstep(.42, .58, fract(ls)))/5.;            // flat steps of light with clean edges
  vec3 cel = clamp(mix(m, rich(m), .45)/max(l, .05)*max(pow(lq, 1.15), .05), 0., 1.25);
  cel = mix(cel, cel*pal(lq*.5 + uColorT)*1.3, uTint);
  float e = .0022;
  float lx = lum(mediaT(suv + vec2(e, 0.))), ly = lum(mediaT(suv + vec2(0., e)));
  float ink = smoothstep(.05, .14, length(vec2(lx - l, ly - l))*4.);
  vec2 g = rot(.785)*p*95.;
  float tone = step(length(fract(g) - .5), .34*(1. - smoothstep(.12, .45, l)));
  cel *= 1. - tone*.28;
  cel = mix(cel, vec3(.015, .012, .04), ink*.94);
  return cel*(1. + uBeat*.12);
}
#endif
#if SCENE == 20
// speed: the edges streak toward you while the middle stays sharp, with needles of light on the bass
vec3 sSpeed(vec2 p){
  float r = length(p), a = atan(p.y, p.x), edge = smoothstep(.45, 1.7, r);
  p /= 1. + uSub*.1 + uBeat*.03;
  vec3 m = vec3(0.); float ws = 0.;
  for(int i=0; i<7; i++){ float k = float(i)/6.; float w = 1. - k*.6; m += mediaP(p*(1. - k*edge*(.12 + uBass*.16)))*w; ws += w; }
  vec3 c = m/ws*(1. - edge*.3);
  float st = floor(T*7.);
  for(int L=0; L<2; L++){
    float n = 90. + float(L)*70., k = a/TAU*n, h = hash(vec2(floor(k), st + float(L)*31.));
    float in_ = .62 + h*.9 - uBass*.18;                                                   // where the needle's tip sits
    float t = clamp((r - in_)/1.1, 0., 1.);
    float w = abs(fract(k) - .5);
    float ln = smoothstep(.34*t + .02, .0, w)*t*step(.8 - uBeat*.1, hash(vec2(floor(k)*1.7, st + 3.)));
    c += mix(rich(pal(uColorT + h*.4)), vec3(1.), .45)*ln*(.35 + uBass*.8);
  }
  return c;
}
#endif
#if SCENE == 21
// cherry blossom: petals tumbling at different depths, the near ones out of focus
vec3 sSakura(vec2 p){
  vec3 m = mediaP(p);
  vec3 c = mix(m, m*mix(vec3(1.), rich(pal(uColorT)), .35), .5)*.88 + vec3(1., .62, .74)*.035*smoothstep(-1., 1., p.y + p.x*.3);
  for(int L=0; L<4; L++){
    float fl = float(L), sc = 5.2 - fl*1.15, blur = fl < 2.5 ? .012 + .01*fl : .13;
    vec2 q = p*sc + vec2(T*(.3 + fl*.1) + sin(T*.45 + p.y*1.7 + fl*2.)*.45, T*(.6 + fl*.17) + fl*5.);
    vec2 id = floor(q), f = fract(q) - .5;
    float h = hash(id + fl*7.), h2 = hash(id + 13.);
    if(h > (fl > 2.5 ? .16 : .22)) continue;
    vec2 d = rot(T*(.5 + h2)*(h2 > .5 ? 1. : -1.) + h*40.)*(f - (vec2(h2, hash(id + 5.)) - .5)*.4);
    float turn = cos(T*(.9 + h2*1.3) + h2*30.);                                         // tumbling: seen flat, then edge-on
    d.x /= max(abs(turn), .22);
    d *= .82;
    float len = clamp(d.y/.17 + .5, 0., 1.), wid = .088*sin(pow(len, .72)*PI) + .001;    // round at one end, pointed at the other
    float notch = smoothstep(.0, .05, length(d - vec2(0., .098)) - .018);
    float pet = smoothstep(blur, -blur, abs(d.x) - wid)*smoothstep(.1 + blur, .1, abs(d.y))*mix(notch, 1., step(2.5, fl));
    vec3 pc = mix(vec3(2.1, 1.25, 1.56), vec3(2.2, 1.9, 2.05), len)*(.66 + .5*abs(turn))*(1. + uBeat*.1);
    c = mix(c, pc, pet*(fl > 2.5 ? .4 : .92 - (2. - min(fl, 2.))*.14));
  }
  return c;
}
#endif
#if SCENE == 22
// lens glints: thin stars that catch the light on the highs, over a drift of fine glitter
vec3 sSparkle(vec2 p){
  vec3 m = mediaP(p), c = m*.86;
  float ar = R.x/R.y, px = 2./R.y;
  for(int L=0; L<2; L++){                                                                // glitter
    float s = 26. + float(L)*17.; vec2 q = p*s + vec2(T*.25, T*(.5 + float(L)*.3)), id = floor(q);
    float h = hash(id + float(L)*9.), tw = pow(.5 + .5*sin(T*(2. + h*5.) + h*40.), 14.);
    c += mix(pal(uColorT + h*.4), vec3(1.), .5)*step(h, .12)*smoothstep(.16, .02, length(fract(q) - .5 - (vec2(hash(id + 2.), hash(id + 4.)) - .5)*.6))*tw*(.5 + uHigh*2.);
  }
  for(int i=0; i<9; i++){
    float fi = float(i), ph = hash(vec2(fi, 1.)), cyc = floor(T*.4 + ph), life = fract(T*.4 + ph);
    vec2 d = p - (vec2(hash(vec2(fi, cyc)), hash(vec2(cyc, fi + 3.)))*2. - 1.)*vec2(ar*.92, .92);
    float on = pow(sin(life*PI), 2.)*(.35 + uHigh*1.1 + uBeat*.4), sz = .16 + .2*hash(vec2(fi, 8. + cyc));
    float r = length(d);
    float ray = px*.9/(abs(d.y) + px*.9)*exp(-abs(d.x)/sz*3.4) + px*.7/(abs(d.x) + px*.7)*exp(-abs(d.y)/sz*5.);
    vec3 A = rich(pal(uColorT + ph*.4));
    c += (mix(A, vec3(1.), .55)*ray + vec3(1.)*exp(-r*r*2600.) + A*exp(-r*13.)*.22)*on;
  }
  return c;
}
#endif
#if SCENE == 23
// manga panels: rotates between three layouts, each panel framing your media differently
vec3 panelView(int i, vec2 p){
  if(i == 0) return mediaP(p*.7 + vec2(.1, 0.));                                  // wide shot
  if(i == 1){ float l = lum(mediaP(p*1.6 - vec2(.3, .4))); return vec3(smoothstep(.02, .6, l))*vec3(1.75, 1.78, 1.85); }   // black & white close-up
  if(i == 2){ vec3 c = mediaP(rot(.1)*p*1.2 + vec2(-.2, .3)); float l = smoothstep(.0, .8, lum(c)); return mix(c, mix(deep(uColorT + .4, .08), rich(pal(uColorT)), l) + vec3(1.)*l*l*l*.5, .7); }   // two-tone
  vec3 c = mediaP(p*1.1 + vec2(.25, -.15));                                        // screentone print
  float pr = 62./R.y*2., d = .56*sqrt(1. - smoothstep(.0, .75, lum(c)));
  return mix(vec3(1.55, 1.58, 1.65), vec3(.035, .03, .06), smoothstep(d + pr, d - pr, length(fract(rot(.785)*p*62.) - .5)));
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
  float bw = .015 + uBeat*.005;
  float gutter = smoothstep(bw, bw - .004, gut);
  float ink = smoothstep(bw + .012, bw + .006, gut) - gutter;
  c = mix(c, vec3(2.3), gutter);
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
// a festival LED wall: bright pixels, panel seams, and the spectrum running through it
vec3 sLED(vec2 p){
  float n = 27.;
  vec2 g = p*n, id = floor(g), f = fract(g) - .5;
  vec3 m = mediaP((id + .5)/n);
  float ar = R.x/R.y, r = length(f), mx = max(m.r, max(m.g, m.b));
  float x = (id.x + .5)/n/ar, eq = spec(abs(x)*.75 + .02);
  float y = (id.y + .5)/n*.5 + .5;
  vec3 A = rich(pal(uColorT + abs(x)*.4 + y*.2));
  float lit = smoothstep(.0, .04, eq*.85 - y);                               // spectrum columns rise behind the picture
  float sw = pow(.5 + .5*sin(id.x*.16 + id.y*.1 - T*2.6), 10.);              // a wave of light crossing the wall
  vec3 c = rich(m)*(.55 + 1.05*smoothstep(.05, .8, mx));
  c += A*(.07 + lit*(.75 - mx*.5) + sw*(.22 + uBeat*.4));
  vec2 pn = abs(fract(p*1.5 + .25) - .5);
  float seam = smoothstep(.5, .485, max(pn.x, pn.y));
  c = c*(smoothstep(.47, .33, r)*1.3 + smoothstep(.8, 0., r)*.28)*mix(.45, 1., seam);
  return c;
}
#endif
#if SCENE == 26
// prism: tall slabs of glass turn slowly in front of the picture, bending it and splitting its light at the edges
vec3 sPrism(vec2 p){
  vec2 u = rot(.32 + sin(T*.07)*.12)*p;
  float x = u.x*1.15 + T*.05, i = floor(x), f = fract(x) - .5, h = hash(vec2(i, 4.));
  float bend = (f*.13 + (h - .5)*.07)*(1. + uSub*.35), lens = f*f*f*f*f*4.;
  vec2 dir = rot(-.32)*vec2(1., 0.);
  vec3 c = vec3(0.), ws = vec3(0.);
  for(int k=0; k<8; k++){                                                                // eight wavelengths, each bent a little more
    float t = float(k)/7.;
    vec3 w = max(vec3(1. - abs(t - .1)*2.6, 1. - abs(t - .48)*2.8, 1. - abs(t - .88)*2.6), 0.);
    c += mediaP(p*.92 + dir*(bend + (lens + f*.012)*(1. + uBass*.9)*(t - .5)*1.6))*w; ws += w;
  }
  c /= ws;
  float e = .5 - abs(f), px = 2.3/R.y;
  vec3 A = rich(pal(uColorT + h*.4));
  c = c*(.8 + .32*smoothstep(-.5, .5, f)) + A*exp(-e*20.)*(.12 + uMid*.35);
  c += mix(A, vec3(1.), .6)*smoothstep(px*1.6, 0., e)*(.55 + uBeat*.35);
  c += vec3(1.)*exp(-pow((f - .18 + sin(u.y*.7 + T*.2)*.05)*17., 2.))*.07;               // a long soft reflection down each slab
  return c;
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
    c += (mix(col, vec3(1.), core*.5)*core*1.8 + col*halo*.5)*dash*fade*(.55 + spec(fi*.15)*1.4);
  }
  return c + deep(uColorT + .4, .035);
}
#endif
#if SCENE == 28
// bokeh: city lights far out of focus, in three depths
vec3 sBokeh(vec2 p){
  float ar = R.x/R.y, px = 2./R.y;
  vec3 c = mix(deep(uColorT + .45, .1), deep(uColorT + .1, .04), smoothstep(-1., 1., p.y));
  for(int i=0; i<28; i++){
    float fi = float(i), z = floor(fi/10.), h1 = hash(vec2(fi, 7.)), h2 = hash(vec2(fi, 13.)), h3 = hash(vec2(fi, 3.));
    vec2 pos = vec2(fract(h1 + T*(.004 + z*.005)*(h3 > .5 ? 1. : -1.))*2.3 - 1.15, h2*2.1 - 1.05)*vec2(ar, 1.) + .03*vec2(sin(T*.4 + fi), cos(T*.33 + fi*1.7));
    float rad = (.05 + min(z, 2.)*.085)*(.7 + h3*.6), s = spec(h3*.6 + .02);
    vec2 d = p - pos; float a = atan(d.y, d.x), r = length(d);
    r *= 1. + .018*cos(a*7. + fi);                                                        // the faint shape of the lens blades
    float soft = px*2. + rad*.07, disk = smoothstep(rad + soft, rad - soft, r);
    float body = disk*(.42 + .3*smoothstep(rad*.2, rad, r)) + smoothstep(soft*1.8, 0., abs(r - rad + soft))*.34;
    vec3 A = mix(rich(pal(uColorT + h1*.5)), vec3(1.), step(.8, h2)*.25);
    c += (A*body + vec3(1.)*body*body*.16)*(.95 + s*1.4 + uBeat*.08)*(1.1 - min(z, 2.)*.24);
  }
  return c;
}
#endif
#if SCENE == 29
// light ring: three machined rings of LED segments chasing around your media
vec3 sRing(vec2 p){
  float r = length(p), a = atan(p.x, p.y), px = 2./R.y;
  float R0 = .66 + uSub*.03;
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .4));
  vec3 c = mediaP(rot(-uRot)*p*1.12)*smoothstep(R0, R0 - px*2., r);
  float out_ = step(R0, r);
  c += out_*(deep(uColorT + .4, .05) + A*exp(-(r - R0)*2.6)*(.05 + uBass*.3));
  for(int k=0; k<3; k++){
    float fk = float(k), n = 48. + fk*24., rr = R0 + .075 + fk*.125, th = .022 + fk*.004;
    float u = (a/TAU + .5)*n, id = floor(u), f = abs(fract(u) - .5);
    float dir = mod(fk, 2.)*2. - 1., ph = fract(id/n*3.*dir + T*(.16 + fk*.05));            // three comets run around each ring
    float lit = .1 + pow(ph, 5.)*1.5 + smoothstep(.02, .9, spec(abs(id/n - .5)*1.5 + .01))*1.1;
    float seg = smoothstep(px, -px, abs(r - rr) - th)*smoothstep(.43, .43 - px*n/TAU/rr, f);
    vec3 col = mix(A, B, fk*.5);
    c += mix(col, vec3(1.), clamp(lit - .8, 0., 1.)*.6)*seg*lit*1.25 + col*exp(-abs(r - rr)*26.)*lit*.14*out_;
  }
  return c + mix(A, vec3(1.), .55)*smoothstep(px*3., px, abs(r - R0))*(.8 + uBeat*.35);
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
  vec2 q = rot(sin(T*.21)*.16)*p*(1. + (1.1 + uSub*.3)*r*r)*.55;
  float ca = .004 + .045*r*r*r + uBeat*.006;
  vec3 c = vec3(mediaP(q*(1. + ca)).r, mediaP(q).g, mediaP(q*(1. - ca)).b);
  float rings = sin(r*26. - T*3.)*.5 + .5;
  c += pal(r*.4 + uColorT)*smoothstep(.96, 1., rings)*.14*smoothstep(.45, 1., r);
  c *= mix(.12, 1., smoothstep(1.02, .86, r));
  return c + pal(uColorT + .5)*.02/(abs(r - .97) + .02)*.2;
}
#endif
#if SCENE == 32
// stained glass: bevelled panes in one family of colors, lit from behind by your picture
vec3 sStained(vec2 p){
  vec2 g = p*3.6, id = floor(g), f = fract(g);
  vec2 mo = vec2(0.), mr = vec2(0.); float md = 8.;
  for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec2 o = vec2(x, y), r = o + .5 + .36*sin(T*.12 + TAU*vec2(hash(id + o), hash(id + o + 19.))) - f;
    float d = dot(r, r); if(d < md){ md = d; mr = r; mo = o; }
  }
  float ed = 8.; vec2 en = vec2(0.);
  for(int y=-2; y<=2; y++) for(int x=-2; x<=2; x++){                                    // exact distance to the nearest pane border
    vec2 o = mo + vec2(x, y), r = o + .5 + .36*sin(T*.12 + TAU*vec2(hash(id + o), hash(id + o + 19.))) - f, q = r - mr;
    if(dot(q, q) > 1e-4){ vec2 nn = normalize(q); float d = dot(.5*(mr + r), nn); if(d < ed){ ed = d; en = nn; } }
  }
  float hh = hash(id + mo), px = 7.2/R.y;
  float bev = smoothstep(.11, .02, ed), li = dot(en, normalize(vec2(.5, .8)));
  vec3 m = mediaP(p + mr*.03 + en*bev*.035);
  float l = smoothstep(.0, .8, lum(m)*.6 + max(m.r, max(m.g, m.b))*.4);
  vec3 A = rich(pal(uColorT + hh*.6));
  vec3 c = mix(rich(m), A*(.1 + l*1.5), .6)*(.75 + spec(hh*.8 + .02)*1.1);
  c += A*.09 + mix(A, vec3(1.), .5)*bev*max(li, 0.)*(.18 + l*.5) - c*bev*max(-li, 0.)*.45;
  c = noBrown(c, 1.);
  float lead = smoothstep(.016 + px, .016, ed);
  return mix(c, vec3(.012, .012, .03), lead) + mix(A, vec3(1.), .4)*smoothstep(px, 0., abs(ed - .02))*(.1 + uBeat*.2);
}
#endif
#if SCENE == 33
// a hall of screens: you on both walls, neon frames chasing toward the light
vec3 sCorridor(vec2 p){
  float ar = R.x/R.y;
  vec2 a = abs(p);
  float ax = a.x/ar*1.2;
  float d = max(ax, a.y), wall = step(a.y, ax);
  float z = .42/max(d, .02) + T*.3, k = floor(z), fz = fract(z);
  float across = wall > .5 ? p.y/max(ax, 1e-3) : p.x*1.2/ar/max(a.y, 1e-3);          // -1..1 over the wall, floor or ceiling
  vec3 A = rich(pal(k*.13 + uColorT)), B = rich(pal(uColorT + .45));
  vec2 st = wall > .5 ? vec2(p.x > 0. ? 1. - fz : fz, .5 + across*.5) : vec2(.5 + across*.5, fz);
  vec3 tex = mediaT(st);
  float lvl = spec(fract(k*.17)*.7 + .03);
  vec2 e = vec2(.5 - abs(fz - .5), (1. - abs(across))*.5);
  float in_ = smoothstep(.05, .07, e.x)*smoothstep(.05, .07, e.y);
  float fog = smoothstep(.05, .42, d);
  vec3 c = wall > .5 ? mix(tex, rich(tex), .5)*(.75 + lvl*.6) : noBrown((rich(tex)*.24 + A*.13)*(1. + lvl), 1.);
  c = mix(A*.1, c, in_);
  float fr = exp(-min(e.x, e.y)*(wall > .5 ? 34. : 60.));                             // neon tubes along every frame
  c += mix(A, vec3(1.), smoothstep(.75, 1., fr)*.6)*fr*(.55 + lvl*1.1 + uBeat*.3);
  c += B*exp(-abs(ax - a.y)*26.)*.4;                                                  // the four edges of the hall
  c *= fog;
  return c + mix(B, vec3(1.), .35)*exp(-d*9.)*(.7 + uBass*.6) + B*exp(-d*3.)*.16;
}
#endif
#if SCENE == 34
// hyperspace: long colored star streaks over a clean two-color nebula
vec3 sStars(vec2 p){
  float r = length(p) + 1e-3, a = atan(p.y, p.x), px = 2./R.y;
  float n1 = fbm(p*1.1 + T*.02), n2 = fbm(p*1.8 - T*.025 + n1*1.8);
  vec3 A = rich(pal(uColorT + n1*.25)), B = rich(pal(uColorT + .42 + n2*.2));
  vec3 c = A*smoothstep(.42, .82, n2)*(.3 + uMid*.35) + B*smoothstep(.5, .8, n1 + (n2 - .5)*.5)*(.26 + uBass*.25);
  c = noBrown(c*c*1.6 + c*.35, 1.);                                                   // deep, colorful darks
  c += mix(A, B, .5)*exp(-r*2.6)*(.22 + uBass*.4) + vec3(1.)*exp(-r*11.)*.4;
  vec2 g = p*24., gi = floor(g); float gh = hash(gi);
  c += mix(vec3(1.), B, .4)*step(.93, gh)*smoothstep(.13, .02, length(fract(g) - .5 - (vec2(hash(gi + 3.), hash(gi + 7.)) - .5)*.6))*(.35 + .5*sin(T*1.7 + gh*90.)*sin(T + gh*50.));
  for(int L=0; L<4; L++){
    float fl = float(L), n = 44. + fl*26.;
    float slot = a/TAU*n + fl*.37, id = mod(floor(slot), n), h = hash(vec2(id, fl + 2.)), h2 = hash(vec2(id, fl + 31.));
    float life = fract(T*(.05 + .07*h2) + h*9.);
    float pos = .06 + life*life*2.6, len = .02 + life*(.28 + uLevel*.5);
    float off = abs(fract(slot) - .3 - h2*.4)/n*TAU*r, w = max(.0022 + life*.0075, px*.8);
    float st = smoothstep(w, w*.2, off)*smoothstep(pos - len, pos, r)*smoothstep(pos + w*2., pos, r);
    c += mix(vec3(1.), rich(pal(h*.6 + uColorT)), .25 + .6*smoothstep(pos, pos - len, r))*st*smoothstep(0., .12, life)*(.9 + spec(h*.7)*.8);
  }
  return c;
}
#endif

#if SCENE == 35
// aurora curtains over a still lake
vec3 sAurora(vec2 p){
  float hz = -.42, wet = step(p.y, hz), dz = max(hz - p.y, 0.);
  vec2 v = p;
  if(wet > .5) v = vec2(p.x + (noise(vec2(p.x*3., dz*46./(dz + .12) + T*.5)) - .5)*.16*smoothstep(0., .3, dz), hz + dz*1.35);
  vec2 sg = floor(v*vec2(70.)); float sh = hash(sg);
  vec2 sf = fract(v*70.) - .5;
  vec3 c = vec3(.85, .92, 1.)*step(.988, sh)*smoothstep(.32, .05, length(sf))*(.4 + .5*sin(T*1.5 + sh*900.))*smoothstep(-.4, .7, v.y)*(1. - wet*.7);
  c += deep(uColorT + .4, .06)*smoothstep(1.2, -.4, v.y);
  for(int i=0; i<4; i++){
    float fi = float(i), x = v.x*(.75 + fi*.12) + fi*1.9;
    float h = -.56 + fi*.17 + .36*(fbm(vec2(x*.8 - T*.04*(1. + fi*.3), fi*3.7)) - .1) + .05*sin(x*2.3 + T*.25)*(1. + uBass*.8);
    float d = v.y - h, up = max(d, 0.);
    float rays = .35 + .5*noise(vec2(x*16., T*.3 + fi*5.)) + .3*noise(vec2(x*47., T*.5 + fi*9.));
    float curtain = smoothstep(-.03, .012, d)*(exp(-up*(3.4 - fi*.4)) + exp(-up*20.)*.9);           // bright hem, long veil
    c += mix(rich(pal(uColorT + fi*.09)), rich(pal(uColorT + .4)), smoothstep(.0, .75, up))*curtain*rays*(.4 + spec(.04 + fi*.14)*1.1);
  }
  float hill = hz + .015 + .17*fbm(vec2(p.x*1.5 + 7., 1.))*smoothstep(-.3, 1.6, abs(p.x));
  c = mix(c, deep(uColorT + .4, .018), smoothstep(.004, -.004, v.y - hill)*(1. - wet*.15));
  if(wet > .5) c = c*mix(.8, .45, smoothstep(0., .6, dz)) + rich(pal(uColorT))*.05*exp(-dz*7.);
  return c + rich(pal(uColorT))*exp(-abs(p.y - hz)*90.)*.16;
}
#endif
#if SCENE == 36
// retro sun going down behind dark ridges, over a grid of light
vec3 sSynth(vec2 p){
  float hz = -.16, px = 2./R.y, up = clamp((p.y - hz)/1.15, 0., 1.);
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .4));
  vec3 sky = mix(A*.34, deep(uColorT + .45, .05), pow(up, .42)) + mix(A, B, .5)*exp(-up*9.)*.35;
  vec2 st = floor(p*R.y/5.); float sh = hash(st);
  sky += vec3(1.)*step(.9975, sh)*(.35 + .45*sin(T*2. + sh*900.))*smoothstep(.2, .7, up);
  vec2 sp = p - vec2(0., .23); float sr = .47 + uSub*.025, sd = length(sp), v = sp.y/sr;
  float cut = clamp(.32 - v*.62, 0., .62), sl = abs(fract(sp.y*10. - T*.12) - .5)*2.;
  float slat = v > .42 ? 1. : smoothstep(cut - .06, cut + .06, sl);
  vec3 sun = mix(mix(B, A, .25), mix(A, vec3(1.), .45), smoothstep(-1., 1., v));
  vec3 c = sky + mix(B, A, .5)*exp(-max(sd - sr, 0.)*4.2)*(.2 + uBass*.3)*step(hz, p.y);
  c = mix(c, sun*(1.15 + uBass*.35), smoothstep(px*1.5, -px*1.5, sd - sr)*slat);
  for(int k=0; k<2; k++){                                                                // two ridges, the far one lost in haze
    float fk = float(k), h = hz + .015 + (.27 - fk*.12)*fbm(vec2(p.x*(1.3 + fk*1.1) + 3. + fk*9., 2.))*smoothstep(.0, 1.1, abs(p.x) + fk*.25);
    vec3 hc = mix(A*.16, deep(uColorT + .45, .025), .4 + fk*.6);
    c = mix(c, hc + A*exp(-max(h - p.y, 0.)*(34. + fk*30.))*(.16 + fk*.14), smoothstep(px, -px, p.y - h)*step(hz, p.y));
  }
  float dz = max(hz - p.y, .002);
  vec2 g = vec2(p.x/dz*.34, .34/dz + T*.62), gw = fwidth(g);
  if(p.y < hz){
    vec2 gl = .5 - abs(fract(g) - .5);
    vec2 lw = clamp(gw*1.2, .012, .5);
    float ln = max((1. - smoothstep(lw.x*.4, lw.x, gl.x)), (1. - smoothstep(lw.y*.4, lw.y, gl.y)))*smoothstep(0., .22, dz)
             + (exp(-gl.x*9.) + exp(-gl.y*9.))*.09*smoothstep(0., .4, dz);
    c = deep(uColorT + .45, .035) + sun*exp(-abs(p.x)*2.6)*exp(-dz*2.4)*.3*(.6 + .4*sin(dz*140. - T*3.));   // the sun's reflection
    c += mix(A, vec3(1.), .18)*ln*(.75 + spec(clamp(abs(g.x)*.06, 0., 1.))*1.3 + uBeat*.25) + mix(A, vec3(1.), .4)*exp(-dz*48.)*.65;
  }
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
  vec3 col = pal(f*.9 + length(r)*.45 + uColorT);
  vec2 gr = vec2(dFdx(f), dFdy(f))*R.y*.1; gr /= 1. + length(gr)*.4;                                              // the ink has thickness: light rakes across its folds
  vec3 n = normalize(vec3(-gr, 1.));
  float li = max(dot(n, normalize(vec3(-.5, .65, .55))), 0.), sp = pow(max(dot(n, normalize(vec3(-.3, .5, .9))), 0.), 26.);
  float ink = smoothstep(.30, .74, f), veil = smoothstep(.2, .5, f)*.12;
  vec3 c = rich(col)*(ink*(.1 + li*li*1.75)*(.95 + spec(.15)*.8) + veil*1.6) + deep(uColorT + .45, .06);
  return c + mix(col, vec3(1.), .55)*sp*ink*(.3 + uHigh*.8) + rich(pal(uColorT + .4))*exp(-abs(f - .42)*30.)*(.1 + uMid*.35);
}
#endif
#if SCENE == 38
// hex glass: a wall of bevelled tiles over your picture, thin edges lighting up with the music
vec4 hexCell(vec2 p){
  vec2 sz = vec2(1., 1.7320508), h = sz*.5;
  vec2 a = mod(p, sz) - h, b = mod(p - h, sz) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return vec4(g, p - g);
}
vec3 sHoney(vec2 p){
  float sc = 3.1, px = sc*2./R.y;
  vec2 off = vec2(T*.03, T*.05);
  vec4 hc = hexCell(p*sc + off);
  vec2 g = hc.xy, id = hc.zw, cp = (id - off)/sc, ag = abs(g);
  float s1 = dot(ag, vec2(.5, .8660254)), hd = max(s1, ag.x);
  vec2 en = (s1 > ag.x ? vec2(.5, .8660254) : vec2(1., 0.))*sign(g);
  float hh = hash(floor(id*2.01 + .25)), f = clamp(length(cp)/1.8, 0., 1.), lvl = spec(f*.8 + .02);
  float a = step(.8, fract(hh*7.3 + uStep*.31)), b = step(.8, fract(hh*7.3 + (uStep - 1.)*.31));
  float on = mix(a, b, exp(-uStepT*4.));                                                 // a few cells switch on, others take over with the music
  vec3 A = rich(pal(uColorT + hh*.35)), N = mix(A, vec3(1.), .45);
  float size = .468, bev = smoothstep(size - .09, size - .015, hd), li = dot(en, normalize(vec2(-.45, .85)));
  vec3 m = mediaP(cp + g/sc*(1. - .22*lvl) - en*bev*.035);                               // the bevel bends the picture
  float l = lum(m);
  vec3 c = m*(.62 + lvl*.6)*(1. - on*.45) + A*(.12 + l*.9)*on*.85;
  c += N*bev*max(li, 0.)*(.12 + lvl*.4) - c*bev*max(-li, 0.)*.5 + vec3(1.)*smoothstep(.02, .0, abs(dot(g, vec2(.83, .55)) - .1))*.0;
  c += A*smoothstep(.12, size, hd)*(lvl*.3 + on*.25);
  c *= smoothstep(size + px, size - px, hd);
  return c + N*smoothstep(px*1.6, 0., abs(hd - size))*(.16 + lvl*.9 + on*.75) + A*exp(-abs(hd - size)*34.)*(.05 + lvl*.3 + on*.3);
}
#endif
#if SCENE == 39
// what the metal reflects: a dark studio with long softboxes and a colored light low on one side
vec3 studio(vec3 r){
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .4));
  float y = r.y + r.x*.12;
  vec3 e = mix(deep(uColorT + .45, .04), A*.55, smoothstep(-.1, .5, y)*smoothstep(1.05, .45, y));
  float box = smoothstep(.07, .02, abs(y - .33) - .05) + smoothstep(.05, .015, abs(y - .62) - .025)*.8;
  e += mix(A, vec3(1.), .72)*box*smoothstep(1.05, .5, abs(r.x + .1))*(1. + uHigh*1.1);
  e += B*smoothstep(-.02, -.9, y)*(.5 + uBass*.8) + A*exp(-abs(y + .06)*16.)*.4;
  return e + mix(B, vec3(1.), .35)*smoothstep(.09, .02, abs(r.x - .72) - .05)*smoothstep(-.6, .1, y)*.7;
}
// liquid chrome: drops of metal that merge, stretch and swell with the bass
vec3 sLava(vec2 p){
  float ar = R.x/R.y, f = 0.; vec2 g = vec2(0.);
  for(int i=0; i<9; i++){
    float fi = float(i), a = fi*2.39996 + T*.09*(mod(fi, 2.)*2. - 1.), k = sqrt((fi + .4)/9.);
    vec2 c0 = vec2(cos(a)*ar*.86, sin(a)*.8)*k + .13*vec2(sin(T*.31 + fi*2.7), cos(T*.27 + fi*1.9));
    float r = .19 + .11*hash(vec2(fi, 2.)) + spec(fi*.1 + .02)*.08;
    vec2 d = p - c0; float q = dot(d, d) + .008, v = r*r/q;
    v = v*v*.6 + v*.4;                                                                     // short reach: drops stay drops until they touch
    f += v; g += -2.*d/q*v*1.5;
  }
  float px = 2./R.y, k = f - 1., gl = length(g);
  float cov = smoothstep(-px, px, k/max(gl, .5));
  float h = sqrt(clamp(1. - 1./max(f, 1.), 0., 1.));                                       // steep at the rim, flat on top
  vec2 rp = .05*vec2(sin(p.y*6. + T*.6 + p.x*2.), cos(p.x*5.3 - T*.5))*(.4 + uLowMid*1.6);
  vec3 n = normalize(vec3(-g/(gl + 4.5)*1.3*sqrt(max(1. - h*h, 0.)) + rp, h + .08));
  vec3 c = studio(reflect(normalize(vec3(p*.5, -1.)), n));
  c = c*(.55 + .45*n.z) + rich(pal(uColorT + .4))*pow(1. - n.z, 3.)*.5;
  vec3 bg = deep(uColorT + .45, .075)*(1.35 - length(p)*.5) + rich(pal(uColorT))*exp(-pow((p.y + .95)*1.7, 2.))*(.09 + uBass*.16);
  bg *= 1. - .55*smoothstep(-.7, 0., k);                                                 // the dark it stands in
  return mix(bg, c, cov);
}
#endif
#if SCENE == 40
// neon mountains: rows of ridges drawn by the spectrum, marching from the horizon to your feet
vec3 sRidges(vec2 p){
  float ar = R.x/R.y, px = 2./R.y;
  vec3 hzc = rich(pal(uColorT + .1));
  vec3 c = mix(deep(uColorT + .55, .3), deep(uColorT + .3, .1), smoothstep(.2, 1.1, p.y));
  c += hzc*exp(-abs(p.y - .42)*3.6)*(.38 + uBass*.4);
  float sd = length((p - vec2(0., .5))*vec2(1., 1.));
  c += mix(hzc, vec3(1.), .4)*(smoothstep(.27, .262, sd)*.7 + .03/(abs(sd - .265) + .05)*.35);      // a moon behind them
  for(int i=0; i<15; i++){
    float fi = float(i), k = fi/14.;
    float y0 = mix(.4, -1.12, pow(k, 1.2)), sc = mix(2.6, .95, k);
    float x = p.x*sc + (hash(vec2(fi, 1.)) - .5)*3.;
    float mid = exp(-pow(p.x/ar*1.5, 2.)*1.6);                                          // the peaks gather in the middle
    float n = noise(vec2(x*2.6, T*.22 + fi*.7))*.65 + noise(vec2(x*7., T*.35 + fi*1.9))*.35;
    float lv = spec(abs(p.x)/ar*.55 + .02 + .012*fi);
    float h = y0 + n*n*(.12 + mid*.34 + lv*(.26 + mid*.42))*mix(.62, 1., k);
    float d = p.y - h;
    vec3 A = rich(pal(uColorT + k*.55));
    vec3 body = deep(uColorT + k*.55, .2)*(.35 + 1.5*exp(d*5.)) + A*exp(d*16.)*.3*(.6 + lv);        // lit from the crest down
    float w = max(mix(.004, .009, k), px*.7);
    c = mix(c, body, smoothstep(px*.6, -px*.6, d));
    c += mix(A, vec3(1.), .35)*(smoothstep(w, w*.25, abs(d))*(.7 + lv*.7) + exp(-abs(d)*46.)*.2);
  }
  return c;
}
#endif

#if SCENE == 41
// the album cover as a sleeve, with a spinning record sliding out of it
vec3 sVinyl(vec2 p){
  float ar = R.x/R.y;
  float h = .66;
  vec2 c1 = vec2(-min(.66, ar*.37), 0.);
  // the room: the cover's colors as soft light, and sound rings leaving the record
  vec2 bq = vec2(.5) + p*.1 + vec2(sin(T*.07), cos(T*.05))*.05;
  vec3 c = rich(coverTex(bq) + coverTex(bq + vec2(.09, .04)) + coverTex(bq - vec2(.06, .08)))*.1;
  vec2 rc = p - c1 - vec2(h*1.05, 0.); float rl = length(rc), ra = atan(rc.x, rc.y)/TAU + .5;
  vec3 A = rich(pal(uColorT + ra*.6)), B = rich(pal(uColorT + .5));
  c += mix(deep(uColorT + .5, .3), deep(uColorT + .1, .42), smoothstep(-1.4, 1.4, p.x + p.y*.5)) + A*exp(-max(rl - h*.96, 0.)*3.2)*(.22 + uBass*.4);
  c += B*smoothstep(.05, 0., abs(rl - h - .1 - fract(T*.11)*1.6))*(1. - fract(T*.11))*.25 + B*smoothstep(.05, 0., abs(rl - h - .1 - fract(T*.11 + .5)*1.6))*(1. - fract(T*.11 + .5))*.25;
  float seg = floor(ra*96.), sv = spec(abs(seg/96. - .5)*1.5 + .02);
  c += A*step(.3, fract(ra*96.))*step(h*1.02, rl)*step(rl, h*1.02 + .02 + sv*.34)*(.6 + sv*.7);      // spectrum bars around the record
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
    vec3 vin = deep(uColorT + .5, .1) + vec3(.02) + vec3(.06)*groove;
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
  c = rich(c)*.42*(1. - .2*length(p));
  c += rich(pal(uColorT + .1))*exp(-length(p - vec2(-1.25 + sin(T*.17)*.3, .5))*1.5)*(.26 + uMid*.35) + rich(pal(uColorT + .5))*exp(-length(p - vec2(1.25 + cos(T*.13)*.3, .1))*1.5)*(.26 + uBass*.4);   // two soft lights
  float s = .62*(1. + uBeat*.025 + uSub*.03);
  vec2 cc = vec2(0., .1 + sin(T*.5)*.025);
  vec2 q = p - cc;
  float w = 1. + q.x*sin(T*.23)*.22 + q.y*sin(T*.31)*.16;
  vec2 uv = q/w/(2.*s) + .5;
  vec2 o = max(abs(uv - .5) - .5, 0.);
  float out_ = length(o);
  // glow and soft shadow around the cover
  c += pal(uColorT + uv.x*.3)*exp(-out_*7.)*(.3 + uBass*.45);
  if(out_ <= 0.){
    c = coverTex(uv);
    c += .14*exp(-pow((uv.x + uv.y) - fract(T*.12)*4. + 1., 2.)*60.);    // a light glint sweeping across
  } else if(uv.y < 0. && uv.y > -.4 && uv.x > 0. && uv.x < 1.){
    c += coverTex(vec2(uv.x, -uv.y))*.22*(1. + uv.y/.4);                  // reflection
  }
  // spectrum bars along the bottom
  float bx = (p.x/(R.x/R.y))*.5 + .5;
  float bi = floor(bx*56.);
  float bh = .03 + spec(abs(bi/56. - .5)*1.5 + .01)*.46;
  float bar = step(p.y, -1. + bh)*step(.18, fract(bx*56.));
  c = mix(c, rich(pal(abs(bi/56. - .5)*.9 + uColorT))*(.55 + .6*(p.y + 1.)/bh), bar*.88);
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
// ----- finding the dancer: the renderer keeps a picture of the world without you (rgb) and a rough mask of you (a) -----
uniform sampler2D uWho, uCalm, uMove, uSil;
uniform float uWhoOn;
vec2 whoUV(vec2 suv){
  float ar = R.x/R.y; vec2 m = suv - .5;                         // placed like sampleTex
  m.x *= ar; m = rot(uMRot)*m; m.x /= ar;
  m = m/(uMZoom*uKBz*(1. + uSub*uMBass*.18)) + uKBpan;
  int f = int(uFit + .5);
  if(f == 0 || f == 3){ if(ar > uAspA) m.y *= uAspA/ar; else m.x *= ar/uAspA; }
  else if(f == 1){ if(ar > uAspA) m.x *= ar/uAspA; else m.y *= uAspA/ar; }
  if(f == 3) m *= uTiles;
  vec2 uv = 1. - abs(mod(m + .5, 2.) - 1.);
  if(uFlipA > .5) uv.x = 1. - uv.x;
  return uv;
}
// 1 = the camera is moving or the whole world is flashing: the mask means nothing then. Eases in and out.
float busy(){ if(uWhoOn < .5) return 1.; float b = textureLod(uCalm, vec2(.5), 0.).r; return b*b*(3. - 2.*b); }
// the window around the middle of the frame that takes over then: below 0 = inside. It grows from nothing as busy() rises.
float window_(vec2 suv){ return length(vec2((suv.x - .5)*R.x/R.y, (suv.y - .42)*.62)) - .6*busy() + .06; }
// your silhouette, kept fresh every frame (SIL_FRAG): x = solid shape, y/z/w = the same shape blurred a little / more / a lot.
// The blurs are smooth hills around you: glows and contour lines are drawn straight from them.
vec4 sil(vec2 suv){ return textureLod(uSil, whoUV(suv), 0.)*(1. - busy())*uWhoOn; }
// 0..1: is this pixel you? now = the footage here
float you(vec2 suv, vec3 now){
  float win = 1. - smoothstep(-.12, 0., window_(suv));
  if(uWhoOn < .5) return win;
  vec2 u = whoUV(suv);
  vec3 d = abs(now - textureLod(uWho, u, 0.).rgb);
  vec4 sl = textureLod(uSil, u, 0.);
  float m = smoothstep(.07, .17, max(d.r, max(d.g, d.b)))*smoothstep(.1, .4, sl.y);       // fine detail from this very frame...
  m = max(m, max(smoothstep(.42, .62, sl.x), smoothstep(.55, .75, sl.y)));                // ...on top of the solid shape
  return max(m*(1. - smoothstep(.2, .8, textureLod(uCalm, vec2(.5), 0.).x)), win);
}
// only the pixels that are surely you: for effects that live right next to the body
float body(vec2 suv, vec3 now){ return uWhoOn < .5 ? 0. : you(suv, now)*(1. - textureLod(uCalm, vec2(.5), 0.).a); }
// the inside edge of you, for light wrapping around
float rim(vec2 suv, float me){ vec4 s = sil(suv); return me*(1. - smoothstep(.45, .85, s.y))*(1. - smoothstep(.4, .7, s.z))*smoothstep(.12, .5, s.x)*textureLod(uCalm, vec2(.5), 0.).g; }
#endif
#if SCENE == 43
// long exposure: every move leaves smooth trails of light behind you, cooling from white to color
vec3 sEcho(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), c = grade(now)*mix(.72, 1., uClear);
  // where you are right now differs from every earlier picture: the echoes stay behind you there
  vec3 s0 = past(0, suv);
  float here = min(moved(past(1, suv), s0), min(moved(past(2, suv), s0), moved(past(3, suv), s0)));
  float keep = 1. - max(here*.85, body(suv, now)*.95);
  vec3 L = vec3(0.);
  for(int i=0; i<3; i++){
    float fi = float(i);
    vec2 q = (suv - .5)*(1. - (fi + 1.)*(.004 + uBass*.012)) + .5;                      // older echoes sit slightly larger
    vec3 h = past(i + 1, q);
    float g = moved(h, past(0, q)), l = lum(h);
    vec3 A = rich(pal(uColorT + fi*.2));
    L += mix(A, vec3(1.), .35 - fi*.15)*g*(.1 + l*1.25)*(1. - fi*.24)*(.85 + uBeat*.35);
  }
  for(int i=0; i<3; i++){                                                                // and one soft glow that joins them up
    float a = float(i)*2.0944; vec2 q = suv + vec2(cos(a), sin(a)*R.x/R.y)*.02;
    L += rich(pal(uColorT + .3))*moved(past(1, q), past(0, q))*(.08 + uBass*.1);
  }
  L *= keep*(1.2 - uClear*.45);
  c = c*(1. - .35*min(lum(L)*1.5, 1.)) + L;
  return c*1.45;
}
#endif
#if SCENE == 44
// neon aura: one clean line of light around you with a soft glow behind, the world dimmed
vec3 sAura(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now);
  vec4 S = sil(suv); float near_ = S.z, wide = S.w;
  vec3 A = rich(pal(uColorT + suv.y*.3)), B = rich(pal(uColorT + .4 + suv.x*.15));
  vec3 bg = evening(m, mix(.34, .62, uClear)) + deep(uColorT + .4, .035);
  bg += mix(A, B, .5)*pow(wide, 1.3)*(.55 + uBass*.8) + A*near_*near_*(.6 + uBeat*.35);
  float w1 = fwidth(near_) + .004, ln = smoothstep(w1*2.6, w1*.6, abs(near_ - .17));                 // the line runs just outside the outfit
  bg += mix(A, vec3(1.), .55)*ln*(.75 + uBeat*.4);
  float w2 = fwidth(wide) + .002;                                                        // finer ones farther out, breathing with the bass
  bg += B*(smoothstep(w2*2., w2*.4, abs(wide - .17 + uBass*.05))*.5 + smoothstep(w2*2., w2*.4, abs(wide - .07 + uBass*.02))*.28);
  // little loose movement keeps its color: hair, props, friends
  bg += B*moved(past(1, suv), past(0, suv))*(.1 + lum(m)*.6);
  return mix(bg, m*1.04 + mix(A, vec3(1.), .3)*rim(suv, me)*(.5 + uBeat*.35), me)*1.45;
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
  float me = body(suv, mediaRaw(suv))*uClear;                              // the beams pass behind you and only warm your colors
  vec3 c = m*(mix(mix(.5, .95, uClear), 1.02, me) + li*mix(1.1, .3, me)) + li*haze*mix(.5 - uClear*.1, .06, me);
  float bi = floor(suv.x*64.);
  float bh = spec(abs(bi/64. - .5)*1.5 + .01)*.1;
  c += pal(bi/64.*.5 + uColorT)*step(suv.y, bh)*step(.2, fract(suv.x*64.))*.55;
  return c*1.4;
}
#endif
#if SCENE == 46
// dance crew: you in the middle, delayed copies on both sides, each panel printed in its own two tones
vec3 sCrew(vec2 p){
  vec2 suv = toSuv(p);
  float sl = (suv.y - .5)*.07, px = 1./R.x;
  float half_ = .185 + uBeat*.005;
  float x = suv.x - .5 - sl;
  float k = floor((x + half_)/(2.*half_));
  float lx = x - k*2.*half_, ak = abs(k);
  vec2 q = vec2(.5 + (mod(ak, 2.) > .5 ? -lx : lx) + sl, suv.y);
  vec3 c;
  if(ak < .5) c = grade(mediaRaw(q))*1.06;
  else {
    vec3 h = grade(ak < 1.5 ? past(1, q) : past(2, q));
    float l = smoothstep(.02, .8, lum(h)*.7 + max(h.r, max(h.g, h.b))*.3), t = uColorT + (ak - 1.)*.3 + (k > 0. ? .16 : 0.);
    vec3 duo = mix(deep(t + .4, .09), rich(pal(t)), smoothstep(.0, .62, l));
    duo = mix(duo, vec3(1.), smoothstep(.6, 1., l)*.75);
    c = noBrown(mix(h*.8, duo, .82 - uClear*.3), 1.)*(1. - ak*.1);
  }
  float edge = half_ - abs(lx);
  c *= smoothstep(0., .004, edge)*mix(1., smoothstep(-.01, .07, edge), .3);
  c += mix(rich(pal(uColorT)), vec3(1.), .5)*smoothstep(.0035 + px, .0035 - px, edge)*(.75 + uBeat*.35) + rich(pal(uColorT))*exp(-edge*60.)*(.12 + uBass*.2);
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

#if SCENE == 48
// a fan of thin laser beams from one point: mid = direction (0 = up), spread = half its opening angle
vec3 laserFan(vec2 p, vec2 src, float mid, float spread, float n, float hue){
  vec2 d = p - src; float r = length(d);
  float a = mod(atan(d.x, d.y) - mid + PI, TAU) - PI;
  float i = clamp(floor((a/spread*.5 + .5)*(n - 1.) + .5), 0., n - 1.);
  float da = a - (i/(n - 1.)*2. - 1.)*spread;
  if(cos(da) < 0.) return vec3(0.);
  float off = r*abs(sin(da)), px = 2./R.y;
  float on = .3 + .7*mix(step(.5, fract((i + uStep)*.5 + .1)), step(.5, fract((i + uStep - 1.)*.5 + .1)), exp(-uStepT*7.));   // every other beam, trading places on the beat
  vec3 col = rich(pal(hue + i*.035));
  float core = smoothstep(px*2.2 + .003, px*.4, off);
  return (mix(col, vec3(1.), .5)*core*1.25 + col*(exp(-off*30.)*.6 + exp(-off*7.)*.12))*on*smoothstep(0., .12, r)*exp(-r*.28);
}
// laser show: razor-thin beams fan out from the ceiling and from behind you, cutting through haze
vec3 sLaser(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv);
  float ar = R.x/R.y, me = you(suv, now);
  float open = .34 + .1*sin(T*.31) + uBass*.16;
  float sw = sin(T*.42)*.3;
  float hz = .5 + .75*noise(p*vec2(1.7, 2.6) + vec2(T*.22, -T*.08))*noise(p*5. - vec2(T*.12, T*.2)) + uLift*.15;   // drifting haze
  vec3 L = laserFan(p, vec2(-ar*.86, 1.06), 2.45 + sw, open, 6., uColorT)*(.55 + spec(.08)*.8);
  L += laserFan(p, vec2(ar*.86, 1.06), -2.45 + sw, open, 6., uColorT + .22)*(.55 + spec(.08)*.8);
  L += laserFan(p, vec2(0., -.36), sin(T*.27)*.2, 1.05 + uMid*.25, 9., uColorT + .5)*(.35 + spec(.3)*.9);
  L += rich(pal(uColorT + .5))*exp(-length((p - vec2(0., -.36))*vec2(1., 2.6))*3.)*(.25 + uBass*.5);   // glow where the back fan starts
  vec3 bg = evening(grade(now), mix(.38, .66, uClear)) + deep(uColorT + .3, .09);
  bg += L*hz*1.25;
  // on you: clean footage, with a rim of laser light
  vec3 me3 = grade(now)*1.02 + L*hz*(.3 - uClear*.22) + rich(pal(uColorT + p.x*.2))*rim(suv, me)*(.25 + uBeat*.3);
  return mix(bg, me3, me)*1.45;
}
#endif
#if SCENE == 49
// hologram stage: you stand on a glowing projector ring with scan rings rising around you
vec3 sHolo(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now), px = 2./R.y;
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .35));
  // the world, as a projection
  float l = lum(m);
  float sc = .72 + .28*sin(suv.y*300. - T*3.);
  vec3 bg = mix(m, A*(l*1.1 + .05), .8 - uClear*.25)*mix(.34, .56, uClear)*sc;
  bg = noBrown(bg, 1.) + deep(uColorT, .08);
  // perspective floor
  float hz = -.42, dz = max(hz - p.y, .001);
  vec2 g = vec2(p.x/(dz + .12)*.5, .22/(dz + .06) + T*.12), gw = fwidth(g)*1.3, gl = .5 - abs(fract(g) - .5);
  float ln = max(1. - smoothstep(0., gw.x*1.4, gl.x), 1. - smoothstep(0., gw.y*1.4, gl.y));
  bg = mix(bg, bg*.5 + A*ln*(.3 + spec(clamp(abs(p.x)*.35, 0., 1.))*.8)*smoothstep(0., .3, dz), step(p.y, hz));
  // dial behind you: a spectrum ring
  vec2 dc = p - vec2(0., .12); float dr = length(dc), da = atan(dc.x, dc.y)/TAU + .5;
  float seg = floor(da*90.), sv = spec(abs(seg/90. - .5)*1.5 + .02);
  float tick = step(.28, fract(da*90.))*step(.72, dr)*step(dr, .735 + sv*.26);
  bg += mix(A, B, abs(da - .5)*2.)*(tick*(.45 + sv*.8) + smoothstep(px*2., 0., abs(dr - .7))*.7 + exp(-abs(dr - .7)*16.)*.16);
  // projector ring on the floor and the light column over it
  vec2 e = vec2(p.x, (p.y + .8)*4.); float er = length(e);
  float R0 = .74;
  float ring = smoothstep(.022, .008, abs(er - R0)) + smoothstep(.012, .004, abs(er - R0*.86))*.7;
  float a2 = atan(e.y, e.x)/TAU;
  ring += step(.5, fract(a2*24. + T*.12))*smoothstep(.03, .02, abs(er - R0*1.13))*.8;
  float pw = R0 + (1. - exp(-uStepT*1.7))*1.1;
  float wave_ = smoothstep(.05, 0., abs(er - pw))*exp(-uStepT*2.);
  float below = step(p.y, -.8 + .02);
  float col = exp(-abs(abs(p.x) - R0)*22.)*.55 + .13*step(abs(p.x), R0);
  float up = p.y + .8;
  col *= smoothstep(-.02, .05, up)*exp(-max(up, 0.)*(1.25 - uBass*.5));
  vec3 fx = B*(ring*(.9 + uBeat*.5) + wave_*.9) + mix(B, A, .5)*col*1.5 + B*exp(-abs(er - R0)*5.)*.25;
  // scan rings: the back half passes behind you, the front half in front
  float front = 0., back = 0.;
  for(int i=0; i<3; i++){
    float f = fract(T*.13 + float(i)/3.);
    vec2 q = vec2(p.x, (p.y + .78 - f*1.7)*4.);
    float s = smoothstep(.05, .015, abs(length(q) - R0*.98))*sin(f*PI);
    front += s*step(q.y, 0.); back += s*step(0., q.y);
  }
  bg += fx + mix(A, vec3(1.), .25)*back*.8;
  vec3 c = mix(bg, m*1.04 + B*(rim(suv, me)*(.55 + uBeat*.4) + ring*(1. - uClear)*.4), me);
  return (c + mix(A, vec3(1.), .25)*front*.7)*1.45;
}
#endif
#if SCENE == 50
// flat poster shapes in two inks and black; n = which arrangement
vec3 poster(vec2 p, float n, float l){
  float h = hash(vec2(n, 3.7)), k = mod(n, 4.), t0 = uColorT + h*.12, s = h < .5 ? -1. : 1., px = 2.4/R.y;
  vec3 a = rich(pal(t0)), b = rich(pal(t0 + .36)), d = deep(t0 + .45, .07) + vec3(.008, .008, .03), c;
  vec2 u = rot(.42*s)*p;
  if(k < .5){                                                            // one wide slab, hairlines beside it
    float x = u.x + T*.03*s;
    c = mix(d, a, smoothstep(px, -px, abs(x) - .62));
    c = mix(c, b, smoothstep(px, -px, abs(x - .98*s) - .16));
    c = mix(c, vec3(1.), smoothstep(px, -px, abs(x + .80*s) - .008) + smoothstep(px, -px, abs(x + .86*s) - .003));
  } else if(k < 1.5){                                                    // a disc cut by the diagonal
    float r = length(p - vec2(.1*s, .06)), cut = smoothstep(-px, px, u.x + .04);
    c = mix(d, mix(a, b, cut), smoothstep(px, -px, r - .86));
    c = mix(c, vec3(1.), smoothstep(px, 0., abs(r - .94) - .003)*.9);
    c = mix(c, a, smoothstep(px, -px, abs(r - 1.32) - .05)*(1. - cut));
  } else if(k < 2.5){                                                    // stripes thinning out to one side
    float x = u.x*.55*s + .5, i = floor(x*9. + T*.12*s), f = abs(fract(x*9. + T*.12*s) - .5);
    float w = clamp(.5 - (x - .1)*.55, .03, .5);
    c = mix(d, mix(a, b, step(.5, fract(i*.25 + .1))), smoothstep(px*3., -px*3., f - w));
  } else {                                                               // split field with a ring
    c = mix(a, d, smoothstep(-px, px, u.x*s + .1));
    float r = length(p - vec2(.82*s, .3));
    c = mix(c, b, smoothstep(px, -px, abs(r - .52) - .09));
    c = mix(c, vec3(1.), smoothstep(px, 0., abs(u.x*s + .1) - .005));
  }
  vec2 q = rot(.785)*p*30.;                                              // fine screentone, falling away upward
  float dots = smoothstep(.06, -.06, length(fract(q) - .5) - .5*clamp(.1 - p.y*.62, 0., .85));
  c = mix(c, d, dots*.38);
  return c*(.8 + .12*floor(l*4.));                                        // the world stays visible as flat steps of light
}
// color cut: bold flat shapes slide in behind you with the music, like an anime opening
vec3 sCut(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = smoothstep(.35, .6, you(suv, now));
  float n = floor(uStep*.5), t = uStepT + mod(uStep, 2.)*.7;              // a new arrangement every second step
  float s = mod(n, 2.)*2. - 1., ar = R.x/R.y;
  float x = 1. - exp(-t*3.6);
  float d = (p.x*s + p.y*.45 + ar + .5)/(2.*ar + 1.);                     // the incoming shape's leading edge
  float e = d - x*1.12;
  float l = lum(m);
  vec3 c = e < 0. ? poster(p, n, l) : poster(p, n - 1., l);
  c = mix(c, vec3(1.), smoothstep(.006, .004, abs(e))*step(x, .985));
  // hard drop shadow, then you with a hairline edge
  vec2 sh = suv + vec2(-.014*s, .018);
  float shd = smoothstep(.4, .55, you(sh, mediaRaw(sh)));
  c = mix(c, vec3(.02, .015, .06), shd*.7*uWhoOn);
  float wn = window_(suv), yl = sil(suv).y, wy = fwidth(yl)*R.y;                          // the hairline needs a real edge: no white between the legs
  me = max(me*step(.5, 1. - busy()), smoothstep(.004, -.004, wn));
  c = mix(c, vec3(1.), max(smoothstep(.34, .4, yl)*smoothstep(4., 9., wy), smoothstep(.014, .009, wn))*.92);
  return mix(c, m*1.08, me)*1.45;
}
#endif
#if SCENE == 51
// one layer of drifting dust: tiny flakes that turn and catch the light. sc = cells per unit, sz = flake size
vec3 dust(vec2 p, float sc, float L, float sz, float n){
  vec2 q = p*sc + vec2(sin(T*.4 + p.y*1.6 + L)*.5 + T*.12*sc*.1, T*(.055 + L*.012)*sc + L*7.);
  vec2 id = floor(q), f = fract(q) - .5;
  float h = hash(id + L*17.), h2 = hash(id + 41.);
  if(h > n) return vec3(0.);
  vec2 d = rot(h2*6.3 + T*(h2 - .5)*2.)*(f - (vec2(h2, hash(id + 9.)) - .5)*.7)/sc;
  float turn = cos(T*(1.1 + h2*2.6) + h2*40.), g = pow(abs(turn), 18.);                 // flashes only when it faces the light
  float w = 1.6/R.y, k = max(abs(d.x) - sz, abs(d.y) - sz*(.25 + .75*abs(turn)));
  vec3 A = rich(pal(uColorT + h2*.3));
  float r = length(d);
  return mix(A, vec3(1.), .25 + g*.6)*smoothstep(w, -w, k)*(.3 + g*(1.6 + uHigh*2.)) + A*exp(-r/sz*.55)*g*(.35 + uHigh*.5);
}
// stardust: metallic flakes hang in the light around you, swirl when you move and flare on the bar
vec3 sConfetti(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now), ar = R.x/R.y;
  float g = .05;
  vec2 push = vec2(sil(suv - vec2(g, 0.)).z - sil(suv + vec2(g, 0.)).z, sil(suv - vec2(0., g)).z - sil(suv + vec2(0., g)).z);
  vec2 q = p + (push*.2 + vec2(-push.y, push.x)*sin(T*.9)*.18);
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .4));
  // two shafts of light from above; the dust is brightest inside them
  float sh = 0.;
  for(int i=0; i<2; i++){ float s = float(i)*2. - 1.; vec2 d = p - vec2(s*ar*.55, 1.3), dir = normalize(vec2(-s*(.42 + sin(T*.23 + s)*.12), -1.)); float al = dot(d, dir), of = abs(d.x*dir.y - d.y*dir.x); sh += exp(-pow(of/(.1 + al*.2), 2.)*1.3)*exp(-al*.35); }
  float bar_ = exp(-uBarT*2.2), burst = smoothstep(.45, 0., abs(length(p - vec2(0., -.1)) - uBarT*1.5))*bar_;   // a wave of glitter runs outward on the bar
  vec3 bg = evening(m, mix(.42, .74, uClear)) + deep(uColorT + .4, .03) + mix(A, B, .3)*sh*(.12 + uBass*.22);
  float li = .55 + sh*.9 + burst*2.6;
  bg += dust(q, 11., 0., .0045, .5)*li*.7;
  bg += dust(q + .37, 7., 1., .0072, .42)*li;
  vec3 c = mix(bg, m*1.04 + A*rim(suv, me)*(.35 + bar_*.4), me);
  float fr = 1. - me*(.75 + .25*uClear);
  c += dust(p + vec2(.2, .1), 4.4, 2., .0115, .3)*li*fr*.9;
  // a few flakes right at the lens: soft discs, kept to the sides
  vec2 z = p*1.7 + vec2(T*.05, T*.14), id = floor(z); float h = hash(id + 77.);
  float r = length(fract(z) - .5 - (vec2(h*7. - floor(h*7.), hash(id + 5.)) - .5)*.5), tw = pow(.5 + .5*sin(T*(.8 + h) + h*50.), 3.);
  c += mix(A, B, step(.5, fract(h*13.)))*step(h, .4)*(smoothstep(.15, .13, r)*.2 + smoothstep(.02, 0., abs(r - .135))*.12)*tw*smoothstep(.5, 1.2, abs(p.x))*fr*(.8 + uHigh*2.);
  return c*1.45;
}
#endif
#if SCENE == 52
// big screen: a concert LED wall behind you shows a giant close-up of you, a moment late
vec3 sBig(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now), ar = R.x/R.y, fl = -.6;
  float refl = step(p.y, fl);
  vec2 w = vec2(p.x, refl > .5 ? fl + (fl - p.y)*1.6 : p.y);              // the glossy floor mirrors the wall
  float n = 30.;
  vec2 id = floor(w*n), f = fract(w*n) - .5, c = (id + .5)/n;
  float side = c.x < 0. ? -1. : 1.;
  vec2 lc = vec2(c.x*side - ar*.56, c.y - .2);                            // both screens show the same close-up, mirrored
  float zm = 1.55 + uBass*.1 + .12*sin(T*.21);
  vec3 h = grade(side < 0. ? past(1, toSuv(vec2(lc.x, lc.y)/zm + vec2(0., .3))) : past(2, toSuv(vec2(-lc.x, lc.y)/zm + vec2(0., .3))));
  float l = smoothstep(.06, .9, lum(h));
  float hue = uColorT + (side < 0. ? 0. : .35);
  vec3 duo = mix(mix(deep(hue + .1, .22), rich(pal(hue + l*.3)), l), rich(h), .38)*(.35 + l*1.05);
  float scr = max(abs(lc.x) - ar*.36, abs(lc.y) - .66);                   // outside the two screens: spectrum pixels
  float col = c.x/ar*.5 + .5, eq = spec(abs(col - .5)*1.6 + .02);
  vec3 out_ = rich(pal(uColorT + .55 + c.y*.25))*(.09 + .75*step((c.y - fl)*.62, eq*.9));
  duo = scr < 0. ? duo : out_;
  duo *= .88 + .12*sin(id.y*.5 - T*5.);
  float dot_ = smoothstep(.47, .3, length(f));
  vec3 wall = duo*(dot_*1.25 + .16);
  float sd = max(abs(abs(w.x) - ar*.56) - ar*.36, abs(w.y - .2) - .66);
  wall += rich(pal(hue + .2))*(smoothstep(.016, .006, abs(sd))*1.1 + exp(-abs(sd)*22.)*.22)*(.8 + uBeat*.5);   // neon frames
  vec3 fc = wall*(.55 - (fl - p.y)*.9) + rich(pal(uColorT + .1))*.1*exp((p.y - fl)*7.) + m*.12;
  vec3 bg = mix(wall, max(fc, 0.), refl);
  bg += rich(pal(uColorT + .55))*exp(-abs(p.y - fl)*60.)*(.6 + uBeat*.5);  // light strip at the edge of the stage
  // two spots on you from above
  for(int i=0; i<2; i++){
    float s = float(i)*2. - 1.; vec2 d = p - vec2(s*ar*.62, 1.2);
    vec2 dir = normalize(vec2(-s*(.62*ar + sin(T*.4)*.12), -1.9));
    float al = dot(d, dir), off = abs(d.x*dir.y - d.y*dir.x);
    bg += mix(rich(pal(uColorT + .1 + float(i)*.45)), vec3(1.), .3)*exp(-pow(off/(.04 + al*.13), 2.)*1.5)*exp(-al*.6)*(.3 + uMid*.4);
  }
  return mix(bg, m*1.08 + rich(pal(uColorT + .1))*rim(suv, me)*.35, me)*1.45;
}
#endif
#if SCENE == 53
// overdrive: a field of energy lines rides around you and threads of light shoot up on the bass
vec3 sPower(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now), go = .4 + uBass*.7 + uLift*.4, px = 2./R.y;
  vec3 A = rich(pal(uColorT)), B = rich(pal(uColorT + .4));
  vec3 bg = evening(m, mix(.32, .6, uClear)) + deep(uColorT + .45, .04);
  // the field, stretched upward so it streams off you like heat
  float wob = (noise(vec2(p.x*3., p.y*1.6 - T*1.3)) - .5)*.05;
  float f = 0.;
  for(int i=0; i<4; i++){ float k = float(i); vec4 S = sil(suv + vec2(wob*(.4 + k), -k*.07*go)); f = max(f, (S.z*.35 + S.w*.65)*(1. - k*.17)); }
  f = mix(f, exp(-pow(length(p*vec2(1.6, .8) + vec2(0., .1)), 2.)*2.)*.8, max(busy(), 1. - uWhoOn));
  bg += mix(B, A, smoothstep(.1, .5, f))*pow(f, 1.6)*(.65 + uBass*.8);
  float u = f*7. + T*.55, w = fwidth(u);                                                 // contour lines flowing outward
  float ln = smoothstep(w*1.6 + .03, w*.3, abs(fract(u) - .5))*smoothstep(.07, .2, f)*smoothstep(.75, .5, f);
  bg += mix(mix(B, A, smoothstep(.1, .5, f)), vec3(1.), .45)*ln*(.35 + uMid*1.1 + uBeat*.25);
  // threads of light rising behind you
  for(int L=0; L<2; L++){
    float n = 26. + float(L)*22., c = floor(p.x*n), h = hash(vec2(c, 2. + float(L))), sp = .35 + h*.8;
    float y = fract((p.y*.5 + .5)*.62 - T*sp*.55 + h*9.), x = abs(fract(p.x*n) - .5)/n;
    float t = exp(-(1. - y)*6.)*step(y, .995);                                            // bright head, long tail
    bg += mix(mix(A, B, h), vec3(1.), t*.6)*step(.62, hash(vec2(c, 7.)))*(px*.7/(x + px*.7))*t*(.25 + uHigh*1.3 + uBass*.55)*smoothstep(-1.1, -.5, p.y);
  }
  // a ring runs across the floor on the bar
  vec2 e = vec2(p.x, (p.y + .82)*4.2); float er = length(e), wv = uBarT*1.9;
  bg += mix(A, vec3(1.), .4)*(smoothstep(.05, .0, abs(er - wv)) + exp(-abs(er - wv)*7.)*.3)*exp(-uBarT*1.9);
  return mix(bg, m*1.05 + mix(A, vec3(1.), .4)*rim(suv, me)*(.55 + uBeat*.35), me)*1.45;
}
#endif
#if SCENE == 54
// mirror lake: the world floats above dark water that ripples with the music
vec3 sLake(vec2 p){
  vec2 suv = toSuv(p);
  float yw = .25, ar = R.x/R.y;
  float dep = max(yw - suv.y, 0.)/yw;                                     // 0 at the waterline, 1 at your screen's edge
  vec2 q = suv; float hl = 0.;
  if(suv.y < yw){
    float per = 1./(dep*1.4 + .12);
    float r1 = sin(per*9. + T*2.1 + p.x*2.5), r2 = sin(per*17. - T*1.6 - p.x*5. + 2.*noise(vec2(p.x*3., per*3. - T)));
    vec2 e = vec2(p.x*(.55 + .45*dep), (suv.y - yw)*3.2); float er = length(e);
    float rg = 0.;                                                        // rings spreading from your feet
    for(int i=0; i<2; i++){ float t = uStepT + float(i)*.75; rg += sin((er - t*.55)*34.)*exp(-abs(er - t*.55)*9.)*exp(-t*1.2); }
    float am = (.004 + .014*dep)*(.6 + uBass*1.1);
    q = vec2(suv.x + (r1*.5 + r2)*am*.6 + rg*.012, 2.*yw - suv.y + (r1 + r2*.7)*am*1.6 + rg*.02);
    hl = smoothstep(.75, 1., r2*.6 + r1*.4 + rg*.8)*(.25 + .75*dep);
  }
  vec2 s = vec2(.5 + (q.x - .5)/(1. - yw)*.96, (q.y - yw)/(1. - yw));
  vec3 now = mediaRaw(s), c = grade(now);
  float me = you(s, now);
  vec3 sky = rich(pal(uColorT + suv.x*.25)), low = rich(pal(uColorT + .4));
  vec3 bg = c*.88 + sky*smoothstep(.35, 1., s.y)*.2 + low*exp(-max(s.y, 0.)*9.)*(.18 + uBass*.25);
  float wrap = smoothstep(.44, .56, abs(s.x - .5));                       // past the edge of the footage it melts into the evening
  bg = mix(bg, evening(bg, .55) + mix(low, sky, clamp(s.y, 0., 1.))*.1, wrap);
  // lanterns drifting over the water, each lit by its own band
  vec2 lp = vec2(p.x, (q.y - .5)*2.);
  for(int i=0; i<8; i++){
    float fi = float(i), h = hash(vec2(fi, 4.)), h2 = hash(vec2(fi, 8.));
    vec2 o = vec2(mod(h*2. + fi*.27 + T*.018*(.5 + h2), 1.)*2.6 - 1.3, -.32 + h2*1.05 + sin(T*(.4 + h*.4) + fi)*.05);
    o.x *= ar*.8; o.x += sign(o.x)*.12;
    vec2 d = lp - o; float rr = .04 + .05*h*h, r = length(d*vec2(1., .85));
    bg += mix(rich(pal(uColorT + fi*.13)), vec3(1.), smoothstep(rr, 0., r)*.6)*(smoothstep(rr, rr*.8, r)*.8 + rr*rr/(r*r + rr*rr*1.6)*.3)*(.45 + spec(.04 + fi*.09)*1.1);
  }
  c = mix(bg, c*1.03, me);
  if(suv.y < yw) c = mix(c, deep(uColorT + .4, .3), .22 + .3*dep)*(1. - .25*dep) + mix(sky, vec3(1.), .5)*hl*(.22 + uHigh*.5);
  c += mix(low, vec3(1.), .4)*exp(-abs(suv.y - yw)*380.)*.5;
  return c*1.45;
}
#endif
#if SCENE == 55
// kaleido frame: the edges fold into a turning kaleidoscope, you stay clean in the window
vec3 sFrame(vec2 p){
  vec2 suv = toSuv(p);
  vec3 now = mediaRaw(suv), m = grade(now);
  float me = you(suv, now)*(1. - busy()), px = 2./R.y;                      // the window itself is the safe place
  vec2 b = abs(p);
  float oc = max(max(b.x*1.18, b.y*.8), (b.x + b.y)*.72);                 // an eight-sided window
  float win = .74 + uBass*.035;
  float r = length(p), a = atan(p.y, p.x) + T*.07;
  float n = 12., s = TAU/n, k = mod(a, s), id = floor(a/s);
  k = abs(k - s*.5);
  float ring = floor((oc - win)*3.2 - T*.0);
  vec2 kq = rot(T*.09 + ring*.7)*(r*vec2(cos(k), sin(k)));
  vec2 z = kq*vec2(.62, .62) + vec2(-.28, .08 + .06*sin(T*.2));
  vec3 h = grade(past(0, toSuv(z)));
  float fac = fract((oc - win)*3.2);
  vec3 tint = rich(pal(uColorT + ring*.22));
  float fl = smoothstep(.0, .85, lum(h));
  vec3 fr = mix(rich(h), mix(deep(uColorT + .4, .08), tint, fl) + vec3(1.)*fl*fl*.4, .78)*(.6 + .75*spec(clamp((oc - win)*.7 + .04, 0., 1.)));
  float edge = min(k, s*.5 - k)*r;
  fr += tint*(smoothstep(px*2.4, px*.5, edge)*.55 + smoothstep(.05, 0., min(fac, 1. - fac))*(.35 + uBeat*.4)*step(.02, oc - win));
  fr *= .75 + .25*smoothstep(0., .1, oc - win);
  float in_ = smoothstep(px, -px, oc - win);
  vec3 c = mix(fr, m*1.03, max(in_, me));
  vec3 ec = mix(rich(pal(uColorT + .4)), vec3(1.), .4);
  c += ec*(smoothstep(.009, .003, abs(oc - win)) + exp(-abs(oc - win)*24.)*.35)*(1. - me*.8)*(.8 + uBeat*.5);
  return c*1.45;
}
#endif

void main(){
  float ar = R.x/R.y;
  vec2 p0 = (v_uv*2. - 1.)*vec2(ar, 1.);
  vec2 p = p0;
#if SOFT == 1
  p += uWarp*.12*vec2(sin(p.y*3. + T*.9), cos(p.x*3. + T*1.1))*(.25 + uMidBass*1.3);   // mid-bass bends the fluid scenes; straight things stay straight
#endif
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
#elif SCENE == 48
  c = sLaser(p);
#elif SCENE == 49
  c = sHolo(p0);
#elif SCENE == 50
  c = sCut(p0);
#elif SCENE == 51
  c = sConfetti(p);
#elif SCENE == 52
  c = sBig(p0);
#elif SCENE == 53
  c = sPower(p);
#elif SCENE == 54
  c = sLake(p0);
#elif SCENE == 55
  c = sFrame(p);
#endif

  // tonemap on the brightest channel so colors keep their hue and saturation
  // instead of washing out to grey-white
  c = max(c, 0.);
  float mx = max(max(c.r, c.g), c.b);
#if PHOTO == 0
  mx *= 1.2; c *= 1.2;                                               // the abstract scenes live on black: give their light a little more room
#endif
  c *= (1. - exp(-mx*1.4))/max(mx, 1e-4);
  c = mix(c, vec3(1.), smoothstep(1.1, 4.5, mx)*.7);                 // really bright light burns white in the middle, like a lamp on camera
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

  o = vec4(c, 1.);
}`;

// Photo to photo. One small program per transition (XT, matches MV.Media.TRANSITIONS), drawn before the scene and only
// while a transition runs. XT 99 is the pattern that stands in when there's no photo or video.
MV.MEDIA_FRAG = HEAD + `
uniform sampler2D uMediaB;     // the previous photo
uniform float uAspB, uFlipB, uXf, uKBzB;
uniform vec2 uKBpanB;
#if XT == 99
void main(){                   // flowing marbled shapes with crisp edges
  vec2 q = v_uv*vec2(R.x/R.y, 1.)*2.5;
  float n = fbm(q + vec2(T*.15, -T*.1));
  float n2 = fbm(q*1.7 - n*2. + T*.05);
  o = vec4(pal(n2*1.5 + uColorT)*(.2 + smoothstep(.42, .62, n2)*.95), 1.);
}
#else
// both slots + transition (types match MV.Media.TRANSITIONS)
vec3 mediaMix(vec2 suv){
  const int t = XT;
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
void main(){ o = vec4(mediaMix(v_uv), 1.); }
#endif`;

// Scene to scene: one small program per style (XT), drawn over the finished scene while a transition runs.
MV.SX_FRAG = HEAD + `
uniform sampler2D uFreeze;     // last frame of the previous scene
uniform float uSx;             // progress, 0..1
// ---------- scene transitions: blend the frozen last frame of the old scene into the new one ----------
vec3 sceneMix(vec3 nw){
  float x = uSx, e = x*x*(3. - 2.*x);
  const int t = XT;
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
void main(){ o = vec4(sceneMix(textureLod(uPrev, v_uv, 0.).rgb), 1.); }`;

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

// Dance stream, about 11 times a second on the small footage copies:
// 1. where something moved: r = in the last two seconds, g = right now, b = in the last twenty (it waits while nobody dances)
MV.MOVE_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uNow, uOld, uMove, uCalm;
uniform float uReset;
void main(){
  float d = 0.;
  for(int i=0; i<4; i++){
    vec2 q = v_uv + (vec2(float(i & 1), float(i >> 1)) - .5)*vec2(1./320., 1./180.);
    vec3 c = abs(textureLod(uNow, q, 0.).rgb - textureLod(uOld, q, 0.).rgb);
    d = max(d, max(c.r, max(c.g, c.b)));
  }
  float g = uReset > .5 ? 0. : smoothstep(.035, .09, d);
  vec3 w = uReset > .5 ? vec3(0.) : textureLod(uMove, v_uv, 0.).rgb;
  float going = textureLod(uCalm, vec2(.5), 0.).g;
  o = vec4(max(g, w.r*.965 - .004), g, max(g, w.b - step(.5, going)/255.), 1.);
}`;
// 2. one pixel: r = the camera is moving or the whole world is flashing (both sides of the frame change at once),
//    g = someone is moving, b = how well the world is known by now, a = like r, but only for the camera
MV.CALM_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uMove, uCalm;
uniform float uReset;
void main(){
  if(uReset > .5){ o = vec4(1., 0., 0., 0.); return; }                                      // a fresh start: the safe window, until it has seen you move
  float L = 0., H = 0.;
  for(int i=0; i<8; i++){
    vec2 q = vec2(.05 + .11*float(i & 1), .14 + .24*float(i >> 1));
    L += textureLod(uMove, q, 4.).g; H += textureLod(uMove, vec2(1. - q.x, q.y), 4.).g;
  }
  vec2 all_ = textureLod(uMove, vec2(.5), 9.).rg;
  float want = max(smoothstep(.03, .09, min(L, H)/8.), smoothstep(.35, .5, all_.g));
  vec4 w = textureLod(uCalm, vec2(.5), 0.);
  float cam = want;
  if(w.b < .5) want = 1.;
  float r = w.r + clamp((want > w.r - .1 && want > .25 ? 1. : want) - w.r, -.02, .11);      // takes over in under a second, lets go in about four
  o = vec4(r, w.g + clamp(smoothstep(.03, .06, all_.r) - w.g, -.08, .3), clamp(w.b + (cam > .25 ? -.06 : .012*step(.5, w.g)), 0., 1.), w.a + clamp(step(.25, cam) - w.a, -.04, .15));
}`;
// 3. the world without the dancer. rgb follows the footage quickly where nobody is; near the dancer it only learns
//    what was just uncovered, and it stops learning when they stand still. a = what differs from it: the dancer.
MV.WHO_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uNow, uOld, uWho, uMove, uCalm;
uniform float uReset, uTick;
float mx(vec3 c){ return max(c.r, max(c.g, c.b)); }
void main(){
  vec3 n = textureLod(uNow, v_uv, 0.).rgb;
  if(uReset > .5){ o = vec4(n, 0.); return; }
  vec4 w = textureLod(uWho, v_uv, 0.);
  vec4 calm = textureLod(uCalm, vec2(.5), 0.);
  vec3 d = n - w.rgb;
  float here = 1. - smoothstep(.012, .03, mx(abs(n - textureLod(uOld, v_uv, 0.).rgb)));      // this spot holds still right now
  float own = textureLod(uMove, v_uv, 0.).r;                                                // ...and changed not long ago
  float zone = textureLod(uMove, v_uv, 3.).b;
  if(v_uv.y < .5) for(int i=1; i<4; i++) zone = max(zone, textureLod(uMove, v_uv + vec2(0., float(i)*.1), 3.).b);   // planted legs under a moving body
  zone = smoothstep(.04, .16, zone);
  float near = smoothstep(.04, .14, textureLod(uWho, v_uv, 5.).a);
  float st = calm.g*(mix(4., here*smoothstep(.15, .4, own)*2.5, zone) + step(mod(uTick, 12.), .5))/255.;
  vec3 c = w.rgb + mix(d*.25, clamp(d, -st, st), near*(1. - smoothstep(.4, .8, calm.a)));
  float a = max(smoothstep(.06, .17, mx(abs(d))), w.a*.35 - .01);
  // dark legs on a dark floor: fill what has you both above and below it
  float up = 0., dn = 0.;
  if(v_uv.y < .45) for(int i=1; i<5; i++){
    float h = float(i)*.045;
    up = max(up, textureLod(uWho, v_uv + vec2(0., h), 3.).a); dn = max(dn, textureLod(uWho, v_uv - vec2(0., h), 3.).a);
  }
  // a pale shirt on a pale sky: fill what has you on both sides of it
  float lt = 0., rt = 0.;
  for(int i=1; i<4; i++){
    float h = float(i)*.022;
    lt = max(lt, textureLod(uWho, v_uv - vec2(h, 0.), 3.).a); rt = max(rt, textureLod(uWho, v_uv + vec2(h, 0.), 3.).a);
  }
  o = vec4(c, max(a, smoothstep(.55, .8, max(min(up, dn), min(lt, rt)))*.8));
}`;

// Your silhouette, small and smooth, redrawn every frame: this frame against the world without you, holes closed, softened
// over time; then the same shape blurred three ways from the last frame's copy.
MV.SIL_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D uNow, uWho, uMove, uCalm, uSil;
uniform float uK, uFresh;
float mx(vec3 c){ return max(c.r, max(c.g, c.b)); }
// each blur starts from the one before it, so even the widest is perfectly smooth
float blur(vec4 ch, float r, float lod){
  float s = 0., w = 0.;
  for(int i=0; i<10; i++){ float a = float(i)*2.39996, k = sqrt((float(i) + .5)/10.), g = 1.15 - k; s += dot(textureLod(uSil, v_uv + vec2(cos(a)*.5625, sin(a))*k*r, lod), ch)*g; w += g; }
  return s/w;
}
void main(){
  vec4 cal = textureLod(uCalm, vec2(.5), 0.); vec3 mov = textureLod(uMove, v_uv, 3.).rgb;
  float live = smoothstep(.07, .17, mx(abs(textureLod(uNow, v_uv, 0.).rgb - textureLod(uWho, v_uv, 0.).rgb)))*smoothstep(.08, .24, textureLod(uWho, v_uv, 4.).a);
  float a = max(live, smoothstep(.45, .7, textureLod(uWho, v_uv, 1.5).a));
  // plain clothes the color of the room: fill what is closed in from all eight sides (between the legs it's open below)
  float n = 0.;
  if(a < .9 && textureLod(uWho, v_uv, 5.).a > .01) for(int i=0; i<8; i++){                  // (empty background is skipped)
    float t = float(i)*.785398; vec2 d = vec2(cos(t)*.5625, sin(t)*1.2); float h = 0.;
    for(int k=0; k<4; k++){ float r = .018 + float(k)*(.024 + float(k)*.006); h = max(h, textureLod(uWho, v_uv + d*r, 1. + float(k)*.3).a); }
    n += smoothstep(.1, .26, h);
  }
  a = max(a, smoothstep(6.7, 7.4, n));
  a = max(a, smoothstep(.3, .5, mov.r)*(1. - cal.b));                                    // still learning the world: wherever there was movement counts
  a = max(a, smoothstep(.3, .55, mov.b)*(1. - cal.g));                                   // standing still: everywhere you were in the last while
  vec4 p = textureLod(uSil, v_uv, 0.);
  vec4 want = vec4(a, 0., 0., 0.);
  if(dot(textureLod(uSil, v_uv, 6.), vec4(1.)) > .003 || a > .01){
    float near = blur(vec4(1., 0., 0., 0.), .012, 0.);                                   // evens out the edge
    want = vec4(mix(a, smoothstep(.25, .75, near), .35), blur(vec4(1., 0., 0., 0.), .034, 1.), blur(vec4(0., 1., 0., 0.), .095, 2.), blur(vec4(0., 0., 1., 0.), .28, 3.));
  }
  o = uFresh > .5 ? vec4(a, 0., 0., 0.) : mix(p, want, vec4(uK, vec3(uK*.8)));
}`;
