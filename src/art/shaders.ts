/**
 * @file GLSL fragment shaders for the generative backdrop.
 *
 * Each scene is one fragment shader that runs once per pixel on the GPU. The CPU does
 * almost nothing per frame (it uploads a handful of uniforms and draws one triangle),
 * which is why a full-screen animation can hold 60 fps.
 *
 * Scenes
 *   Breach      A 3D network flown over in perspective, where an attack lands every nine seconds.
 *   Glyph       A spinning donut drawn in text characters, in the spirit of donut.c.
 *   Drivetrain  A V-twin engine in blueprint linework that revs with pointer and scroll speed.
 *   Chrome      A machined hex bolt and nut in polished chrome, under shifting studio light.
 *
 * Shared uniforms
 *   u_res     Drawing buffer size in pixels.
 *   u_time    Seconds since start.
 *   u_mouse   Smoothed pointer position in pixels, origin at the bottom left.
 *   u_cursor  1 while a real mouse is moving, easing to 0 when idle or on touch screens.
 *   u_dim     Art intensity: 1 in the hero, lower behind text so content stays readable.
 *   u_pulse   A short kick (1 fading to 0) fired by UI events like clicks.
 *   u_clear   How strongly the art steps back behind the hero's text column (0 to 1).
 *   u_crank   Accumulated engine crank angle in radians (integrated on the CPU).
 *   u_rpm     Engine speed above idle, 0 to 1.
 *   u_bg, u_ink, u_accent   The active scene's palette, read from CSS variables.
 */
import type { SceneId } from "../lib/scene";

/** One oversized triangle that covers the screen. Cheaper than a quad (no diagonal seam). */
export const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

/** Declarations and helpers shared by every scene. */
const COMMON = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_cursor;
uniform float u_dim;
uniform float u_pulse;
uniform float u_clear;
uniform float u_crank;
uniform float u_rpm;
uniform vec3 u_bg;
uniform vec3 u_ink;
uniform vec3 u_accent;
out vec4 outColor;

const float PI = 3.14159265;

// Cheap hash: maps a 2D point to a pseudo random number in [0, 1).
// The same input always gives the same output, which is how the scenes stay stateless:
// "random" choices are hashes of a cell id or an incident number, not stored values.
// Pseudocode: scramble x and y with large multipliers, mix them together, keep the fraction.
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// 2D rotation matrix. rot(a) * v turns the vector v by a radians.
mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Distance from p to the line segment ab.
// Pseudocode: project p onto the line through a and b, clamp the result to the segment
// (0 = at a, 1 = at b), and measure from p to that closest point.
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// Smooth minimum: blends two distance fields so shapes melt into each other.
// A plain min() makes a sharp crease where shapes meet. Within k of the crease this
// blends the two values and pulls the result in a little, which rounds the join.
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// How present the art should be at this pixel. Starts from u_dim (scroll based), then,
// while u_clear is up, fades the left side where the hero copy sits. On portrait screens
// the copy spans the full width, so the whole canvas steps back evenly instead.
// Pseudocode:
//   x    = this pixel's position across the screen (0 left, 1 right)
//   side = landscape: weak on the left, full strength from about 80% across
//          portrait: a flat 0.32 everywhere
//   return u_dim, blended toward that side mask by how much the hero is in view
float presence() {
  float x = gl_FragCoord.x / u_res.x;
  float portrait = step(u_res.x, u_res.y);
  float side = mix(1.0 - 0.72 * (1.0 - smoothstep(0.28, 0.82, x)), 0.32, portrait);
  return u_dim * mix(1.0, side, u_clear);
}

// Pixel coordinates to aspect-correct coordinates centered on the screen (height = 1).
// The center is (0, 0), the top edge is y = 0.5, and x runs wider on wide screens, so a
// circle drawn in these units stays round at any window shape.
vec2 toUv(vec2 frag) {
  return (frag - 0.5 * u_res) / u_res.y;
}

// Where the art's focal object sits: right of center on wide screens (the hero copy is on
// the left), and lower center on portrait screens.
vec2 focus() {
  return u_res.x > u_res.y ? vec2(0.42 * u_res.x / u_res.y - 0.15, 0.0) : vec2(0.0, -0.3);
}

// One-pixel anti-aliased line from a distance value.
// Fully on within half a pixel of the shape, fading to off by one and a half pixels.
// That soft edge is what keeps thin lines smooth instead of jagged.
float stroke(float d, float px) {
  return 1.0 - smoothstep(px * 0.5, px * 1.5, abs(d));
}
`;

/* -------------------------------------------------------------------------- */
/*                                   Breach                                   */
/* -------------------------------------------------------------------------- */

/**
 * A 3D attack map. The network lies on a floor in perspective and scrolls toward the
 * camera, as if flying over a city of data. Every nine seconds an incident plays out:
 *   1. Lock-on    A targeting ring closes in on one node.
 *   2. Strike     An attack arc drops out of the sky onto it.
 *   3. Impact     A flash, a shockwave across the floor, and a red pulse at the edges.
 *   4. Spread     Infection races outward along the links.
 *   5. Contain    A firewall curtain rises from the floor and stops the spread cold.
 *   6. Recover    The red fades and normal traffic resumes.
 * Incident positions come from hashing the incident number, so the shader is stateless.
 *
 * Rendering: each pixel's ray is intersected with the floor plane (y = 0), and the
 * network is drawn in floor coordinates, checking only the 3x3 nearby grid cells, so
 * the cost is constant. fwidth() keeps lines one pixel wide at any distance. The
 * firewall is an analytic ray-cylinder intersection, and the attack arc is a 3D curve
 * projected to the screen as a short polyline.
 */
const BREACH = `
const float SP = 0.34;     // Node spacing on the floor, in world units.
const float PERIOD = 9.0;  // Seconds between incidents.
const float FW = 0.62;     // Firewall radius.
const float SCROLL = 0.07; // How fast the network glides toward the camera.
const float FOCAL = 1.5;

vec3 ro;
vec3 camF;
vec3 camR;
vec3 camU;

// Where the node in a grid cell sits: jittered inside the cell by a hash, so the
// network looks organic but never needs to be stored anywhere.
vec2 nodePos(vec2 cell) {
  return (cell + 0.2 + 0.6 * vec2(hash(cell), hash(cell + 17.3))) * SP;
}

// Projects a world point to screen coordinates (the same space as toUv).
vec2 project(vec3 x) {
  vec3 v = x - ro;
  float z = max(dot(v, camF), 0.01);
  return vec2(dot(v, camR), dot(v, camU)) * FOCAL / z;
}

// Places the camera high over the floor, looking toward the right of the screen.
void setCamera(float yaw) {
  vec3 target = vec3(0.55, 0.0, 1.9);
  ro = target + vec3(-sin(yaw) * 4.0, 1.45, -cos(yaw) * 4.0);
  camF = normalize(target - ro);
  camR = normalize(cross(vec3(0.0, 1.0, 0.0), camF));
  camU = cross(camF, camR);
}

// The direction of the camera ray through screen point uv.
vec3 rayDir(vec2 uv) {
  return normalize(camF * FOCAL + camR * uv.x + camU * uv.y);
}

