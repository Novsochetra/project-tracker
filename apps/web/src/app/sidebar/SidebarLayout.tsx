import { useLayoutEffect } from 'react';
import { useSidebarHidden, useSidebarWidth } from './sidebarSetting';
import { sidebarCssWidth } from './sidebarWidth';

// The sidebar's width and whether it shows are the page's (design/tokens.css): the toast and the
// sidebar's error frame follow them too. A part of its own, so a drag renders nothing else.
export function SidebarLayout() {
  const width = useSidebarWidth();
  const hidden = useSidebarHidden();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--sidebar-open-width', sidebarCssWidth(width));

    return () => {
      root.style.removeProperty('--sidebar-open-width');
    };
  }, [width]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (hidden) root.setAttribute('data-sidebar', 'hidden');

    return () => root.removeAttribute('data-sidebar');
  }, [hidden]);

  return null;
}
