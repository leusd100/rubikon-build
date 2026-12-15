import type { CSSProperties } from 'react';
import { homeProofContour } from '../../../data/homeProofContour';
import { homeProofDetailSpots } from '../../../data/homeProofFrame';
import type { useNodeDetail } from './useNodeDetail';
import { type DetailId, PROOF_DETAILS } from '../ProofDetails';
import { dataFlag } from './layers';

/** A node's letter and plain name, the draughtsman's term after it — what its pill and its letter on the scheme are called
 *  (the pill shows the name: the name is in what a voice can press) */
const nodeLabel = ({ letter, title, term }: (typeof PROOF_DETAILS)[number]) => `Вузол ${letter}: ${title} (${term})`;

type NodeProps = Readonly<{
  detail: DetailId | null;
  ready: boolean;
  onOpen: (id: DetailId) => void;
}>;

// «Вузли крупно: А Б В Г Д» — the letters on the scheme, named again where they are seen: over the picture's foot on a
// laptop (the title block keeps its height there: the sheet fits the window), in the title block on a phone (its
// frame has no room). One shows at a time (home-v2.css, data-place)
export function NodeButtons({ place, detail, ready, onOpen, onPeek, hinted }: NodeProps & Readonly<{
  place: 'stage' | 'block';
  onPeek: (id: DetailId | null) => void;
  hinted: DetailId | null;
}>) {
  // A pill in the title block pointed at or focused lights its node on the scheme (the bar over the picture does not)
  const peekOn = (id: DetailId) => ({
    onPointerEnter: () => onPeek(id),
    onPointerLeave: () => onPeek(null),
    onFocus: () => onPeek(id),
    onBlur: () => onPeek(null),
  });
  const block = place === 'block';
  return (
    <fieldset className="hv2-contour-nodes" data-place={place} aria-label="Вузли крупно">
      <span className="hv2-contour-nodes-label" aria-hidden="true">Вузли крупно</span>
      {PROOF_DETAILS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-label={nodeLabel(item)}
          aria-haspopup="dialog"
          aria-expanded={detail === item.id}
          data-hint={dataFlag(block && item.id === hinted)}
          disabled={!ready}
          onClick={() => onOpen(item.id)}
          {...(block ? peekOn(item.id) : {})}
        >
          {block ? <i className="hv2-contour-node-letter">{item.letter}</i> : item.letter}
          {/* The space keeps «А» and «Ферма на стіні» two words of the visible label, as the name has them (axe
              label-content-name-mismatch, WCAG 2.5.3, 22.11); the flex button lays out no whitespace */}
          {block && <>{' '}<span className="hv2-contour-node-word" aria-hidden="true">{item.title}</span></>}
        </button>
      ))}
    </fieldset>
  );
}

export function NodePins({ detail, ready, onOpen, detailPinsRef }: NodeProps & Readonly<{
  detailPinsRef: ReturnType<typeof useNodeDetail>['detailPinsRef'];
}>) {
  return (
    <div className="hv2-proof-detail-pins">
      {homeProofDetailSpots.map(({ id, ring: [rx, ry], radius, letter }) => {
        const item = PROOF_DETAILS.find((entry) => entry.id === id)!;
        const [cos, sin] = [Math.cos((letter * Math.PI) / 180), Math.sin((letter * Math.PI) / 180)];
        return (
          <button
            key={id}
            ref={(element) => { detailPinsRef.current[id] = element; }}
            type="button"
            className="hv2-proof-detail-pin"
            data-detail={id}
            style={{
              '--x': `${(((rx + radius * cos) / homeProofContour.photo.width) * 100).toFixed(3)}%`,
              '--y': `${(((ry + radius * sin) / homeProofContour.photo.height) * 100).toFixed(3)}%`,
              '--cos': cos.toFixed(3), '--sin': sin.toFixed(3),
            } as CSSProperties}
            aria-label={nodeLabel(item)}
            aria-haspopup="dialog"
            aria-expanded={detail === id}
            disabled={!ready}
            onClick={() => onOpen(id)}
          >
            {item.letter}
          </button>
        );
      })}
    </div>
  );
}
