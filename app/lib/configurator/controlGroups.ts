export type ControlGroupId = 'need' | 'dimensions' | 'envelope' | 'foundation' | 'openings' | 'space' | 'scope' | 'project';

export const CONTROL_GROUP_TITLES: Record<ControlGroupId, string> = {
  need: 'Задача',
  dimensions: 'Габарити',
  envelope: 'Який ангар потрібен?',
  foundation: 'Фундамент',
  openings: 'Ворота й двері',
  space: 'Простір усередині',
  scope: 'Обсяг робіт',
  project: 'Чи є у вас проєкт?',
};

export type ControlStepId = 'task' | 'size' | 'shell' | 'frame' | 'check';

export type ControlStep = { id: ControlStepId; title: string; groups: ControlGroupId[] };

export const CONTROL_STEPS: ControlStep[] = [
  { id: 'task', title: 'Задача', groups: ['need'] },
  { id: 'size', title: 'Габарити', groups: ['dimensions'] },
  // the materials one by one are folded into «Який ангар потрібен?» (10.10): three decisions here, not five
  { id: 'shell', title: 'Стіни й ворота', groups: ['envelope', 'foundation', 'openings'] },
  // its own questions, then what to show of the frame (ConfiguratorFrameView, through a portal into the step)
  { id: 'frame', title: 'Каркас', groups: ['space'] },
  { id: 'check', title: 'Обсяг', groups: ['scope', 'project'] },
];