// Pseudocode for one pixel of the Breach scene:
//   incident = which nine second incident we are in; phase = 0 to 1 through it
//   pick the target node: a hashed spot on screen beside the copy, traced to the floor
//   cast this pixel's ray and hit the floor plane, scrolled by time (network space)
//   timeline values from phase: hit, alive, spread radius, wall height, flash, impact
//   network: for the 3x3 nearby cells
//     node dot (red if infected), up to three links to neighbors, a packet on each link
//     "infected" = inside the spread radius AND inside the firewall
//   floor effects: lock-on ring, flash and shockwave, firewall base, cursor reticle,
//     click probe ring
//   firewall curtain: intersect the ray with a cylinder around the target, draw ribs,
//     scan lines and a bright top edge
//   attack arc: a 3D curve from the sky to the target, projected to the screen
//   compose: start from the background, then mix in each layer with its strength,
//     faded by fog (distance) and lod (tiny cells), and finish with a red edge on impact
void main() {
  float pres = presence();
  float hot = max(pres, 0.45 * u_clear); // Incidents stay vivid in the hero, calmer behind text.
  vec2 uv = toUv(gl_FragCoord.xy);
  vec2 m = toUv(u_mouse);

  /* ------------------------------ The incident ----------------------------- */
  float incident = floor(u_time / PERIOD);
  float phase = fract(u_time / PERIOD);
  float startTime = incident * PERIOD;

  // Choose the target on SCREEN first (in the open space beside the hero copy), then
  // trace it down to the floor. Picking in world space let incidents land behind the
  // headline. The pick uses the camera as it was at the incident's start, without the
  // cursor's influence, so the target node never jumps while the incident plays.
  float aspect = u_res.x / u_res.y;
  vec2 pickScreen = aspect > 1.0
    ? vec2(mix(0.06, 0.4, hash(vec2(incident, 1.3))) * aspect, mix(-0.2, 0.0, hash(vec2(incident, 7.1))))
    : vec2(mix(-0.25, 0.25, hash(vec2(incident, 1.3))), mix(-0.44, -0.3, hash(vec2(incident, 7.1))));
  setCamera(sin(startTime * 0.05) * 0.05);
  vec3 pd = rayDir(pickScreen);
  vec2 pickWorld = (ro + pd * (ro.y / max(-pd.y, 0.05))).xz;
  vec2 originNet = nodePos(floor((pickWorld + vec2(0.0, startTime * SCROLL)) / SP));

  // The live camera, nudged by the cursor.
  setCamera(m.x * 0.12 + sin(u_time * 0.05) * 0.05);
  vec3 rd = rayDir(uv);

  // Floor intersection. Computed for every pixel (fwidth needs uniform control flow),
  // then masked to pixels that actually look down at the floor.
  float tFloor = ro.y / max(-rd.y, 0.001);
  float onFloor = step(rd.y, -0.002);
  vec2 world = (ro + rd * tFloor).xz;
  vec2 q = world + vec2(0.0, u_time * SCROLL); // Network space scrolls with the floor.
  float px = max(fwidth(q.x), fwidth(q.y));
  float fog = onFloor * exp(-tFloor * 0.15) * smoothstep(0.0, 0.06, -rd.y);
  // Level of detail: once grid cells shrink to a few pixels, the lines would alias into
  // grain, so the network fades out smoothly before that happens.
  float lod = 1.0 - smoothstep(0.022, 0.055, px);

  vec2 originW = originNet - vec2(0.0, u_time * SCROLL);
  vec3 T = vec3(originW.x, 0.0, originW.y);

  float hit = smoothstep(0.14, 0.16, phase);
  float alive = hit * (1.0 - smoothstep(0.66, 0.86, phase));
  float spread = min(smoothstep(0.17, 0.42, phase) * FW * 1.08, FW);
  float wallUp = smoothstep(0.26, 0.34, phase) * (1.0 - smoothstep(0.72, 0.9, phase));
  float wallFlash = smoothstep(0.39, 0.42, phase) * (1.0 - smoothstep(0.42, 0.56, phase));
  float impact = smoothstep(0.145, 0.155, phase) * (1.0 - smoothstep(0.155, 0.32, phase));

  /* ------------------------------- The network ----------------------------- */
  float links = 0.0, packets = 0.0, nodes = 0.0, redLinks = 0.0, redNodes = 0.0;

  // The cursor's spot on the floor: nearby nodes brighten, and clicks send a probe from it.
  vec3 mrd = rayDir(m);
  float mt = ro.y / max(-mrd.y, 0.02);
  vec2 mq = (ro + mrd * mt).xz + vec2(0.0, u_time * SCROLL);
  float near = exp(-dot(q - mq, q - mq) * 3.0);

  // Containment: infection only ever shows inside the firewall's footprint. A link is
  // flagged by its midpoint, so without this a link that starts inside would paint red
  // all the way out past the wall. Outside the wall the same link stays white.
  float dO = length(q - originNet);
  float contained = 1.0 - smoothstep(FW - px, FW, dO);

  vec2 cell = floor(q / SP);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 k = cell + vec2(float(i), float(j));
      vec2 a = nodePos(k);
      float infectedA = step(length(a - originNet), spread) * alive * contained;
      float r = max(0.014, px * 1.3);
      float dn = length(q - a);
      float dot_ = 1.0 - smoothstep(r - px, r, dn);
      nodes = max(nodes, dot_ * (1.0 - infectedA));
      float ring = stroke(dn - 0.035 - 0.01 * sin(u_time * 10.0), px) * infectedA;
      redNodes = max(redNodes, max(dot_ * infectedA, ring));

      for (int e = 0; e < 3; e++) {
        vec2 dir = e == 0 ? vec2(1.0, 0.0) : e == 1 ? vec2(0.0, 1.0) : vec2(1.0, -1.0);
        vec2 id = k * 3.0 + float(e);
        if (hash(id + 3.1) > (e == 2 ? 0.3 : 0.75)) continue;
        vec2 b = nodePos(k + dir);
        float infected = step(length(mix(a, b, 0.5) - originNet), spread) * alive * contained;
        float l = stroke(sdSegment(q, a, b), px);
        links = max(links, l * (1.0 - infected));
        redLinks = max(redLinks, l * infected);

        float speed = mix(0.1 + 0.15 * hash(id + 5.5), 0.9, infected);
        float t = fract(u_time * speed + hash(id));
        if (hash(id + 2.2) > 0.5) t = 1.0 - t;
        float pr = max(0.011, px * 1.1);
        float pkt = 1.0 - smoothstep(pr - px, pr, length(q - mix(a, b, t)));
        packets = max(packets, pkt * (1.0 - infected));
        redLinks = max(redLinks, pkt * infected);
      }
    }
  }

  /* ------------------------- Floor effects (network space) ------------------ */
  float angO = atan(q.y - originNet.y, q.x - originNet.x);
  // Lock-on: a dashed ring closing in on the target before the strike.
  float lockR = mix(0.6, 0.07, smoothstep(0.0, 0.14, phase));
  float lock = stroke(dO - lockR, px * 1.3) * step(0.4, fract(angO * 4.0 / PI + u_time * 0.8)) * (1.0 - smoothstep(0.14, 0.16, phase));
  // Impact flash and shockwave.
  float flash = exp(-dO * 5.0) * impact;
  float shock = stroke(dO - (phase - 0.15) / 0.17 * 1.3, px * 2.5) * impact;
  // Firewall base ring.
  float wallBase = stroke(dO - FW, px * 1.5) * wallUp;
  // Cursor reticle: a targeting decal laid on the floor, so it sits in perspective.
  // Corner brackets turn slowly and snap tighter on a click, crosshair ticks and a pip
  // mark the center, and a dashed outer ring counter-rotates. Over a live breach it
  // locks on and turns red.
  vec2 rp = q - mq;
  float dM = length(rp);
  float rc = 0.0;
  if (u_cursor > 0.001 && dM < 0.32) {
    float ra = u_time * 0.5;
    vec2 bp = abs(mat2(cos(ra), -sin(ra), sin(ra), cos(ra)) * rp);
    float R = 0.12 - 0.035 * u_pulse;
    float L = 0.045;
    float bracket = min(sdSegment(bp, vec2(R, R - L), vec2(R, R)), sdSegment(bp, vec2(R - L, R), vec2(R, R)));
    vec2 ap = abs(rp);
    float ticks = min(sdSegment(ap, vec2(0.04, 0.0), vec2(0.085, 0.0)), sdSegment(ap, vec2(0.0, 0.04), vec2(0.0, 0.085)));
    float pip = 1.0 - smoothstep(0.009 - px, 0.009, dM);
    float outer = stroke(dM - 0.22, px * 1.1) * step(0.55, fract(atan(rp.y, rp.x) * 8.0 / PI + u_time * 0.25));
    rc = max(max(stroke(bracket, px * 1.6), stroke(ticks, px * 1.2) * 0.8), max(pip, outer * 0.5));
  }
  float reticle = rc * u_cursor * onFloor;
  float lockedOn = step(length(mq - originNet), FW) * wallUp;

  // Click probe: a ring that races outward from where you click.
  float probe = u_pulse * stroke(dM - (1.0 - u_pulse) * 2.8, px * 2.5);

  /* --------------------------- Firewall curtain (3D) ------------------------ */
  float wall = 0.0;
  float H = 0.32 * wallUp;
  vec2 oc = ro.xz - originW;
  float A = dot(rd.xz, rd.xz);
  float B = dot(oc, rd.xz);
  float C = dot(oc, oc) - FW * FW;
  float disc = B * B - A * C;
  if (disc > 0.0 && H > 0.001) {
    float sq = sqrt(disc);
    for (int s = 0; s < 2; s++) {
      float ti = (-B + (s == 0 ? -sq : sq)) / A;
      if (ti <= 0.0 || (onFloor > 0.5 && ti > tFloor)) continue;
      vec3 p = ro + rd * ti;
      if (p.y < 0.0 || p.y > H) continue;
      float ang = atan(p.z - originW.y, p.x - originW.x);
      float rib = smoothstep(0.9, 0.97, fract(ang * 36.0 / (2.0 * PI)));
      float scan = smoothstep(0.75, 1.0, fract(p.y * 26.0 - u_time * 2.5));
      float top = smoothstep(H - 0.03, H, p.y);
      float face = s == 0 ? 1.0 : 0.45; // The far side of the curtain is dimmer.
      wall = max(wall, (0.07 + rib * 0.35 + scan * 0.12 + top * 0.9) * face * exp(-ti * 0.12) * (1.0 + 2.5 * wallFlash));
    }
  }

  /* ------------------------------ Attack arc (3D) --------------------------- */
  float arc = 0.0;
  float head = smoothstep(0.0, 0.15, phase);
  if (phase < 0.18) {
    vec3 S = T + vec3((hash(vec2(incident, 3.3)) - 0.5) * 3.4, 2.8, 2.6);
    float tail = max(head - 0.45, 0.0);
    vec2 prev = project(mix(S, T, tail) + vec3(0.0, sin(PI * tail) * 0.9, 0.0));
    float spx = 1.0 / u_res.y;
    for (int k = 1; k <= 18; k++) {
      float sk = mix(tail, head, float(k) / 18.0);
      vec2 cur = project(mix(S, T, sk) + vec3(0.0, sin(PI * sk) * 0.9, 0.0));
      float fade = float(k) / 18.0; // Brighter toward the head.
      arc = max(arc, stroke(sdSegment(uv, prev, cur), spx * 1.8) * fade);
      prev = cur;
    }
    arc = max(arc, exp(-length(uv - prev) * 120.0) * 1.5); // Glowing warhead.
    arc *= 1.0 - smoothstep(0.15, 0.18, phase);
  }

  /* -------------------------------- Compose -------------------------------- */
  float haze = exp(-abs(rd.y) * 28.0) * 0.07;
  vec3 color = u_bg;
  color = mix(color, u_ink, haze * pres);
  color = mix(color, u_ink, links * 0.17 * fog * lod * pres);
  color = mix(color, u_ink, nodes * (0.5 + 0.5 * near) * fog * lod * pres);
  color = mix(color, u_ink, packets * (0.55 + 0.45 * near) * fog * lod * pres);
  color = mix(color, u_ink, probe * 0.7 * fog);
  color = mix(color, mix(u_ink, u_accent, lockedOn), reticle * 0.85 * max(fog, 0.35));
  color = mix(color, u_accent, redLinks * 0.9 * fog * hot);
  color = mix(color, u_accent, redNodes * fog * hot);
  color = mix(color, u_accent, lock * fog * hot);
  color = mix(color, u_accent, clamp(flash + shock * 0.8, 0.0, 1.0) * fog * hot);
  color = mix(color, u_ink, wallBase * 0.8 * fog * hot);
  color = mix(color, u_ink, clamp(wall, 0.0, 1.0) * hot);
  color = mix(color, u_accent, clamp(arc, 0.0, 1.0) * hot);
  // The screen edges pulse red on impact.
  float vignette = smoothstep(0.35, 1.1, length(uv * vec2(0.75, 1.15)));
  color = mix(color, u_accent, vignette * impact * 0.22 * hot);
  outColor = vec4(color, 1.0);
}`;

/* -------------------------------------------------------------------------- */
/*                                    Glyph                                   */
/* -------------------------------------------------------------------------- */

/**
 * A spinning donut drawn in text, in the spirit of Andy Sloane's famous donut.c.
 *
 * A torus tumbles on two axes. Each character cell raymarches the torus once, lights the
 * hit with a fixed overhead key light (nudged by the cursor), and picks a character from
 * the classic ramp ".,-~:;=!*#$@" by brightness. Characters come from a 5x7 bitmap font
 * stored in two int arrays (35 bits do not fit in one 32-bit int).
 */
const GLYPH = `
// Thirteen glyphs, dark to bright: " .,-~:;=!*#$@". TOP holds rows 0-3, BOT rows 4-6.
const int TOP[13] = int[13](0, 0, 0, 458752, 690176, 128, 128, 31744, 135300, 1030816, 359754, 464836, 718382);
const int BOT[13] = int[13](0, 128, 2180, 0, 8, 128, 2180, 31, 4100, 686, 10591, 4596, 30781);

