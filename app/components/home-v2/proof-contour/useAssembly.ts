import { useEffect, useRef, useState, type RefObject } from 'react';
import { scheduleAssembly } from './assembly';
import { bringIntoView } from './useScopeFocus';

export function useAssembly(stageRef: RefObject<HTMLDivElement | null>) {
  const [buildRun, setBuildRun] = useState(0);
  const [building, setBuilding] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const replay = () => {
    cancel.current?.();
    setBuilding(false);
    const stage = stageRef.current;
    const scrolling = stage !== null && bringIntoView(stage);
    cancel.current = scheduleAssembly(stage, scrolling, () => {
      setBuildRun((run) => run + 1);
      setBuilding(true);
    }, () => setBuilding(false));
  };

  return { buildRun, building, replay };
}
