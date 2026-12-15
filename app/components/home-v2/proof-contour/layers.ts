// «Контур» is gone (owner, 05.10: «клієнту точно цього не треба знати» — the measured / approximate split): the copper
// outline stays on the scheme's layers, one solid line
export type Layer = 'frame' | 'load' | 'wind';

export const LAYER_ORDER: readonly Layer[] = ['frame', 'load', 'wind'];
export const LAYERS: Record<Layer, { button: string; seam: string; nominative: string; genitive: string }> = {
  frame: { button: 'Каркас', seam: 'Схема', nominative: 'схема', genitive: 'схеми' },
  // Two loads, each its own layer and its own colour (owner review, 04.10: «розумно кольорів, наприклад вітер»)
  load: { button: 'Сніг', seam: 'Схема', nominative: 'схема', genitive: 'схеми' },
  wind: { button: 'Вітер', seam: 'Схема', nominative: 'схема', genitive: 'схеми' },
};

/** A data attribute that is there or is not: the CSS and the e2e read its presence, never a value */
export const dataFlag = (on: unknown) => (on ? '' : undefined);

export function stampFit(none: boolean, short: boolean) {
  if (none) return 'none';
  return short ? 'short' : undefined;
}

/** The link of a load's chain lit on the scheme: the word pointed at, else the word pressed. «Каркас» has no chain */
export function litStep(layer: Layer, peek: number | null, on: number | null) {
  return layer === 'frame' ? undefined : (peek ?? on ?? undefined);
}

// What the slider says instead of a per cent: which side is which, and roughly how much of each shows
export function valueText(value: number, layer: Layer) {
  const right = LAYERS[layer];
  if (value >= 100) return 'Лише фото';
  if (value <= 0) return `Лише ${right.nominative}`;
  let share = 'порівну';
  if (value >= 80) share = 'здебільшого фото';
  else if (value > 55) share = 'більше фото';
  else if (value <= 20) share = `здебільшого ${right.nominative}`;
  else if (value < 45) share = `більше ${right.genitive}`;
  return `Фото ліворуч, ${right.nominative} праворуч: ${share}`;
}