// Is the pixel at column c, row r (row 0 at the top) of glyph g lit?
float glyphBit(int g, int c, int r) {
  int bits = r < 4 ? TOP[g] : BOT[g];
  int index = (r < 4 ? r : r - 4) * 5 + c;
  return float((bits >> index) & 1);
}

// Two axis tumble, like donut.c: A spins around X, B around Z. The cursor adds a lean.
mat3 tumble() {
  vec2 m = toUv(u_mouse) - focus();
  float A = u_time * 0.7 + m.y * 1.2;
  float B = u_time * 0.35 + m.x * 1.2;
  float ca = cos(A), sa = sin(A), cb = cos(B), sb = sin(B);
  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca);
  mat3 rz = mat3(cb, sb, 0.0, -sb, cb, 0.0, 0.0, 0.0, 1.0);
  return rz * rx;
}

// Distance to a donut lying flat: ring radius 1.0, tube radius 0.48.
float sdTorus(vec3 p) {
  return length(vec2(length(p.xy) - 1.0, p.z)) - 0.48;
}

// Pseudocode for one pixel of the Glyph scene:
//   split the screen into character cells; find this pixel's cell and its spot inside it
//   raymarch the tumbling torus once from the cell's center (all its pixels agree)
//     step forward by the distance to the surface until we touch it or give up
//   hit? light it: diffuse from a key light, a specular glint, darker further away
//   a click adds a ring of random brightness that spreads outward
//   brightness picks one of 13 glyphs, dark to bright
//   look up whether this pixel of that glyph's 5x7 bitmap is lit
//   lit pixels get the ink color (accent on glints and the click wave)
void main() {
  float pres = presence();
  float cellH = max(11.0, floor(u_res.y / 58.0));
  float cellW = floor(cellH * 0.62);
  vec2 cellId = floor(gl_FragCoord.xy / vec2(cellW, cellH));
  vec2 local = fract(gl_FragCoord.xy / vec2(cellW, cellH));
  vec2 center = (cellId + 0.5) * vec2(cellW, cellH);

  // Raymarch the torus from this cell's center. Every pixel in a cell shares one sample.
  mat3 r = tumble();
  mat3 inv = transpose(r);
  // On portrait screens the donut shrinks so it fits under the text instead of behind it.
  vec2 uv = (toUv(center) - focus()) * mix(1.0, 1.8, step(u_res.x, u_res.y));
  vec3 ro = inv * vec3(0.0, 0.0, -7.2);
  vec3 rd = inv * normalize(vec3(uv, 1.55));
  float dist = 0.0;
  float hit = 0.0;
  for (int i = 0; i < 56; i++) {
    float d = sdTorus(ro + rd * dist);
    if (d < 0.003) { hit = 1.0; break; }
    dist += d;
    if (dist > 11.0) break;
  }

  float lum = 0.0;
  float spec = 0.0;
  if (hit > 0.5) {
    vec3 p = ro + rd * dist;
    vec2 ring = normalize(p.xy) * 1.0;
    vec3 n = r * normalize(p - vec3(ring, 0.0)); // Exact torus normal, back in view space.
    vec2 m = toUv(u_mouse) - focus();
    vec3 light = normalize(vec3(-0.4 + m.x * 0.6, 0.85, -0.7));
    float diffuse = dot(n, light);
    spec = pow(max(dot(reflect(-light, n), vec3(0.0, 0.0, -1.0)), 0.0), 24.0);
    // Map lighting to the ramp the way donut.c does: surfaces facing away from the light
    // get the dimmest glyph (so the silhouette still reads), lit ones climb the ramp.
    lum = diffuse <= 0.0 ? 0.09 : 0.16 + 0.84 * diffuse;
    // Depth shading: the far side of the ring recedes, which sells the 3D form.
    lum *= mix(1.0, 0.72, smoothstep(6.4, 8.0, dist));
  }

  // A click scrambles a ring of glyphs spreading outward.
  float wave = u_pulse * exp(-abs(length(toUv(center) - toUv(u_mouse)) - (1.0 - u_pulse) * 1.2) * 30.0);
  lum = clamp(lum + wave * hash(cellId + floor(u_time * 20.0)), 0.0, 0.999);

  int g = int(lum * 13.0);
  int c = int(local.x * 6.0);          // Columns 0-4 are the glyph, column 5 is spacing.
  int row = 6 - int(local.y * 8.0);    // Rows 0-6 are the glyph (top first), one row of spacing.
  float on = (c < 5 && row >= 0 && row < 7) ? glyphBit(g, c, row) : 0.0;

  vec3 ink = mix(u_ink, u_accent, step(0.5, spec) + step(0.2, wave));
  outColor = vec4(mix(u_bg, ink, on * mix(0.3, 1.0, hit) * pres), 1.0);
}`;

/* -------------------------------------------------------------------------- */
/*                                 Drivetrain                                 */
/* -------------------------------------------------------------------------- */

/**
 * A 60 degree air-cooled V-twin, drawn as a blueprint with a cutaway.
 *
 * Outside, it reads like a real motorcycle engine: tapered finned barrels, finned heads,
 * rocker covers, a cast crankcase with a gearbox lobe and sump, pushrod tubes meeting at
 * the cam cover, a round air cleaner, spark plugs, two exhaust headers into a muffler,
 * and an output sprocket driving a chain. Inside the cutaway, pistons with rings ride on
 * I-beam rods from one shared crank pin, a counterweighted flywheel spins, and each valve
 * opens on its own cam window with its spring squeezing and its rocker arm tipping. On
 * each power stroke the plug sparks, a ragged fireball spreads through the chamber
 * and cools as it drives the piston down, and a hot puff leaves through the exhaust.
 *
 * Parts are drawn in layers, back to front, and nearer solid parts hide the lines behind
 * them, so covers and pipes read as metal in front of the castings.
 *
 * The crank angle (u_crank) and speed (u_rpm) come from the CPU, which revs the engine
 * with pointer and scroll speed. Everything is a 2D distance field, so this scene stays cheap.
 */
const DRIVETRAIN = `
// Signed distance to a box with rounded corners, centered on the origin.
float roundBox(vec2 p, vec2 h, float r) {
  vec2 d = abs(p) - h + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

// 1 inside a distance field and 0 outside, with a soft edge. Used to hide lines behind
// solid parts, which is what makes the drawing read as layered metal instead of wire.
float solid(float d, float px) {
  return 1.0 - smoothstep(-px, px, d);
}

// Outline of a toothed sprocket or gear. Teeth flatten out as the engine revs.
float gear(vec2 p, float r, float teeth, float angle, float depth) {
  float a = atan(p.y, p.x) - angle;
  return length(p) - r - clamp(cos(a * teeth) * 2.4, -1.0, 1.0) * depth * (1.0 - u_rpm * 0.85);
}

// Dash pattern for center lines, measured along the line itself (t is the distance
// along it). Every line gets the same dash length whatever its angle, and the dash ends
// are anti-aliased so they do not shimmer as the engine moves.
float dashes(float t, float px) {
  float tri = abs(fract(t * 24.0) - 0.5); // 0 at a dash's middle, 0.5 at a gap's middle.
  float edge = px * 12.0;                 // Half a pixel, in pattern units.
  return 1.0 - smoothstep(0.25 - edge, 0.25 + edge, tri);
}

// Valve lift over one window of the four-stroke cycle: a smooth cam lobe.
float lobe(float ph, float open, float close) {
  return sin(clamp((ph - open) / (close - open), 0.0, 1.0) * PI) * 0.016;
}

// Pseudocode for one pixel of the Drivetrain scene:
//   scale and offset the screen so the engine sits right of the copy
//   draw the blueprint grid
//   crank: circles, counterweight and pin, rotated by u_crank
//   for each of the two cylinders (30 degrees either side of vertical):
//     slider crank math: where the piston sits for this crank angle
//     phase in the four-stroke cycle -> how far each valve is open
//     barrel, fins, head, rocker cover, spark plug
//     piston, rings, connecting rod, valves and springs
//     combustion near top dead center: spark, flame front, glow; exhaust puff later
//   crankcase silhouette, pushrod tubes and intake, then covers, exhaust and chain
//   compose back to front: each nearer layer hides (occludes) the lines behind it,
//   and the hot parts (flame, spark, rods) use the accent color
void main() {
  float pres = presence();
  float px = 1.0 / u_res.y;
  float portrait = step(u_res.x, u_res.y);
  float scale = mix(0.57, 0.36, portrait);
  vec2 uv = (toUv(gl_FragCoord.xy) - focus()) / scale + vec2(0.24, -0.16);
  px /= scale;

  // Blueprint grid: minor and major lines.
  vec2 g = abs(fract(uv / 0.05 + 0.5) - 0.5) * 0.05;
  vec2 G = abs(fract(uv / 0.25 + 0.5) - 0.5) * 0.25;
  float grid = max(stroke(min(g.x, g.y), px) * 0.4, stroke(min(G.x, G.y), px) * 0.8);

  // Layers, back to front. Each nearer layer hides the lines of the ones behind it.
  float back = 0.0;    // Cutaway internals: pistons, valves, springs, flywheel.
  float backHot = 0.0; // Accent internals: rods, pins, the spark.
  float flame = 0.0;     // Burning gas in the chamber, drawn as a soft orange fill.
  float flameCore = 0.0; // The white-hot heart of the fireball, early in the burn.
  float flameEdge = 0.0; // The bright leading edge of the flame front as it spreads.
  float bloom = 0.0;     // Glow that bleeds out around the head at ignition.
  float spark = 0.0;
  float puff[2];         // Hot exhaust leaving each head when its valve opens.
  float puffTravel[2];
  float body = 0.0;    // Castings: crankcase, barrels, fins, heads, rocker covers.
  float mid = 0.0;     // Pushrod tubes and intake manifolds, in front of the castings.
  float front = 0.0;   // Covers, exhaust, sprocket: nearest the viewer.
  float frontHot = 0.0;
  float occMid = 0.0;
  float occFront = 0.0;
  float centers = 0.0;
  float blur = 0.0;

  const vec2 C = vec2(0.0, -0.3); // Crank center.
  const float THROW = 0.065;
  const float ROD = 0.29;
  float angle = u_crank;
  vec2 pinDir = vec2(cos(angle), sin(angle));
  vec2 pin = C + THROW * pinDir;
  vec2 p = uv - C;

  /* ------------------------------ Crank (cutaway) ---------------------------- */
  back = max(back, stroke(length(p) - 0.175, px));
  // The counterweight sits opposite the pin and balances the pistons.
  float cw = max(length(p) - 0.165, dot(p, pinDir) + 0.03);
  back = max(back, stroke(cw, px) * (1.0 - 0.7 * u_rpm));
  back = max(back, stroke(length(p) - 0.03, px));
  back = max(back, stroke(length(p) - 0.012, px));
  backHot = max(backHot, stroke(length(uv - pin) - 0.014, px));
  blur = max(blur, solid(length(p) - 0.175, px) * u_rpm);

  float dBase = 1e5;  // Cylinder base bosses, merged into the crankcase below.
  float dTube = 1e5;  // Pushrod tubes.
  float dMan = 1e5;   // Intake manifolds.
  vec2 portEx[2];

  /* -------------------------------- Cylinders -------------------------------- */
  // Two cylinders, 30 degrees either side of vertical, sharing the one crank pin.
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    vec2 axis = vec2(sin(side * PI / 6.0), cos(side * PI / 6.0));
    vec2 normal = vec2(axis.y, -axis.x);
    float inward = -side; // Which way across the bore points into the V.
    float along = dot(pin - C, axis);
    float across = dot(pin - C, normal);
    float s = along + sqrt(ROD * ROD - across * across); // Slider crank: wrist pin height.
    vec2 wrist = C + axis * s;
    // The cylinder's own frame: x across the bore, y out along the axis from the crank.
    vec2 c = vec2(dot(p, normal), dot(p, axis));
    portEx[i] = C + axis * 0.44 - normal * inward * 0.1;

    // Where this cylinder is in its four-stroke cycle (0 to 4 pi, firing at 0).
    float ph = mod(angle - atan(axis.y, axis.x) + float(i) * 2.0 * PI, 4.0 * PI);
    float exLift = lobe(ph, 0.8 * PI, 2.1 * PI);
    float inLift = lobe(ph, 1.9 * PI, 3.2 * PI);

    // Barrel: the bore liner (cut away), the jacket, and tapered cooling fins that grow
    // longer toward the hot end, like a real air-cooled barrel.
    float inBarrel = step(0.215, c.y) * step(c.y, 0.405);
    body = max(body, stroke(abs(c.x) - 0.062, px) * inBarrel * 0.6);
    body = max(body, stroke(abs(c.x) - 0.074, px) * inBarrel);
    float k = clamp(floor((c.y - 0.236) / 0.021 + 0.5), 0.0, 7.0);
    float finEnd = 0.074 + mix(0.032, 0.054, k / 7.0);
    float fin = sdSegment(vec2(abs(c.x), c.y - 0.236 - k * 0.021), vec2(0.074, 0.0), vec2(finEnd, 0.0)) - 0.0035;
    float fins = stroke(fin, px);
    body = max(body, stroke(roundBox(c - vec2(0.0, 0.222), vec2(0.1, 0.009), 0.004), px));
    dBase = min(dBase, roundBox(c - vec2(0.0, 0.17), vec2(0.098, 0.05), 0.01));

    // Head: a finned casting with the combustion chamber, then the rocker cover on top.
    body = max(body, stroke(roundBox(c - vec2(0.0, 0.4525), vec2(0.095, 0.0475), 0.012), px));
    float k2 = clamp(floor((c.y - 0.417) / 0.021 + 0.5), 0.0, 3.0);
    float headFin = sdSegment(vec2(abs(c.x), c.y - 0.417 - k2 * 0.021), vec2(0.095, 0.0), vec2(0.142, 0.0)) - 0.0035;
    fins = max(fins, stroke(headFin, px));
    body = max(body, stroke(roundBox(c - vec2(0.0, 0.535), vec2(0.1, 0.03), 0.026), px));
    body = max(body, stroke(length(vec2(abs(c.x) - 0.078, c.y - 0.548)) - 0.006, px));
    // Spark plug at the outer corner of the head, angled out.
    vec2 plugBase = vec2(-inward * 0.1, 0.49);
    vec2 plugDir = normalize(vec2(-inward * 0.6, 0.8));
    float plug = sdSegment(c, plugBase, plugBase + plugDir * 0.02) - 0.011;
    plug = min(plug, sdSegment(c, plugBase + plugDir * 0.025, plugBase + plugDir * 0.062) - 0.0065);
    body = max(body, stroke(plug, px));
    fins *= 1.0 - solid(plug, px);
    body = max(body, fins);

    // Piston with three ring grooves, and its wrist pin.
    // The grooves are evenly spaced, but never closer than about four and a half pixels:
    // packed tighter, neighboring anti-aliased lines bleed into each other and the gaps
    // look uneven as the piston slides between pixels. On small screens, where three no
    // longer fit above the wrist pin, the lowest groove fades out instead of crowding it.
    float crown = s + 0.046;
    back = max(back, stroke(roundBox(c - vec2(0.0, s + 0.008), vec2(0.06, 0.038), 0.004), px));
    float ringGap = clamp(px * 4.5, 0.0085, 0.013);
    for (int r = 1; r <= 3; r++) {
      float fits = 1.0 - smoothstep(0.026, 0.03, float(r) * ringGap);
      back = max(back, stroke(c.y - crown + float(r) * ringGap, px) * step(abs(c.x), 0.056) * 0.7 * fits);
    }
    backHot = max(backHot, stroke(length(c - vec2(0.0, s)) - 0.011, px));

    // Connecting rod: an I-beam that tapers from the big end to the small end.
    vec2 rd = wrist - pin;
    float rl = length(rd);
    rd /= rl;
    vec2 rq = uv - pin;
    float t = dot(rq, rd);
    float w = mix(0.017, 0.009, clamp(t / rl, 0.0, 1.0));
    float beam = stroke(abs(dot(rq, vec2(-rd.y, rd.x))) - w, px) * step(0.03, t) * step(t, rl - 0.017);
    backHot = max(backHot, beam);
    backHot = max(backHot, stroke(length(rq) - 0.03, px));
    backHot = max(backHot, stroke(length(uv - wrist) - 0.017, px));

    // Combustion, in three beats:
    //  1. Spark: the plug tip crackles with jittering arcs just before top dead center.
    //  2. Flame front: a ragged fireball grows out from the plug and fills the chamber,
    //     white hot at the core with a bright orange leading edge.
    //  3. Power: the gas cools and dims as it expands and drives the piston down.
    vec2 sp = vec2(-inward * 0.026, 0.43);
    vec2 sq = c - sp;
    float sd = length(sq);
    float sparkOn = step(mod(ph + 0.2, 4.0 * PI), 0.3);
    if (sparkOn > 0.0 && sd < 0.03) {
      float flick = floor(u_time * 30.0);
      for (int a = 0; a < 3; a++) {
        float ra = hash(vec2(flick, float(a + i * 3))) * 2.0 * PI;
        float rl = 0.012 + 0.012 * hash(vec2(float(a), flick));
        vec2 mid = sp + vec2(cos(ra + 0.5), sin(ra + 0.5)) * rl * 0.5;
        float arc = min(sdSegment(c, sp, mid), sdSegment(c, mid, sp + vec2(cos(ra), sin(ra)) * rl));
        spark = max(spark, stroke(arc, px));
      }
      spark = max(spark, 1.0 - smoothstep(0.003, 0.007, sd));
    }
    bloom = max(bloom, exp(-sd / 0.012) * sparkOn * 0.6);

    // The chamber: the domed pocket cast into the head (a hemi head), plus whatever
    // space the piston has opened up in the bore below it.
    vec2 dq = (c - vec2(0.0, 0.405)) / vec2(0.06, 0.034);
    float dome = max((length(dq) - 1.0) * 0.034, 0.405 - c.y);
    back = max(back, stroke(dome, px) * step(0.405, c.y));
    float chamber = min(dome, roundBox(c - vec2(0.0, 0.5 * (crown + 0.408)), vec2(0.06, max(0.5 * (0.408 - crown), 0.001)), 0.003));
    float chamberIn = solid(chamber, px);
    float burning = step(ph, 1.8);
    float sa = atan(sq.y, sq.x);
    float wobble = 1.0 + 0.16 * sin(sa * 7.0 + ph * 9.0 + float(i)) + 0.09 * sin(sa * 13.0 - ph * 17.0);
    float R = smoothstep(0.0, 0.45, ph) * 0.15 * wobble * burning;
    float ball = solid(sd - R, px) * chamberIn;
    float burn = exp(-ph * 1.0);
    // Flicker: turbulent bands drifting through the burning gas.
    float turb = 0.82 + 0.18 * sin(c.x * 140.0 + c.y * 90.0 - ph * 30.0) * sin(c.y * 120.0 + ph * 22.0);
    flame = max(flame, ball * burn * turb);
    flameCore = max(flameCore, ball * exp(-sd / max(R * 0.6, 0.004)) * exp(-ph * 2.4));
    flameEdge = max(flameEdge, stroke(sd - R, px * 2.4) * chamberIn * (1.0 - smoothstep(0.3, 0.55, ph)) * burning);
    bloom = max(bloom, exp(-sd / 0.08) * exp(-ph * 3.0) * burning);

    // Exhaust: when the exhaust valve opens, a hot puff leaves through the header.
    puff[i] = smoothstep(0.8 * PI, 0.88 * PI, ph) * (1.0 - smoothstep(0.9 * PI, 1.55 * PI, ph));
    puffTravel[i] = clamp((ph - 0.8 * PI) / (0.75 * PI), 0.0, 1.0);

    // Valves: intake on the inboard side, exhaust outboard. Each has a mushroom head,
    // a stem, a coil spring that squeezes as it opens, and a rocker arm on a pivot.
    for (int v = 0; v < 2; v++) {
      float vs = v == 0 ? inward : -inward;
      float lift = v == 0 ? inLift : exLift;
      float vx = vs * 0.032;
      float seat = 0.41 - lift;
      float vd = sdSegment(c, vec2(vx - 0.02, seat), vec2(vx + 0.02, seat));
      vd = min(vd, sdSegment(c, vec2(vx - 0.02, seat), vec2(vx - 0.004, seat + 0.009)));
      vd = min(vd, sdSegment(c, vec2(vx + 0.02, seat), vec2(vx + 0.004, seat + 0.009)));
      vd = min(vd, sdSegment(c, vec2(vx, seat + 0.009), vec2(vx, 0.516 - lift)));
      float top = 0.502 - lift;
      for (int n = 0; n < 4; n++) {
        float y0 = mix(0.462, top, float(n) / 4.0);
        float y1 = mix(0.462, top, float(n + 1) / 4.0);
        float ym = 0.5 * (y0 + y1);
        vd = min(vd, sdSegment(c, vec2(vx - 0.013, y0), vec2(vx + 0.013, ym)));
        vd = min(vd, sdSegment(c, vec2(vx + 0.013, ym), vec2(vx - 0.013, y1)));
      }
      vd = min(vd, sdSegment(c, vec2(vx - 0.016, top), vec2(vx + 0.016, top)));
      vec2 pivot = vec2(vx + inward * 0.03, 0.53);
      vd = min(vd, sdSegment(c, vec2(vx, 0.518 - lift), pivot));
      vd = min(vd, sdSegment(c, pivot, pivot + vec2(inward * 0.028, 0.004 + lift * 0.9)));
      back = max(back, stroke(vd, px));
      back = max(back, stroke(length(c - pivot) - 0.005, px));
    }

    // Pushrod tube up the inboard side, and the intake manifold into the V.
    dTube = min(dTube, sdSegment(c, vec2(inward * 0.15, 0.265), vec2(inward * 0.09, 0.505)) - 0.011);
    dMan = min(dMan, sdSegment(uv, C + axis * 0.44 + normal * inward * 0.095, vec2(0.0, 0.16)) - 0.014);

    // Dashed center line along the cylinder axis, like a technical drawing.
    // The dashes are measured along the axis (c.y), so both cylinders match.
    centers = max(centers, stroke(c.x, px) * step(0.0, c.y) * step(c.y, 0.6) * dashes(c.y, px));
  }

  /* --------------------------------- Crankcase -------------------------------- */
  // One cast silhouette: the crank housing, gearbox lobe, oil sump, and cylinder bosses,
  // blended together with smooth unions so the joins look cast, not drawn.
  float dCase = length(p) - 0.245;
  dCase = smin(dCase, length(uv - C - vec2(0.36, -0.04)) - 0.16, 0.06);
  dCase = smin(dCase, roundBox(uv - C - vec2(0.12, -0.2), vec2(0.2, 0.05), 0.03), 0.05);
  dCase = smin(dCase, dBase, 0.04);
  body = max(body, stroke(dCase, px));
  for (int b = 0; b < 7; b++) {
    float ba = mix(-2.7, -0.6, float(b) / 6.0);
    body = max(body, stroke(length(p - 0.225 * vec2(cos(ba), sin(ba))) - 0.006, px));
  }
  for (int b = 0; b < 4; b++) {
    float ba = mix(-1.3, 0.9, float(b) / 3.0);
    body = max(body, stroke(length(uv - C - vec2(0.36, -0.04) - 0.14 * vec2(cos(ba), sin(ba))) - 0.006, px));
  }
  // Front engine mount lug.
  vec2 lug = uv - C - vec2(-0.27, -0.1);
  body = max(body, stroke(roundBox(lug, vec2(0.035, 0.022), 0.008), px));
  body = max(body, stroke(length(lug) - 0.009, px));

  /* ------------------------------ Mid: tubes, intake -------------------------- */
  mid = max(stroke(dTube, px), stroke(dMan, px));
  occMid = max(solid(dTube, px), solid(dMan, px));

  /* --------------------------- Front: covers and exhaust ---------------------- */
  // Cam cover: a teardrop at the bottom of the V, where the pushrod tubes meet.
  float dCam = smin(length(uv - vec2(0.0, -0.03)) - 0.05, length(uv - vec2(0.06, -0.1)) - 0.04, 0.04);
  // Air cleaner: the round cover over the carburetor, in the V.
  float dAir = length(uv - vec2(0.0, 0.165)) - 0.085;
  // Output sprocket, turning at half crank speed through the gearbox. u_crank wraps every
  // four-stroke cycle (two crank turns), so the 2:1 ratio makes the sprocket finish exactly
  // one full turn per cycle and the loop is seamless.
  vec2 S = C + vec2(0.44, -0.08);
  float sprAngle = angle * 0.5;
  float dSpr = gear(uv - S, 0.055, 15.0, sprAngle, 0.006);
  // Exhaust headers sweep down from each head into one muffler.
  // Each header is a short chain of segments; their union rounds the bends.
  vec2 f1 = portEx[0] + vec2(-0.05, -0.05);
  float dPipe = sdSegment(uv, portEx[0], f1);
  dPipe = min(dPipe, sdSegment(uv, f1, vec2(-0.315, -0.2)));
  dPipe = min(dPipe, sdSegment(uv, vec2(-0.315, -0.2), vec2(-0.3, -0.42)));
  dPipe = min(dPipe, sdSegment(uv, vec2(-0.3, -0.42), vec2(-0.2, -0.54)));
  dPipe = min(dPipe, sdSegment(uv, vec2(-0.2, -0.54), vec2(-0.05, -0.59)));
  dPipe = min(dPipe, sdSegment(uv, vec2(-0.05, -0.59), vec2(0.5, -0.585)));
  vec2 r1 = portEx[1] + vec2(0.05, -0.05);
  dPipe = min(dPipe, sdSegment(uv, portEx[1], r1));
  dPipe = min(dPipe, sdSegment(uv, r1, vec2(0.46, -0.1)));
  dPipe = min(dPipe, sdSegment(uv, vec2(0.46, -0.1), vec2(0.56, -0.22)));
  dPipe = min(dPipe, sdSegment(uv, vec2(0.56, -0.22), vec2(0.6, -0.36)));
  dPipe = min(dPipe, sdSegment(uv, vec2(0.6, -0.36), vec2(0.66, -0.52)));
  dPipe -= 0.017;
  float dMuffler = sdSegment(uv, vec2(0.45, -0.565), vec2(1.05, -0.5)) - 0.042;

  // Drive chain from the sprocket off to the rear wheel, links moving with the gearbox.
  // One 0.02 link per tooth: 15 links per sprocket turn, so the chain also lands back on
  // a whole link when the cycle wraps instead of jumping.
  float chainOff = sprAngle * (15.0 * 0.02 / (2.0 * PI));
  float chain = 0.0;
  for (int r = 0; r < 2; r++) {
    float y = S.y + (r == 0 ? 0.062 : -0.062);
    float dir = r == 0 ? 1.0 : -1.0;
    float run = step(S.x, uv.x);
    chain = max(chain, stroke(abs(uv.y - y) - 0.006, px) * run);
    vec2 link = vec2(fract((uv.x - dir * chainOff) / 0.02) * 0.02 - 0.01, uv.y - y);
    chain = max(chain, (1.0 - smoothstep(0.002, 0.0035, length(link))) * run);
  }
  chain = max(chain, stroke(abs(length(uv - S) - 0.062) - 0.006, px) * step(uv.x, S.x));

  front = max(front, stroke(dCam, px));
  front = max(front, stroke(dCam + 0.01, px) * 0.5);
  for (int b = 0; b < 3; b++) {
    vec2 bp = b == 0 ? vec2(-0.03, 0.0) : b == 1 ? vec2(0.03, -0.01) : vec2(0.07, -0.11);
    front = max(front, stroke(length(uv - bp) - 0.005, px));
  }
  front = max(front, stroke(dAir, px));
  front = max(front, stroke(dAir + 0.013, px) * 0.6);
  front = max(front, stroke(length(uv - vec2(0.0, 0.165)) - 0.01, px));
  for (int b = 0; b < 4; b++) {
    float ba = float(b) * PI * 0.5 + PI * 0.25;
    front = max(front, stroke(length(uv - vec2(0.0, 0.165) - 0.055 * vec2(cos(ba), sin(ba))) - 0.004, px));
  }
  front = max(front, stroke(dSpr, px));
  front = max(front, stroke(length(uv - S) - 0.02, px));
  front = max(front, stroke(sdSegment(uv, S, S + 0.04 * vec2(cos(sprAngle), sin(sprAngle))), px) * 0.7);
  float occSpr = solid(dSpr, px);
  frontHot = chain * (1.0 - occSpr);
  // The muffler sits in front of the pipes, and the pipes in front of everything else.
  float pipes = stroke(dPipe, px) * (1.0 - solid(dMuffler, px));
  front = max(front, pipes);
  // Flange bands where each header bolts to its head.
  for (int i = 0; i < 2; i++) {
    vec2 a = portEx[i];
    vec2 b = i == 0 ? f1 : r1;
    vec2 d = normalize(b - a);
    vec2 n = vec2(-d.y, d.x) * 0.024;
    for (int k = 0; k < 2; k++) {
      vec2 m = a + d * (0.018 + float(k) * 0.014);
      front = max(front, stroke(sdSegment(uv, m - n, m + n), px));
    }
  }
  front = max(front, stroke(dMuffler, px));
  for (int b = 0; b < 2; b++) {
    float bx = b == 0 ? 0.62 : 0.88;
    float by = mix(-0.565, -0.5, (bx - 0.45) / 0.6);
    front = max(front, stroke(sdSegment(uv, vec2(bx - 0.01, by - 0.04), vec2(bx + 0.01, by + 0.04)), px) * 0.6);
  }
  occFront = max(max(solid(dCam, px), solid(dAir, px)), max(max(occSpr, solid(dPipe, px)), solid(dMuffler, px)));
  float exhaust = 0.0;
  float inPipe = solid(dPipe, px) * (1.0 - solid(dMuffler, px));
  for (int i = 0; i < 2; i++) {
    vec2 bend = i == 0 ? vec2(-0.315, -0.2) : vec2(0.46, -0.1);
    vec2 elbow = i == 0 ? f1 : r1;
    vec2 at = puffTravel[i] < 0.3 ? mix(portEx[i], elbow, puffTravel[i] / 0.3) : mix(elbow, bend, (puffTravel[i] - 0.3) / 0.7);
    vec2 e = uv - at;
    exhaust = max(exhaust, exp(-dot(e, e) / 0.0025) * puff[i] * inPipe);
  }
  frontHot *= 1.0 - max(solid(dPipe, px), solid(dMuffler, px));

  // Dashed center lines through the crank, like a technical drawing.
  // Each line is dashed along its own length. (A single diagonal stripe pattern used to
  // be shared by every line, which made the dashes on the angled cylinder axes stretch
  // on one side and squash on the other.)
  centers = max(centers, stroke(uv.y - C.y, px) * step(abs(uv.x - C.x), 0.3) * dashes(uv.x - C.x, px));
  centers = max(centers, stroke(uv.x - C.x, px) * step(abs(uv.y - C.y), 0.3) * dashes(uv.y - C.y, px));

  /* --------------------------------- Compose --------------------------------- */
  float showBack = (1.0 - occMid) * (1.0 - occFront);
  float showMid = 1.0 - occFront;
  vec3 color = u_bg;
  color = mix(color, u_ink, grid * 0.08 * pres);
  color = mix(color, u_ink, occFront * 0.05 * pres); // Covers read as solid metal.
  color = mix(color, u_ink, blur * 0.06 * showBack * pres);
  color = mix(color, u_ink, centers * 0.3 * showBack * pres);
  color = mix(color, u_ink, back * 0.55 * showBack * pres);
  float hotPres = min(1.0, pres * 1.3);
  // Additive glow so the burn reads as light, not paint.
  color += u_accent * bloom * 0.35 * (1.0 - occFront) * hotPres;
  color = mix(color, u_accent, min(1.0, flame * 0.9) * showBack * hotPres);
  vec3 whiteHot = mix(u_accent, vec3(1.0, 0.96, 0.82), 0.75);
  color = mix(color, whiteHot, flameCore * showBack * hotPres);
  color = mix(color, u_accent, flameEdge * showBack * hotPres);
  color = mix(color, u_accent, backHot * showBack * hotPres);
  color = mix(color, u_ink, spark * showBack * hotPres);
  color = mix(color, u_ink, body * 0.85 * showBack * pres);
  color = mix(color, u_ink, mid * 0.85 * showMid * pres);
  color = mix(color, u_ink, front * 0.95 * pres);
  color = mix(color, u_accent, frontHot * 0.9 * hotPres);
  color = mix(color, u_accent, exhaust * 0.55 * hotPres);
  outColor = vec4(color, 1.0);
}`;

/* -------------------------------------------------------------------------- */
/*                                   Chrome                                   */
/* -------------------------------------------------------------------------- */

/**
 * A machined hex bolt with a nut threaded onto it, in polished chrome.
 *
 * The parts are signed distance fields: chamfered hex prisms for the head and nut, and a
 * shaft with a helical thread. Moving the cursor across the screen screws the nut along
 * the thread (it turns as it travels, so it stays in the thread), and a click spins it.
 * The metal reflects a procedural studio: hard edged softboxes for crisp highlights, and
 * a rim light that slowly cycles through colors. The washer sits on the head side of the
 * nut, and the thread has a true V profile.
 *
 * How it stays smooth and sharp: a bounding sphere lets rays that cannot hit the metal
 * skip the raymarch, and supersampling is adaptive: flat faces take one exact sample, while
 * the thread and rounded edges (where glints shimmer) take five, and outlines blend by
 * coverage. Lights have feathered edges, highlights roll off through a filmic
 * shoulder instead of clipping, and a tiny dither keeps the dark gradients from banding.
 */
const CHROME = `
const float PITCH = 0.06; // Thread pitch: how far the nut travels per full turn.

