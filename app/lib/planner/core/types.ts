/** Domain-independent types used by the grain planner. */
export type ThemeState = 'incomplete' | 'unknown' | 'confirmed';

export type Insight = { kind: string; title: string; body: string };

export type Tension = { kind: string; title: string; body: string };

export type DecisionOutcome = 'candidateComparison' | 'clarificationRequired';

export type CandidateApproach<K extends string = string> = {
  key: K;
  category: string;
  title: string;
  label: string;
  summary: string;
  reasons: string[];
  careful: string[];
};

export type ReadinessState = { understanding: string; decision: string; brief: string };

export type BriefRow = { label: string; value: string; themeIndex?: number };

export type BriefSection = { id: string; heading: string; rows: BriefRow[] };

export type PreliminaryBrief = { headline: string; sections: BriefSection[] };

export type ChangeExplanation = string[];
