import { useCallback, useEffect, useRef, useState } from 'react';

// Cards grow with their instructions, and the arrows that loop under them follow. One observer
// watches every card; each reports its height in canvas units (offsetHeight ignores the zoom).
export function useCardHeights() {
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map());
  const observerRef = useRef<ResizeObserver | null>(null);

  const record = useCallback((element: HTMLElement) => {
    const id = element.dataset.stepId;
    const height = element.offsetHeight;
    if (!id || !height) return;

    setHeights((current) =>
      current.get(id) === height ? current : new Map(current).set(id, height),
    );
  }, []);

  useEffect(
    () => () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    },
    [],
  );

  // A ref callback: cards mount before effects run, so the observer is made on the first one.
  const measure = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return undefined;

      record(element);
      if (typeof ResizeObserver === 'undefined') return undefined;

      observerRef.current ??= new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target instanceof HTMLElement) record(entry.target);
        }
      });
      const observer = observerRef.current;
      observer.observe(element);

      return () => observer.unobserve(element);
    },
    [record],
  );

  return { heights, measure };
}
