import { useState, type CSSProperties, type ReactNode } from 'react';
import { NBSP } from '../../../lib/configurator/deriveSummary';
import { clampNote, formatMetres, parseMetres } from './dimensionInput';

/**
 * A dimension entry: slider plus a typed value.
 *
 * The typed field is `type="text"` with `inputMode="decimal"`, not `type="number"`, and it keeps a
 * local draft while focused. Both choices fix the same reported bug: the field used to clamp on
 * every keystroke, so clearing it produced `Number('') === 0`, which clamped to the minimum and
 * overwrote the entry — typing "37" into a field with a minimum of 10 was impossible, because the
 * intermediate "3" was rewritten to "10" before the "7" arrived.
 *
 * Now a partially-typed value is simply held: it is committed the moment it becomes legal, and
 * clamped once on blur. Nothing rewrites the box while the caret is in it.
 */
export function NumericField({
  inputId,
  label,
  value,
  min,
  max,
  step,
  hint,
  children,
  clamp,
  onCommit,
}: Readonly<{
  inputId: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Shown under the field; without one, the range is written for screen readers only */
  hint?: string;
  /** Under the field: the ridge's way back to the span rule */
  children?: ReactNode;
  clamp: (value: number) => number;
  onCommit: (value: number) => void;
}>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function handleTyped(raw: string) {
    setDraft(raw);
    setNote(null);
    const parsed = parseMetres(raw);
    // Commit live only once the entry is already within range, so the preview keeps up with
    // typing without the field ever being rewritten underneath the caret.
    if (parsed !== null && parsed >= min && parsed <= max) onCommit(clamp(parsed));
  }

  function handleBlur() {
    // A field entered and left without typing commits nothing: the click alone made the example's sizes the visitor's
    // answer (07.10, audit). What they type counts, even when it is the example's own number.
    if (draft === null) return;
    const parsed = parseMetres(draft);
    // An abandoned or nonsensical entry falls back to the last good value rather than to the
    // minimum — clearing the field and clicking away should not silently reset the object.
    const committed = parsed === null ? value : clamp(parsed);
    setNote(clampNote(parsed, min, max, committed, step));
    // nonsense or an emptied field keeps the last good value and answers nothing
    if (parsed !== null) onCommit(committed);
    setDraft(null);
  }

  const hintId = `${inputId}-hint`;
  const noteTextId = `${inputId}-note-text`;
  const stepNote = step < 1 ? `, крок ${formatMetres(step)}${NBSP}м` : '';
  const range = `Від ${formatMetres(min)} до ${formatMetres(max)}${NBSP}м${stepNote}.`;
  return (
    <div className="hc-field">
      {/* The value once, in its field, with its metre beside it (10.10, audit F114): «24 м» over a field reading «24» showed
          the four sizes as eight numbers */}
      <div className="hc-field-head">
        <label htmlFor={inputId}>{label}</label>
      </div>
      <div className="hc-field-controls">
        {/* Named by the label alone, with its value in metres: it was «Ширина, слайдер» and a bare «10.600000381469727» */}
        <input
          type="range"
          // how far along the track the value is: the drawn part of the track (configurator-controls.css)
          style={{ '--fill': `${((value - min) / Math.max(max - min, 1e-9)) * 100}%` } as CSSProperties}
          aria-label={label}
          aria-valuetext={`${formatMetres(value)} м`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => {
            setNote(null);
            onCommit(clamp(Number(event.target.value)));
          }}
        />
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={note ? `${hintId} ${noteTextId}` : hintId}
          value={draft ?? formatMetres(value)}
          onChange={(event) => handleTyped(event.target.value)}
          onBlur={handleBlur}
        />
        {/* in the field, after the value: laid over the field's right end (configurator-controls.css) */}
        <span className="hc-field-unit" aria-hidden="true">м</span>
      </div>
      {hint ? (
        <p className="hc-field-hint" id={hintId} key={hint}>
          {hint}
        </p>
      ) : (
        <span className="hc-visually-hidden" id={hintId}>{range}</span>
      )}
      {/* Keep the live region mounted. Describe the input with the actual text, since
          referencing the output control itself can omit the correction from the description. */}
      <output className="hc-field-hint hc-field-note-live" id={`${inputId}-note`} htmlFor={inputId}>
        {note && <span id={noteTextId}>{note}</span>}
      </output>
      {children}
    </div>
  );
}
