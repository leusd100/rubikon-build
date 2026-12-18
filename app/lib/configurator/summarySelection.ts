import { formatMeters } from './deriveSummary';
import { anythingChosen, sizesProvenance, type HangarDomainModel } from './domainModel';
import { objectProfileLine } from './objectProfile';
import { DEFAULT_CONFIGURATOR_STATE, INTERNAL_SUPPORTS_LABELS, SIZE_KEYS, SIZE_LABELS, type ConfirmedTopic } from './types';

export type FactStatus = 'example' | 'suggested' | 'derived';

function sizeMode(domain: HangarDomainModel, example: boolean, remaining: number) {
  if (example) return 'initial';
  const provenance = sizesProvenance(domain);
  if (provenance === 'approx') return 'approx';
  // Editing only the ridge answers the group but leaves all three displayed sizes untouched.
  if (provenance === 'example' || remaining === SIZE_KEYS.length) return 'example';
  return remaining === 0 ? 'own' : 'mixed';
}

function summarySizes(domain: HangarDomainModel, example: boolean) {
  const remaining = SIZE_KEYS.filter((key) => domain.sizes[key] === 'example');
  const mode = sizeMode(domain, example, remaining.length);
  const { widthM, lengthM, eaveHeightM } = domain.dimensions;
  const values = { width: widthM, length: lengthM, height: eaveHeightM };
  return {
    mode,
    exampleNames: remaining.map((key) => SIZE_LABELS[key].toLowerCase()).join(', '),
    items: SIZE_KEYS.map((key) => ({
      key,
      text: formatMeters(values[key]),
      fromExample: mode === 'mixed' && remaining.includes(key),
    })),
  };
}

/** Only unanswered values still matching the example get a tag. The initial heading covers them all. */
export function summarySelection(domain: HangarDomainModel) {
  const example = !anythingChosen(domain);
  const status = (topic: Exclude<ConfirmedTopic, 'dimensions'>): FactStatus | undefined => {
    if (example || !domain.exampleTopics.includes(topic)) return undefined;
    // A cold store suggests an insulated shell until confirmed.
    if (domain.objectProfile.purpose === 'coldStore' && (topic === 'envelope' || topic === 'cladding')) return 'suggested';
    return 'example';
  };
  const task = objectProfileLine(domain.objectProfile);
  return {
    example,
    sizes: summarySizes(domain, example),
    enclosed: domain.scope.walls || domain.scope.roof,
    status: {
      envelope: status('envelope'),
      cladding: status('cladding'),
      scope: status('scope'),
      openings: status('openings'),
    },
    task: task === objectProfileLine(DEFAULT_CONFIGURATOR_STATE.objectProfile) ? null : task,
    supports: domain.internalSupports === 'unknown' ? null : INTERNAL_SUPPORTS_LABELS[domain.internalSupports],
  };
}
