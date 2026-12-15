import * as THREE from 'three';
import type { PanelMesh } from '../../../lib/configurator/threeSceneModel';

const X_AXIS = new THREE.Vector3(1, 0, 0);

export function toVector3(p: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(p.x, p.y, p.z);
}

// Grow a unit box from a towards b. At progress 1 the ends coincide with the two model points.
export function grownMatrix(a: THREE.Vector3, b: THREE.Vector3, sectionM: number, progress: number): THREE.Matrix4 {
  const dir = b.clone().sub(a);
  const len = dir.length() || 1e-6;
  const quaternion = new THREE.Quaternion().setFromUnitVectors(X_AXIS, dir.clone().normalize());
  // A zero-length box degenerates its matrix (and, on some drivers, its bounding sphere), so the
  // grown length floors just above zero rather than at exactly 0 — invisible in practice (a few
  // millimetres at any real hangar scale) but numerically well-behaved every frame.
  const grownLen = Math.max(len * progress, 1e-4);
  const position = new THREE.Vector3().copy(a).addScaledVector(dir, progress / 2);
  const scale = new THREE.Vector3(grownLen, sectionM, sectionM);
  return new THREE.Matrix4().compose(position, quaternion, scale);
}

// Slab and recess boxes are symmetric. Move their centre half a thickness towards or away
// from the interior, keeping the axes aligned with the panel edges.
export function panelMatrix(panel: PanelMesh, interiorPoint: THREE.Vector3, thicknessDirection: 'inward' | 'outward'): THREE.Matrix4 {
  const [c0, c1, , c3] = panel.corners.map(toVector3);
  const u = new THREE.Vector3().subVectors(c1, c0);
  const w = new THREE.Vector3().subVectors(c3, c0);
  const lu = u.length() || 1e-6;
  const lw = w.length() || 1e-6;
  const un = u.clone().normalize();
  const wn = w.clone().normalize();
  const normal = new THREE.Vector3().crossVectors(un, wn).normalize();

  const centre = panel.corners
    .map(toVector3)
    .reduce((acc, p) => acc.add(p), new THREE.Vector3())
    .multiplyScalar(0.25);

  const towardInterior = new THREE.Vector3().subVectors(interiorPoint, centre);
  const inwardSign = towardInterior.dot(normal) >= 0 ? 1 : -1;
  const sign = thicknessDirection === 'inward' ? inwardSign : -inwardSign;
  centre.addScaledVector(normal, (sign * panel.thicknessM) / 2);

  // Local x → first edge, local y → second edge, local z → surface normal.
  //
  // The basis MUST stay right-handed. `normal` is `un × wn` by construction, so (un, wn, normal)
  // has determinant +1; feeding the flipped normal in here instead produced a left-handed
  // (improper) matrix, and `setFromRotationMatrix` on one of those yields a garbage rotation.
  // That was a real, visible bug: every panel whose thickness pointed the other way came out
  // mis-rotated, so the gable rendered as a row of dark chevrons instead of two clean slopes.
  // The box is symmetric about its local z, so the flip only ever needed to move the centre.
  const basis = new THREE.Matrix4().makeBasis(un, wn, normal);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
  const scale = new THREE.Vector3(lu, lw, panel.thicknessM);

  return new THREE.Matrix4().compose(centre, quaternion, scale);
}

// The profiled face sits at local Z=0 and must face outwards. If the corner order points
// inwards, reverse the first edge and start at the other corner. Swapping the edge axes
// would rotate the ribs and seams by 90 degrees.
export function envelopePlacement(panel: PanelMesh, interiorPoint: THREE.Vector3): { matrix: THREE.Matrix4; widthM: number; heightM: number } {
  const [c0, c1, , c3] = panel.corners.map(toVector3);
  const u = new THREE.Vector3().subVectors(c1, c0);
  const w = new THREE.Vector3().subVectors(c3, c0);
  const lu = u.length() || 1e-6;
  const lw = w.length() || 1e-6;
  const wn = w.clone().normalize();

  const naturalUn = u.clone().normalize();
  const naturalNormal = new THREE.Vector3().crossVectors(naturalUn, wn).normalize();
  const centre = panel.corners.map(toVector3).reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  const towardInterior = new THREE.Vector3().subVectors(interiorPoint, centre);
  const pointsInward = towardInterior.dot(naturalNormal) >= 0;

  const un = pointsInward ? naturalUn.clone().negate() : naturalUn;
  const normal = new THREE.Vector3().crossVectors(un, wn).normalize();
  // Where the cladding hangs (09.10, audit F68; threeSceneModel.ts `standoff`): the geometry spans local Z
  // [−thickness, 0], so its origin moves out along the outward normal by the standoff AND the thickness — the inner
  // face then stands `outwardM` off the members' plane, the frame inside it. Along the first edge it runs on past
  // its corners by `startM`/`endM`, from whichever corner the flipped basis starts at; a wall's first corner is on
  // its top edge, and it runs up past it by `riseM`, back along the second edge.
  const { outwardM = 0, startM = 0, endM = 0, riseM = 0 } = panel.standoff ?? {};
  const origin = pointsInward ? c1.clone().addScaledVector(naturalUn, endM) : c0.clone().addScaledVector(naturalUn, -startM);
  origin.addScaledVector(wn, -riseM).addScaledVector(normal, outwardM + (panel.standoff ? panel.thicknessM : 0));

  const basis = new THREE.Matrix4().makeBasis(un, wn, normal);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
  const matrix = new THREE.Matrix4().compose(origin, quaternion, new THREE.Vector3(1, 1, 1));

  return { matrix, widthM: lu + startM + endM, heightM: lw + riseM };
}
