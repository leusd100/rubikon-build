import type { DetailId } from './ProofDetails';
import { BearingDrawing } from './proof-details/BearingDrawing';
import { PurlinDrawing } from './proof-details/PurlinDrawing';
import { BaseDrawing } from './proof-details/BaseDrawing';
import { RidgeDrawing } from './proof-details/RidgeDrawing';
import { ChordDrawing } from './proof-details/ChordDrawing';

// One request for the whole dialog, including the next/previous controls and the guided tour.
export const drawings = {
  bearing: BearingDrawing,
  purlin: PurlinDrawing,
  base: BaseDrawing,
  ridge: RidgeDrawing,
  chord: ChordDrawing,
} satisfies Record<DetailId, () => React.JSX.Element>;
