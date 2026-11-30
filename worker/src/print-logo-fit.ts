// HOW A LOGO IS FITTED TO A PAGE. Pure arithmetic, no drawing, so every awkward shape can be tested without a PDF.
//  - The part that matters is the logo's crop box (blank margins are left out), so the shape is judged on THAT, not on the file.
//  - The logo is fitted INSIDE a box by its shape (a banner, a wide logo, a square mark and a tall one each get their own box), keeping its proportions exactly.
//  - It is never drawn bigger than MIN_DPI allows: a small logo prints small and crisp rather than large and blurred.
export type LogoShape = "banner" | "wide" | "mark" | "tall";
export interface FitBox { w: number; h: number }
export type FitBoxes = Record<LogoShape, FitBox>;
export interface FitInput { width: number; height: number; crop: { x: number; y: number; width: number; height: number } | null }
export interface Fitted { shape: LogoShape; w: number; h: number; pointsPerPixel: number; crop: { x: number; y: number; width: number; height: number } }

export const MIN_DPI = 200;                      // the least resolution a logo may be drawn at
export const MAX_POINTS_PER_PIXEL = 72 / MIN_DPI;

export function logoShape(aspect: number): LogoShape { return aspect >= 3.2 ? "banner" : aspect >= 1.5 ? "wide" : aspect >= 0.7 ? "mark" : "tall"; }

export function fitLogo(logo: FitInput, boxes: FitBoxes): Fitted {
  const c = logo.crop ?? { x: 0, y: 0, width: logo.width, height: logo.height };
  const shape = logoShape(c.width / c.height);
  const box = boxes[shape];
  const s = Math.min(box.w / c.width, box.h / c.height, MAX_POINTS_PER_PIXEL);
  return { shape, w: c.width * s, h: c.height * s, pointsPerPixel: s, crop: c };
}