// Hexagonal prism lying in the XZ plane, extruded along Y. h.x is the inradius, h.y the
// half height. Adapted from Inigo Quilez's distance function reference.
float sdHex(vec3 p, vec2 h) {
  const vec3 k = vec3(-0.8660254, 0.5, 0.57735);
  vec3 q = abs(p.xzy);
  q.xy -= 2.0 * min(dot(k.xy, q.xy), 0.0) * k.xy;
  vec2 d = vec2(length(q.xy - vec2(clamp(q.x, -k.z * h.x, k.z * h.x), h.x)) * sign(q.y - h.x), q.z - h.y);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

// A hex with chamfered corners, made by intersecting it with a slightly larger sphere.
float chamferedHex(vec3 p, float inradius, float halfHeight) {
  return max(sdHex(p, vec2(inradius, halfHeight)), length(p) - inradius * 1.2);
}

// Nut position along the bolt, from the cursor's horizontal position. The matching
// rotation is worked out in scene(): one full turn for every PITCH of travel.
float nutY() {
  return mix(-0.55, 0.3, clamp(toUv(u_mouse).x * 0.7 + 0.5, 0.0, 1.0));
}

// The whole assembly as one distance field: how far point p is from the nearest metal.
// Pseudocode:
//   turn the world so the bolt is shown at a slowly turning three quarter angle
//   head    = chamfered hex + round bearing face
//   shaft   = cylinder whose radius dips in a V pattern that winds around (the thread)
//   nut     = chamfered hex minus a bore, turned to match its height on the thread
//   washer  = a thin rounded ring just above the nut
//   return the nearest of them (min)
float scene(vec3 p) {
  // Present the assembly at a three quarter angle with a slow turn.
  p.xz = rot(0.5 + u_time * 0.12) * p.xz;
  p.xy = rot(0.32) * p.xy;

  // Bolt head: a chamfered hex with a round bearing face underneath, like a real flange.
  vec3 hp = p - vec3(0.0, 0.78, 0.0);
  float head = chamferedHex(hp, 0.38, 0.13);
  float bearing = max(length(hp.xz) - 0.36, abs(hp.y + 0.14) - 0.014);
  head = min(head, bearing);

  // Shaft with a V profile thread (a rounded triangle wave, not a sine), so the crests
  // read sharp and the roots read deep, the way rolled threads look.
  float theta = atan(p.z, p.x);
  float threaded = smoothstep(0.52, 0.44, p.y);
  float f = fract(p.y / PITCH + theta / (2.0 * PI));
  float vee = abs(f - 0.5) * 2.0;           // 0 at the root, 1 at the crest.
  vee = smoothstep(0.0, 1.0, vee) * 0.85 + vee * 0.15; // Soften crest and root a touch.
  float r = 0.2 - 0.024 * (1.0 - vee) * threaded;
  float shaft = max(length(p.xz) - r, abs(p.y + 0.18) - 0.85);
  // Chamfer the tip with a cone so the end of the bolt reads as machined.
  shaft = max(shaft, (length(p.xz) - (p.y + 1.03) * 1.2 - 0.13) * 0.7);
  float bolt = min(head, shaft);

  // The nut: a chamfered hex with a bore, turned to match its height on the thread.
  float y = nutY();
  vec3 np = p - vec3(0.0, y, 0.0);
  np.xz = rot(y * 2.0 * PI / PITCH + u_pulse * 6.0) * np.xz;
  float nut = max(chamferedHex(np, 0.34, 0.15), -(length(np.xz) - 0.205));
  // A flat washer on the head side of the nut, where it belongs: it goes on the bolt
  // first, then the nut clamps it. Its edges are rounded like a stamped washer.
  vec3 wp = p - vec3(0.0, y + 0.172, 0.0);
  vec2 wq = vec2(abs(length(wp.xz) - 0.3) - 0.085, abs(wp.y) - 0.02);
  float washer = min(max(wq.x, wq.y), 0.0) + length(max(wq + 0.008, 0.0)) - 0.008;
  return min(min(bolt, nut), washer);
}

// Surface direction at p, from how the distance changes in four nearby sample points
// (the tetrahedron trick: four samples instead of six).
vec3 normalAt(vec3 p, float t) {
  // The sample offset grows with distance so the normal is averaged over about a pixel.
  // Too small an offset picks up the thread's tiny kinks and sparkles at the edges.
  vec2 e = vec2(1.0, -1.0) * max(0.0012, t * 0.00045);
  return normalize(e.xyy * scene(p + e.xyy) + e.yyx * scene(p + e.yyx) + e.yxy * scene(p + e.yxy) + e.xxx * scene(p + e.xxx));
}

// Cheap ambient occlusion: a few samples along the normal darken thread roots and the
// seams where the nut, washer and head meet the shaft.
float occlusion(vec3 p, vec3 n) {
  float o = 0.0;
  float w = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.025 * float(i);
    o += w * (h - scene(p + n * h));
    w *= 0.6;
  }
  return clamp(1.0 - o * 5.0, 0.0, 1.0);
}

