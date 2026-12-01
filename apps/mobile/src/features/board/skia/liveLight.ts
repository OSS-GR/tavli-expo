/**
 * Live light for a 3D board (a test: no screen uses it yet).
 *
 * The board is rendered in Blender as material maps with no light in them
 * (`packages/themes/tools/carved-walnut/bake_maps.py`):
 *
 * - `albedo`: the base color (sRGB), alpha = the board's cover.
 * - `surface`: R, G the normal's x and y (top-down, y up the screen, as
 *   n * 0.5 + 0.5), B the height (0 to `HEIGHT_MAX` pt).
 * - `extra`: R ambient occlusion, G metallic, B specular level (0.5 = plain).
 *
 * This shader lights them every frame: a warm ambient (times the occlusion),
 * Lambert diffuse, a Blinn-Phong highlight (colored and strong on brass),
 * and the frame's shadow on the fields, found by a short march over the
 * height map toward the light. All the math runs in linear light.
 *
 * Cost per pixel: 3 map reads, then 1 height read per march step
 * (`SHADOW_STEPS`), so 3 + SHADOW_STEPS reads in all.
 */
import type { SkImage, SkRuntimeEffect, SkShader, Skia } from '@shopify/react-native-skia';

/** Skia's API object (the app's `Skia`, or `getSkiaExports().Skia` headless). */
export type SkiaApi = typeof Skia;

/** The map's height at 1.0, in pt (the tallest brass is 15.2 pt). */
export const HEIGHT_MAX = 16;
/** Height reads per pixel for the shadow. */
export const SHADOW_STEPS = 12;

export const LIVE_LIGHT_SKSL = `
uniform shader albedo;
uniform shader surface;
uniform shader extra;
// Map pixels per board pt (3 for the @3x maps).
uniform float mapScale;
// To the light, in board space: x right, y down, z up. Unit length.
uniform float3 toLight;
// The light's radiance on a surface that faces it (already / pi), linear.
uniform float3 lightColor;
// The room's light from all sides, linear.
uniform float3 ambient;
// tan of half the light's angle: the shadow's soft edge.
uniform float softness;
// Brass glows a little, as in Blender (its emission).
uniform float glow;
// How much of the room the wood's finish mirrors.
uniform float sheen;
// 0 turns the shadow march off.
uniform float shadows;

const float HEIGHT_MAX = ${HEIGHT_MAX}.0;
const int STEPS = ${SHADOW_STEPS};

float3 toLinear(float3 c) { return pow(c, float3(2.2)); }
float3 toSrgb(float3 c) { return pow(clamp(c, 0.0, 1.0), float3(1.0 / 2.2)); }

float heightAt(float2 pt) {
  return surface.eval(pt * mapScale).b * HEIGHT_MAX;
}

float shadowAt(float2 pt, float h0) {
  float2 across = toLight.xy;
  float run = length(across);
  if (run < 0.001) return 1.0;
  float2 dir = across / run;
  float slope = toLight.z / run;
  // Past this distance the ray is above the tallest part.
  float reach = clamp((HEIGHT_MAX - h0) / max(slope, 0.05), 0.0, 48.0);
  float lit = 1.0;
  for (int i = 1; i <= STEPS; i++) {
    float d = reach * float(i) / float(STEPS);
    float ray = h0 + d * slope;
    float h = heightAt(pt + dir * d);
    // How far the ray clears the surface, against the soft edge's width there.
    float clear = (ray - h) / max(d * softness, 0.35);
    lit = min(lit, clamp(0.5 + 0.5 * clear, 0.0, 1.0));
  }
  return lit;
}

half4 main(float2 pt) {
  float2 px = pt * mapScale;
  half4 a = albedo.eval(px);
  if (a.a < 0.004) return half4(0.0);
  float3 base = toLinear(float3(a.rgb) / float(a.a));
  float3 s = float3(surface.eval(px).rgb);
  float3 e = float3(extra.eval(px).rgb);
  float ao = e.r;
  float metal = e.g;
  // Blender's specular level: 0.5 is plain (4 percent), the frame has less.
  float specLevel = e.b * 2.0;
  // Brass is 0.3 rough, the dark screws and the wood about 0.45.
  float rough = (metal > 0.3 && metal < 0.8) ? 0.3 : 0.45;

  // The map's normal has y up the screen; board space has y down.
  float2 nxy = s.rg * 2.0 - 1.0;
  float3 n = normalize(float3(nxy.x, -nxy.y, sqrt(max(1.0 - dot(nxy, nxy), 0.0))));
  float3 l = toLight;
  float ndl = max(dot(n, l), 0.0);
  float lit = ndl;
  if (shadows > 0.5 && ndl > 0.0) {
    lit *= shadowAt(pt, s.b * HEIGHT_MAX);
  }

  // The camera looks straight down.
  float3 h = normalize(l + float3(0.0, 0.0, 1.0));
  float shine = clamp(2.0 / (rough * rough * rough * rough) - 2.0, 4.0, 512.0);
  float norm = (shine + 8.0) / 25.13;
  float3 f0 = mix(float3(0.04 * specLevel), base, metal);
  float3 spec = f0 * norm * pow(max(dot(n, h), 0.0), shine);

  float3 diffuse = base * (1.0 - metal);
  float3 color = (diffuse + spec) * lightColor * lit;
  color += base * ambient * ao;
  // Wood's finish (Blender's specular and coat) mirrors the grey room a
  // little; without it the wood looks too orange.
  color += sheen * specLevel * (1.0 - metal) * ambient * ao;
  // Only the bright brass glows (the screws are metallic 1.0, no glow).
  float brass = step(0.3, metal) * step(metal, 0.8);
  color += base * glow * brass * ao;
  return half4(half3(toSrgb(color)) * a.a, a.a);
}
`;

