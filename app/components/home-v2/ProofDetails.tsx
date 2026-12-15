import type { JSX } from 'react';
import { BearingDrawing } from './proof-details/BearingDrawing';
import { PurlinDrawing } from './proof-details/PurlinDrawing';
import { BaseDrawing } from './proof-details/BaseDrawing';
import { RidgeDrawing } from './proof-details/RidgeDrawing';
import { ChordDrawing } from './proof-details/ChordDrawing';
import './proof-details.css';

// HOME proof, «Каркас»: five typical nodes of a building of this TYPE — light trusses of thin-walled cold-formed steel
// (chords and webs of C-profiles with lips, a vertical at every panel point, joined on steel gusset plates with
// self-drilling screws and bolts) on aerated-concrete perimeter walls, Z-profile purlins on the top chord's nodes, a
// central row of steel columns on pad footings — each drawn as a schematic construction detail in the «Креслення»
// language: thin precise lines on the dark sheet the panel provides, the members in the sheet's paper colour (a C-profile
// in elevation: its two edges and, a little in from each, the line of its lip), the connection itself (gusset, cleat,
// plate, screws as dots, bolts as a diamond) in copper, hatches by the drafting convention (masonry at 45°, concrete as
// dots and small triangles), break lines where a member runs on. How such nodes LOOK was read from working drawings of
// this type the owner keeps privately (05.10); nothing is traced or taken from them: the geometry is drawn here in its own
// coordinates, and there is never a size, a count, a grade, a profile's designation or a mark — the words say what each
// part is, no more. Every node is «вузол такого типу, схема без розмірів», never this building's drawing.
// Every drawing is 360 × 240 and decorative (aria-hidden): `spoken` says the node in words, `flow` the load's way through
// it. Ids are per drawing, and one node is open at a time (ProofContour). Opened, a node is put together before the eye
// (owner, 05.10: «як наче виїжджає»): its parts come in one by one — what it stands on first, then the plates, then the
// members, the fasteners last — each from where it would be fitted from (Part, proof-details.css), and the names come in
// last. With the panel's [data-flow] the load's way lights up over it (Flow), along the members' axes.

export type DetailId = 'bearing' | 'purlin' | 'base' | 'ridge' | 'chord';
export type ProofDetail = {
  id: DetailId;
  letter: 'А' | 'Б' | 'В' | 'Г' | 'Д';
  /** The node's one name, in plain words, wherever it is shown — its pill, its letter, its panel (R-UX-06 §07: the pills
   *  said «Гребінь» and the panel «Коньковий вузол», both a draughtsman's words) */
  title: string;
  /** …and the draughtsman's name for it, said second: under the panel's title, and to a screen reader with the name */
  term: string;
  spoken: string;
  /** The load's way through the node, as a short chain in words */
  flow: string;
  Drawing: () => JSX.Element;
};

export const PROOF_DETAILS: readonly ProofDetail[] = [
  {
    id: 'bearing',
    letter: 'А',
    title: 'Ферма на стіні',
    term: 'опора ферми на стіну',
    spoken: 'Кінець легкої сталевої ферми — опорна стійка з поясами й першим розкосом із С-профілів на спільній фасонці, на саморізах і болтах — стоїть на сталевій пластині з ребром, закріпленій анкерами в монолітному армопоясі поверх газобетонної стіни.',
    flow: 'Пояси → стійка → опорна пластина й анкери → армопояс → стіна',
    Drawing: BearingDrawing,
  },
  {
    id: 'purlin',
    letter: 'Б',
    title: 'Балка даху',
    term: 'прогін на вузлі ферми',
    spoken: 'Прогін із Z-профілю лежить на верхньому поясі ферми просто над вузлом і тримається коротким кутиком на саморізах; під поясом стійка й розкіс із С-профілів сходяться на сталевій фасонці, скріплені саморізами й болтами.',
    flow: 'Прогін → верхній пояс → фасонка → стійка й розкіс',
    Drawing: PurlinDrawing,
  },
  {
    id: 'base',
    letter: 'В',
    title: 'Низ колони',
    term: 'база колони',
    spoken: 'Сталева колона з ребрами жорсткості стоїть на опорній плиті з підливкою під нею, анкерні болти з гайками заходять у бетонний фундамент із підколонником нижче рівня землі, а сам фундамент показано умовно.',
    flow: 'Колона → опорна плита → фундамент → ґрунт',
    Drawing: BaseDrawing,
  },
  {
    id: 'ridge',
    letter: 'Г',
    title: 'Верх даху',
    term: 'коньковий вузол',
    spoken: 'У коньку два верхні пояси ферми з С-профілів сходяться над стійкою, і всі три з’єднані спільною сталевою фасонкою на болтах і саморізах; над ними по прогону з кожного боку, профільований лист і коньковий елемент.',
    flow: 'Верхні пояси → фасонка → стійка',
    Drawing: RidgeDrawing,
  },
  {
    id: 'chord',
    letter: 'Д',
    title: 'Низ ферми',
    term: 'вузол нижнього поясу',
    spoken: 'Нижній пояс ферми проходить вузол суцільно, а стійка й два розкоси з С-профілів сходяться на ньому на спільній сталевій фасонці, скріплені саморізами й болтами.',
    flow: 'Розкоси й стійка → фасонка → нижній пояс в обидва боки',
    Drawing: ChordDrawing,
  },
];
