import type { HangarDomainModel } from '../../../lib/configurator/domainModel';
import { ROW_GAP, createFrameSheet } from './sheet';
import { frameDimensions } from './dimensions';
import { frameMembers } from './members';
import { frameLoads } from './loads';
import { frameViews } from './views';

export function frameGeometry(domain: HangarDomainModel, rowGap = ROW_GAP) {
  const sheet = createFrameSheet(domain, rowGap);
  const members = frameMembers(sheet);
  const dimensions = frameDimensions(sheet);
  const { braceBases, drawing } = frameLoads(sheet, members);
  const views = frameViews(sheet, members, dimensions, braceBases);

  const { W, lengthM, E, truss, centre, answered, frames, line } = sheet;
  const {
    columnsAt, roofAt, backColumns, backRoofs, longitudinals, farEnd, purlins, girts, posts, openingOutlines,
    wallBracing, farBracing, roofBracing, laterBracing, laterFarBracing, footings, slab, groundHatch, tails,
  } = members;
  const { spanDim, heightDim, bayDim, spanAxes, spanBubbles, dimLabels, answerDim } = dimensions;

  // with a centre row, once the visitor answered, the row lit on the overview: the columns L's note counts (10.10)
  const centreRow = centre ? frames.map((d) => line([W / 2, d, 0], [W / 2, d, E])).join('') : '';

  return {
    W, lengthM, E, truss, centre,
    slab, groundHatch, footings: footings.map((footing) => footing.d),
    footingTops: footings.map((footing) => footing.top).join(''),
    backColumns, backRoofs, longitudinals, farEnd, tails, purlins, girts, posts, openingOutlines,
    wallBracing, farBracing, roofBracing, laterBracing, laterFarBracing,
    // the front frame's columns, the centre row's Б among them: on the span's step it stood stepped back with the frame's
    // roof, and its axis over it read as a dashed column (09.10, audit F126) — the step's words name Б, so it lights
    frontColumns: columnsAt(0), frontRoof: roofAt(0), spanDim, heightDim, bayDim,
    spanAxes, spanBubbles, dimLabels, answerDim,
    ...drawing,
    ...views,
    clear: { answer: domain.internalSupports, answered, centreRow },
  };
}
