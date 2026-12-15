import { NBSP } from '../../../lib/configurator/deriveSummary';
import { formatNumber } from '../../../lib/configurator/formatNumber';

/**
 * Numbers are shown with the Ukrainian decimal comma so the readout above a field and the value
 * inside it never disagree — a native `type="number"` localises its own display, which is how
 * "7.5 м" ended up sitting over a box reading "7,5".
 */
export function formatMetres(value: number): string {
  return formatNumber(value, 2);
}

/** Accepts either decimal separator, since the field now displays a comma but keyboards and
 *  pasted values commonly supply a dot. Returns null for anything not yet a number — including
 *  an empty field and a lone "-", both of which are legitimate mid-typing states. */
export function parseMetres(raw: string): number | null {
  const normalised = raw.replace(',', '.').trim();
  if (normalised === '' || normalised === '-' || normalised === '.') return null;
  const parsed = Number(normalised);
  return Number.isFinite(parsed) ? parsed : null;
}

/** What the field says after a typed value had to be changed on blur — it used to be clamped in silence (04.10) */
export function clampNote(parsed: number | null, min: number, max: number, kept: number, step: number): string | null {
  if (parsed === null) return `Потрібне число в метрах — залишено ${formatMetres(kept)}${NBSP}м.`;
  // the configurator holds the common sizes; a larger hangar is still welcome, said in the request (owner, 08.10)
  if (parsed > max) return `У конфігураторі — до ${formatMetres(max)}${NBSP}м. Більший розмір вкажіть у заявці.`;
  // …and the smallest the same way (10.10, audit F26): «Найменше можливе значення» read as «smaller is not built»
  if (parsed < min) return `У конфігураторі — від ${formatMetres(min)}${NBSP}м.`;
  // …and a value between the steps, which was rounded in silence: «6,7» became 6,5 м with no word (07.10)
  if (Math.abs(parsed - kept) > 1e-9) return `Округлено до ${formatMetres(kept)}${NBSP}м: крок ${formatMetres(step)}${NBSP}м.`;
  return null;
}