// The rim light's color drifts slowly around the color wheel.
vec3 rimColor() {
  return 0.55 + 0.45 * cos(2.0 * PI * (u_time * 0.035 + vec3(0.0, 0.33, 0.67)));
}

// The studio the metal reflects. Flat faces of a hex reflect a whole region of this, so
// every element is graded (never one flat color): that is what makes faces read as
// polished metal instead of painted plastic. Every light has a soft, rolled off edge.
// A hard edge looks crisp on a flat face, but on the curved thread it turns into a
// shimmer of on/off pixels, which reads as grain.
vec3 environment(vec3 d) {
  // Dark studio walls: a vertical gradient with a soft bright horizon band.
  float y = d.y;
  vec3 color = mix(u_bg * 0.6, u_ink * 0.2, smoothstep(-0.5, 0.9, y));
  color += u_ink * 0.24 * exp(-abs(y - 0.05) * 10.0);
  // A huge, dim fill card on the right, so the dark faces still show a smooth gradient
  // (real chrome is never a flat black void: it always mirrors something).
  color += u_ink * 0.2 * smoothstep(-0.3, 0.9, d.x) * smoothstep(-0.7, 0.5, y);
  // A wide diffuser beside the camera, like a product photographer's. Faces that turn
  // toward the viewer mirror it as a soft gradient instead of a black void.
  color += u_ink * 0.3 * pow(max(dot(d, normalize(vec3(0.6, -0.15, -0.8))), 0.0), 8.0);
  // Overhead softbox: a rounded rectangle with a feathered edge, hottest at its center.
  float topBox = smoothstep(0.5, 0.64, y) * smoothstep(0.66, 0.48, abs(d.x));
  color += u_ink * topBox * (1.0 + 1.1 * smoothstep(0.62, 0.97, y));
  // Tall strip light on the left, graded top to bottom with a feathered edge.
  float leftStrip = smoothstep(-0.62, -0.78, d.x) * smoothstep(0.6, 0.4, abs(y - 0.1));
  color += u_ink * leftStrip * (0.55 + 0.8 * smoothstep(-0.4, 0.6, y));
  // Key light: a small hot spot with a wide soft halo. The halo is what reads as gloss.
  float key = max(dot(d, normalize(vec3(0.45, 0.65, -0.6))), 0.0);
  color += u_ink * (pow(key, 300.0) * 3.0 + pow(key, 20.0) * 0.45);
  // Floor: a faint graded reflection.
  color += u_ink * 0.07 * smoothstep(-0.2, -0.9, y);
  return color;
}

