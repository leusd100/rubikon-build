import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { homeProofContour } from '../../../data/homeProofContour';
import {
  homeProofDetailSpots,
  memberAt,
  onRoof,
  pointLoadAt,
  type PointLoad,
  type SchemeHit,
} from '../../../data/homeProofFrame';
import type { useNodeDetail } from './useNodeDetail';
import type { useSeam } from './useSeam';
import type { DetailId } from '../ProofDetails';
import type { Layer } from './layers';

/** The camera is on a node, or flying between two (useNodeCamera): not on its way back */
export const cameraIn = (stage: HTMLElement) => stage.dataset.camera === 'in' || stage.dataset.camera === 'fly';
/** What in the frame answers a press itself — a node's letter, the node open, «Вузли крупно» over the picture, node Г's
 *  hint — so no seam moves under it, and no camera puts its node away */
const OWN_PRESS = '.hv2-proof-detail-pin, .hv2-detail, .hv2-contour-nodes, .hv2-contour-node-hint-button';

type PointerOptions = Readonly<{
  stageRef: RefObject<HTMLDivElement | null>;
  rangeRef: RefObject<HTMLInputElement | null>;
  paneCanvasRef: RefObject<HTMLDivElement | null>;
  seam: ReturnType<typeof useSeam>;
  node: ReturnType<typeof useNodeDetail>;
  ready: boolean;
  layer: Layer;
  pressNode: (id: DetailId) => void;
}>;