export interface LiveLight {
  /** To the light, board space: x right, y down, z up. Need not be unit length. */
  readonly toLight: readonly [number, number, number];
  /** Linear light color, times its strength (Blender's sun energy). */
  readonly color: readonly [number, number, number];
  readonly strength: number;
  /** Linear room light color, times its strength. */
  readonly ambient: readonly [number, number, number];
  /** The light's angle in degrees (Blender's sun angle): the soft shadow edge. */
  readonly angle: number;
  readonly glow: number;
  /** How much of the room light the wood's finish mirrors. */
  readonly sheen: number;
  readonly shadows: boolean;
}

/** The light of build_board.py: a sun from the top left, 42 degrees up. */
export const BAKED_LIGHT: LiveLight = {
  // Blender's (-0.55, 0.6, 0.75) with y flipped to point down the screen.
  toLight: [-0.55, -0.6, 0.75],
  color: [1.0, 0.92, 0.8],
  strength: 2.6,
  ambient: [0.42 * 0.95, 0.36 * 0.95, 0.3 * 0.95],
  angle: 12,
  glow: 0.35,
  sheen: 0.05,
  shadows: true,
};

/** A light at `azimuth` degrees (0 = from the right, 90 = from the bottom) and `elevation` degrees up. */
export function lightFrom(azimuth: number, elevation: number, base: LiveLight = BAKED_LIGHT) {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  const toLight: [number, number, number] = [
    Math.cos(el) * Math.cos(az),
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
  ];
  return { ...base, toLight };
}

/** The shader's uniforms, in the order the SkSL declares them. */
export function liveLightUniforms(light: LiveLight, mapScale: number): number[] {
  const [x, y, z] = light.toLight;
  const len = Math.hypot(x, y, z) || 1;
  const k = light.strength / Math.PI;
  return [
    mapScale,
    x / len,
    y / len,
    z / len,
    light.color[0] * k,
    light.color[1] * k,
    light.color[2] * k,
    ...light.ambient,
    Math.tan(((light.angle / 2) * Math.PI) / 180),
    light.glow,
    light.sheen,
    light.shadows ? 1 : 0,
  ];
}

/** Compiles the shader. Throws with Skia's error text when it does not compile. */
export function makeLiveLightEffect(skia: SkiaApi): SkRuntimeEffect {
  const effect = skia.RuntimeEffect.Make(LIVE_LIGHT_SKSL);
  if (effect === null) {
    // Skia logs the compile error (with its line) to the console.
    throw new Error('liveLight: the SkSL did not compile (see the console)');
  }
  return effect;
}

export interface LiveLightMaps {
  readonly albedo: SkImage;
  readonly surface: SkImage;
  readonly extra: SkImage;
}

/**
 * The lit board as a shader in board pt (draw it over a rect of the board's
 * size). `mapScale` is map pixels per pt.
 */
export function makeLiveLightShader(
  skia: SkiaApi,
  effect: SkRuntimeEffect,
  maps: LiveLightMaps,
  light: LiveLight,
  mapScale: number,
): SkShader {
  const child = (image: SkImage) =>
    image.makeShaderOptions(
      // TileMode.Clamp, FilterMode.Linear, MipmapMode.None (numbers, so this
      // file needs no Skia value import and stays pure).
      0,
      0,
      1,
      0,
    );
  return effect.makeShaderWithChildren(liveLightUniforms(light, mapScale), [
    child(maps.albedo),
    child(maps.surface),
    child(maps.extra),
  ]);
}