// Filmic shoulder: values below 0.75 pass through untouched, brighter ones roll smoothly
// toward 1 instead of clipping. The slope is continuous at the knee, so there is no band
// where the curve bends, and highlights glow instead of flattening into white patches.
vec3 shoulder(vec3 c) {
  const float knee = 0.75;
  vec3 over = max(c - knee, 0.0);
  return min(c, vec3(knee)) + (1.0 - knee) * (1.0 - exp(-over / (1.0 - knee)));
}

// Where a ray enters and leaves a sphere at the origin, or (-1, -1) if it misses.
// The whole assembly fits inside one, so rays that miss it skip the raymarch entirely.
vec2 sphereSpan(vec3 ro, vec3 rd, float radius) {
  float b = dot(ro, rd);
  float h = b * b - dot(ro, ro) + radius * radius;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

// The color of the metal where a ray hits it, given the surface normal there.
// Pseudocode: fresnel (edges reflect more) -> reflect -> look up the studio (nudged by
// position so faces get gradients) -> add the color cycling rim kicker and the click
// flash -> darken creases with ambient occlusion -> soft highlight shoulder.
vec3 shadeMetal(vec3 p, vec3 n, vec3 rd, float ao) {
  float nv = clamp(dot(n, -rd), 0.0, 1.0);
  float fresnel = pow(1.0 - nv, 4.0) * 0.85;
  vec3 r = reflect(rd, n);
  // Near-field trick: a flat mirror face reflecting lights at infinity shows one flat
  // color. Offsetting the lookup by the surface position makes the studio lights behave
  // as if they were close, so each face picks up a gradient like a real product shot.
  vec3 lookup = normalize(r + p * 0.42);
  vec3 metal = environment(lookup) * (0.66 + 0.34 * fresnel);
  // The colored rim light catches only grazing edges facing it, like a real kicker light.
  float kicker = smoothstep(0.4, 0.95, lookup.x) * fresnel;
  metal += rimColor() * kicker * 1.4;
  metal += rimColor() * u_pulse * 0.25 * fresnel; // Clicks flash the edges.
  metal *= 0.35 + 0.65 * ao;
  return shoulder(metal);
}

// Pseudocode for one pixel of the Chrome scene:
//   cast a ray from the camera through this pixel
//   it misses the bounding sphere? -> background (no raymarch at all)
//   raymarch inside the sphere, remembering how close the ray came to the metal
//   hit -> shade it (one sample)
//   how fast does the surface normal change between this pixel and its neighbors?
//   (the GPU computes neighbors together, so fwidth() gives that for free)
//   fast (the thread, rounded edges) -> add four more rays spread inside the pixel and
//     average all five: smooth glints instead of shimmer
//   slow (flat hex faces) -> one sample is already exact, so skip the extra work
//   a near miss (the outline) -> blend the metal in by how much of the pixel it covers
//   add a whisper of dither so dark gradients never band, then blend by presence()
void main() {
  float pres = presence();
  vec2 uv = toUv(gl_FragCoord.xy) - focus();
  vec3 ro = vec3(0.0, 0.1, -5.4);
  vec3 rd = normalize(vec3(uv, 1.75));
  // Angular size of one pixel, used to tell a near miss (an edge) from empty space.
  float pixel = 1.6 / (u_res.y * 1.75);

  vec3 color = u_bg;
  vec3 normal = vec3(0.0); // Stays zero on a miss, so edges register as a big change.
  vec2 span = sphereSpan(ro, rd, 1.15);
  float hitT = -1.0;
  float bestRatio = 1e3;
  float bestT = 0.0;
  float ao = 1.0;
  if (span.y > 0.0) {
    float t = max(span.x, 0.0);
    bestT = t;
    for (int i = 0; i < 128; i++) {
      float d = scene(ro + rd * t);
      float ratio = d / (pixel * t);
      if (ratio < bestRatio) { bestRatio = ratio; bestT = t; }
      if (d < 0.0004 * (1.0 + t)) { hitT = t; break; }
      t += d * 0.75; // Shorter steps: the thread makes the distance field inexact.
      if (t > span.y) break;
    }
    if (hitT > 0.0) {
      // Two exact steps land the point right on the surface, so normals stay smooth.
      hitT += scene(ro + rd * hitT);
      hitT += scene(ro + rd * hitT);
      vec3 p = ro + rd * hitT;
      normal = normalAt(p, hitT);
      ao = occlusion(p, normal);
      color = shadeMetal(p, normal, rd, ao);
    }
  }

  // Called outside every branch, as derivatives require. Large on the thread and rounded
  // edges, near zero across a flat face.
  float wobble = length(fwidth(normal));
  if (hitT > 0.0 && wobble > 0.12) {
    // Rotated grid offsets, in pixels: four samples, no two in a row or column.
    vec2 offsets[4] = vec2[4](vec2(0.125, 0.375), vec2(-0.375, 0.125), vec2(-0.125, -0.375), vec2(0.375, -0.125));
    // Within one pixel the surface is all but flat, so instead of marching each extra
    // ray, intersect it with the tangent plane at the center hit (a few multiplies) and
    // read the true normal there. Only the normal changes fast on the thread, and that
    // is exactly what gets sampled.
    vec3 p = ro + rd * hitT;
    vec3 sum = color;
    for (int s = 0; s < 4; s++) {
      vec3 srd = normalize(vec3(toUv(gl_FragCoord.xy + offsets[s]) - focus(), 1.75));
      float facing = dot(srd, normal);
      // A ray almost parallel to the plane has no stable intersection: reuse the center.
      if (facing > -0.05) { sum += color; continue; }
      float st = dot(p - ro, normal) / facing;
      vec3 sp = ro + srd * st;
      sum += shadeMetal(sp, normalAt(sp, st), srd, ao);
    }
    color = sum * 0.2;
  } else if (hitT < 0.0 && bestRatio < 1.0) {
    // Silhouette: the ray just missed. Shade the closest point it passed and blend it in
    // by how much of the pixel the metal would cover (solid at the surface, nothing one
    // pixel away). Far cheaper than extra rays, and just as smooth on an outline.
    vec3 p = ro + rd * bestT;
    vec3 n = normalAt(p, bestT);
    color = mix(u_bg, shadeMetal(p, n, rd, occlusion(p, n)), 1.0 - smoothstep(0.0, 1.0, bestRatio));
  }
  // Dither by a fraction of one 8-bit step. Smooth dark gradients otherwise show bands,
  // which read as grain on a near black background.
  color += (hash(gl_FragCoord.xy + fract(u_time) * 61.0) - 0.5) / 255.0;
  outColor = vec4(mix(u_bg, color, pres), 1.0);
}`;

/** Complete fragment shader source for each scene. */
export const FRAGMENT_SHADERS: Record<SceneId, string> = {
  breach: COMMON + BREACH,
  glyph: COMMON + GLYPH,
  drivetrain: COMMON + DRIVETRAIN,
  chrome: COMMON + CHROME,
};