export function useSchemePointer({
  stageRef, rangeRef, paneCanvasRef, seam, node, ready, layer, pressNode,
}: PointerOptions) {
  const { liveRef, dragRef, setDragging, splitAt, endDrag } = seam;
  const { detail, ringOf, onCard, closeDetail } = node;
  // Focus the pointer put on the range: the keyboard's ring stays off until a key is pressed
  const [pointerFocus, setPointerFocus] = useState(false);
  // «Точка навантаження»: the weight a pointer puts on the roof on «Сніг», and whether anyone has yet
  const [point, setPoint] = useState<PointLoad | null>(null);
  const [pointed, setPointed] = useState(false);
  const pointFrame = useRef(0);
  const pointX = useRef(0);
  // «Жива схема»: what the pointer is over on «Каркас» — the member lit, its name by the pointer (moved by hand, never by a
  // render); a finger's tap shows it a moment
  const [hit, setHit] = useState<SchemeHit | null>(null);
  const hitRef = useRef<SchemeHit | null>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const hoverFrame = useRef(0);
  const hoverAt = useRef<{ x: number; y: number } | null>(null);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    cancelAnimationFrame(pointFrame.current);
    cancelAnimationFrame(hoverFrame.current);
    window.clearTimeout(tapTimer.current);
  }, []);

  // Where a pointer is in the photo's own pixels, if it is on the right side of the seam
  const onScheme = (clientX: number, clientY: number): readonly [number, number] | null => {
    const canvas = paneCanvasRef.current?.getBoundingClientRect();
    const box = stageRef.current?.getBoundingClientRect();
    if (!canvas || !box || clientX < box.left + (box.width * liveRef.current) / 100) return null;
    return [((clientX - canvas.left) / canvas.width) * homeProofContour.photo.width, ((clientY - canvas.top) / canvas.height) * homeProofContour.photo.height];
  };
  // «Точка навантаження»: on «Сніг», a pointer over the roof puts a weight there — at most once a frame
  const pointAt = (x: number) => {
    pointX.current = x;
    if (pointFrame.current) return;
    pointFrame.current = requestAnimationFrame(() => {
      pointFrame.current = 0;
      setPoint((previous) => {
        const next = pointLoadAt(pointX.current);
        return previous?.node === next.node && Math.abs(previous.x - next.x) < 1 ? previous : next;
      });
      setPointed(true);
    });
  };
  const dropPoint = () => {
    cancelAnimationFrame(pointFrame.current);
    pointFrame.current = 0;
    setPoint(null);
  };
  const roofAt = (clientX: number, clientY: number) => {
    if (layer !== 'load' || detail) return null;
    const at = onScheme(clientX, clientY);
    return at && onRoof(at) ? at : null;
  };

  const showHit = (clientX: number, clientY: number) => {
    hoverAt.current = { x: clientX, y: clientY };
    if (hoverFrame.current) return;
    hoverFrame.current = requestAnimationFrame(() => {
      hoverFrame.current = 0;
      const at = hoverAt.current;
      const stage = stageRef.current;
      const tip = tipRef.current;
      if (!at || !stage) return;
      const onIt = onScheme(at.x, at.y);
      const next = onIt ? memberAt(onIt) : null;
      if (tip) {
        const box = stage.getBoundingClientRect();
        const [x, y] = [at.x - box.left, at.y - box.top];
        tip.style.setProperty('--tx', `${Math.round(x)}px`);
        tip.style.setProperty('--ty', `${Math.round(y)}px`);
        // by the pointer, and back over it near the frame's right edge or its foot
        if (x > box.width - 240) tip.dataset.flipX = '';
        else delete tip.dataset.flipX;
        if (y > box.height - 70) tip.dataset.flipY = '';
        else delete tip.dataset.flipY;
      }
      if (next?.name === hitRef.current?.name && next?.points === hitRef.current?.points && next?.node === hitRef.current?.node) return;
      hitRef.current = next;
      setHit(next);
    });
  };
  const dropHit = () => {
    cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = 0;
    hoverAt.current = null;
    if (!hitRef.current) return;
    hitRef.current = null;
    setHit(null);
  };

  // The ring of a node under a pointer, on the scheme's side, while the rings are shown (frame, at rest)
  const ringAt = (x: number, y: number): DetailId | null => {
    const stage = stageRef.current;
    if (!stage || layer !== 'frame' || stage.dataset.sweep !== undefined || stage.dataset.focus !== undefined || cameraIn(stage)) return null;
    const box = stage.getBoundingClientRect();
    if (x < box.left + (box.width * liveRef.current) / 100) return null;
    for (const { id } of homeProofDetailSpots) {
      const ring = ringOf(id)?.getBoundingClientRect();
      if (!ring?.width) continue;
      if (Math.hypot(x - (ring.left + ring.width / 2), y - (ring.top + ring.height / 2)) <= ring.width / 2 + 4) return id;
    }
    return null;
  };
  // A mouse or a pen pressed on a node's ring: the node opens, the seam stays
  const pressedRing = (event: PointerEvent<HTMLDivElement>) => {
    const ring = event.pointerType === 'touch' ? null : ringAt(event.clientX, event.clientY);
    if (!ring) return false;
    event.preventDefault();
    pressNode(ring);
    return true;
  };
  // With the camera on a node, the seam waits at the camera's place: a press anywhere else in the frame puts the node
  // away instead, as a press beside a sheet does (07.11) — not one on its card or where the card is coming in (see
  // onCard), and a finger's only as it lifts, unmoved (onPointerUp): a finger down on the frame may be the start of a
  // scroll (review 07.11, a 1180 × 820 touch tablet: scrolling the page put the node away). True: the press is the camera's
  const pressBesideNode = (event: PointerEvent<HTMLDivElement>) => {
    if (!cameraIn(event.currentTarget)) return false;
    if (event.pointerType !== 'touch' && !onCard(event.clientX, event.clientY)) {
      event.preventDefault();
      closeDetail();
    }
    return true;
  };
  // The press takes the seam: by its handle, or anywhere else in the frame (a mouse's), the seam moved there
  const grabSeam = (event: PointerEvent<HTMLDivElement>, handle: Element | null) => {
    event.preventDefault();
    if (handle) {
      // Grabbing the handle keeps the seam where it is and the handle under the pointer. The offset is taken from where
      // the handle is drawn, not from the seam: at either end of the frame it is held clear of the edge, off the seam
      const grip = handle.getBoundingClientRect();
      dragRef.current = { pointer: event.pointerId, offset: event.clientX - (grip.left + grip.width / 2) };
    } else {
      // A click elsewhere moves the seam there (below, once the press is marked a drag)
      dragRef.current = { pointer: event.pointerId, offset: 0 };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    // set here, not only by the render: the press's own move must not glide
    event.currentTarget.dataset.dragging = '';
    setDragging(true);
    setPointerFocus(true);
    rangeRef.current?.focus({ preventScroll: true });
    if (!handle) splitAt(event.clientX, 0, event.pointerType === 'touch');
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    tap.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null;
    if (event.pointerType === 'mouse') dropHit();
    if (event.button !== 0 || !ready) return;
    // The details' letters, the detail open and the «Вузли крупно» bar over the picture are their own: no seam moves
    // under them (owner, 05.10: pressed, the bar's letters started a drag that took the pointer, and never opened a node)
    if ((event.target as Element).closest(OWN_PRESS)) return;
    if (pressBesideNode(event)) return;
    // A node's ring opens the node (a finger's tap does it on lifting, below)
    if (pressedRing(event)) return;
    // On «Сніг» the roof takes the weight: a finger puts it there, a mouse already has, and the seam stays
    const roof = roofAt(event.clientX, event.clientY);
    if (roof) {
      if (event.pointerType === 'touch') pointAt(roof[0]);
      return;
    }
    const handle = (event.target as Element).closest('.hv2-contour-handle');
    // A finger on the photo scrolls the page; only the handle takes it
    if (event.pointerType === 'touch' && !handle) {
      if (point) dropPoint();
      return;
    }
    grabSeam(event, handle);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointer === event.pointerId) {
      splitAt(event.clientX, dragRef.current.offset, event.pointerType === 'touch');
      return;
    }
    // A mouse over the frame, no press, moves no seam (owner, 05.10: only while the button is held). On «Сніг» it puts
    // a weight on the roof it is over
    if (event.pointerType !== 'mouse' || !ready || dragRef.current || event.currentTarget.dataset.sweep !== undefined) return;
    const roof = roofAt(event.clientX, event.clientY);
    if (roof) pointAt(roof[0]);
    else if (point || pointFrame.current) dropPoint();
    // a ring under the mouse is a button: the cursor says so (home-v2.css)
    if (ringAt(event.clientX, event.clientY)) event.currentTarget.dataset.overRing = '';
    else delete event.currentTarget.dataset.overRing;
    // On «Каркас», the member it is over, named — not over a letter, the node open or the handle, nor under the camera
    if (layer === 'frame' && !cameraIn(event.currentTarget) && !(event.target as Element).closest(`${OWN_PRESS}, .hv2-contour-handle`)) {
      showHit(event.clientX, event.clientY);
    } else dropHit();
  };
  const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) return;
    if (event.pointerType === 'mouse') {
      dropPoint();
      dropHit();
    }
  };
  // A finger's tap on «Каркас» (a finger scrolls the page otherwise): the member under it, named, for a moment
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    endDrag();
    const from = tap.current;
    tap.current = null;
    if (!from || event.pointerType !== 'touch') return;
    const still = Math.hypot(event.clientX - from.x, event.clientY - from.y) <= 10;
    // the camera on a node: a finger's tap beside it puts it away (pressBesideNode)
    if (cameraIn(event.currentTarget)) {
      if (still && !(event.target as Element).closest(OWN_PRESS) && !onCard(event.clientX, event.clientY)) closeDetail();
      return;
    }
    if (layer !== 'frame' || !still || (event.target as Element).closest(`${OWN_PRESS}, .hv2-contour-handle`)) return;
    const ring = ringAt(event.clientX, event.clientY);
    if (ring) {
      pressNode(ring);
      // the tap's own click, a moment later, would land on the panel now drawn under the finger and press its
      // «Розібрати» or «Навантаження» (review 09.10, a touch tablet): it is swallowed, once
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 500);
      return;
    }
    showHit(event.clientX, event.clientY);
    window.clearTimeout(tapTimer.current);
    tapTimer.current = window.setTimeout(dropHit, 2600);
  };

  return {
    point, pointed, pointAt, dropPoint, setPoint, hit, tipRef, dropHit, pointerFocus, setPointerFocus,
    onPointerDown, onPointerMove, onPointerLeave, onPointerUp,
  };
}
