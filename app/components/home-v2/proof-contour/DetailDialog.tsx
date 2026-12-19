import { createPortal } from 'react-dom';
import type { useNodeDetail } from './useNodeDetail';
import { PROOF_DETAILS } from '../ProofDetails';
import { dataFlag } from './layers';

export function DetailDialog({ node }: Readonly<{ node: ReturnType<typeof useNodeDetail> }>) {
  const {
    drawings, detail, cardShown, detailSheet, nodeOnPhoto, flowOn, exploded, assembled, setFlowOn,
    detailRef, detailCloseRef, closeDetail, stepNode, onSheetDown, onSheetUp, onSheetCancel, toggleExploded, toggleOnPhoto,
  } = node;
  if (!detail || !cardShown) return null;
  const item = PROOF_DETAILS.find((entry) => entry.id === detail)!;
  const Drawing = drawings && drawings !== 'failed' ? drawings[detail] : null;
  const drawingStatus = drawings === 'failed' ? 'Креслення недоступне. Оновіть сторінку.' : 'Завантажуємо креслення…';
  const body = (
    <dialog
      open
      ref={detailRef}
      className="hv2-detail"
      data-sheet={dataFlag(detailSheet)}
      // beside its ring on the scheme, the camera on it (useNodeCamera); «На фото», over the photo's corner
      data-camera={dataFlag(!detailSheet && !nodeOnPhoto)}
      data-flow={dataFlag(!!Drawing && flowOn && !exploded && assembled)}
      data-exploded={dataFlag(exploded)}
      onPointerDown={onSheetDown}
      onPointerUp={onSheetUp}
      onPointerCancel={onSheetCancel}
      aria-modal={detailSheet ? true : undefined}
      aria-labelledby="hv2-detail-title"
      aria-describedby="hv2-detail-term hv2-detail-spoken"
    >
      <div className="hv2-detail-head">
        <span className="hv2-detail-letter" aria-hidden="true">{item.letter}</span>
        {/* its plain name, the draughtsman's word under it (R-UX-06 §07) */}
        <span className="hv2-detail-name">
          <b id="hv2-detail-title">Вузол {item.letter} · {item.title}</b>
          <small id="hv2-detail-term">Термін: {item.term}</small>
        </span>
        <span className="hv2-detail-steps">
          <button type="button" className="hv2-detail-step" aria-label="Попередній вузол" onClick={() => stepNode(-1)}>‹</button>
          <button type="button" className="hv2-detail-step" aria-label="Наступний вузол" onClick={() => stepNode(1)}>›</button>
        </span>
        <button ref={detailCloseRef} type="button" className="hv2-detail-close" aria-label="Закрити вузол" onClick={closeDetail}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {Drawing ? <Drawing key={item.id} /> : (
        <>
          <svg className="hv2-detail-drawing" viewBox="0 0 360 240" aria-hidden="true" focusable="false">
            <text x="180" y="120" textAnchor="middle" fill="currentColor" fontSize="15">
              {drawingStatus}
            </text>
          </svg>
          <output className="sr-only">{drawingStatus}</output>
        </>
      )}
      {/* the load's way through it, in words, under the drawing while it is shown */}
      {flowOn && !exploded && <p className="hv2-detail-flow-words">{item.flow}</p>}
      <div className="hv2-detail-foot">
        <p className="hv2-detail-note">Вузол такого типу · схема без розмірів</p>
        <span className="hv2-detail-actions">
          <button type="button" className="hv2-detail-again" data-kind="load" aria-pressed={flowOn} onClick={() => setFlowOn((on) => !on)}>
            <span aria-hidden="true">↓</span> Навантаження
          </button>
          <button type="button" className="hv2-detail-again" disabled={!Drawing} aria-pressed={exploded} onClick={toggleExploded}>
            <span aria-hidden="true">⇲</span> {exploded ? 'Зібрати' : 'Розібрати'}
          </button>
          <button type="button" className="hv2-detail-again" aria-pressed={nodeOnPhoto} onClick={() => toggleOnPhoto(item.id)}>
            <span aria-hidden="true">◎</span> На фото
          </button>
        </span>
      </div>
      <p className="sr-only" id="hv2-detail-spoken">{item.spoken}</p>
    </dialog>
  );

  const main = detailSheet ? document.querySelector('main[data-home="v2"]') : null;
  return main ? createPortal(<><div className="hv2-detail-backdrop" aria-hidden="true" onClick={closeDetail} />{body}</>, main) : body;
}
