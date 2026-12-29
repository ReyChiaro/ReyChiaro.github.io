/**
 * Curated Polaroid paper stock presets & aspect ratio presets.
 * Colors adapt automatically between Light (pure white paper) and Dark (near-black charcoal)
 * via CSS custom properties defined in `src/styles/global.css`.
 */

export const POLAROID_ASPECT_PRESETS = {
  square: { ratio: 1, label: 'Square (1:1)', widthPx: 168 },
  portrait: { ratio: 0.75, label: 'Portrait (3:4)', widthPx: 154 },
  tall: { ratio: 0.667, label: '35mm Vertical (2:3)', widthPx: 146 },
  landscape: { ratio: 1.333, label: 'Landscape (4:3)', widthPx: 184 },
  wide: { ratio: 1.5, label: 'Wide (3:2)', widthPx: 196 },
  cinema: { ratio: 1.778, label: 'Cinema (16:9)', widthPx: 206 },
} as const;

export type PolaroidAspectPreset = keyof typeof POLAROID_ASPECT_PRESETS;

export const POLAROID_FRAME_PRESETS = [
  'classic',
  'cream',
  'mist',
  'sage',
  'blush',
  'dawn',
  'twilight',
  'charcoal',
] as const;

export type PolaroidFramePreset = (typeof POLAROID_FRAME_PRESETS)[number];

export function resolveAspectRatio(
  aspect?: string,
  explicitRatio?: number,
): number {
  if (aspect && aspect in POLAROID_ASPECT_PRESETS) {
    return POLAROID_ASPECT_PRESETS[aspect as PolaroidAspectPreset].ratio;
  }
  return explicitRatio ?? 1.333;
}

export function resolvePolaroidWidthPx(aspect?: string, ratio = 1.333): number {
  if (aspect && aspect in POLAROID_ASPECT_PRESETS) {
    return POLAROID_ASPECT_PRESETS[aspect as PolaroidAspectPreset].widthPx;
  }
  if (ratio >= 1.65) return 206;
  if (ratio >= 1.42) return 196;
  if (ratio >= 1.15) return 184;
  if (ratio >= 0.9) return 168;
  if (ratio >= 0.7) return 154;
  return 146;
}

export function isPresetFrame(frame?: string): frame is PolaroidFramePreset {
  return Boolean(frame && (POLAROID_FRAME_PRESETS as readonly string[]).includes(frame));
}
