import { useSidebarWidth } from './sidebarSetting';
import styles from './SidebarResizer.module.css';
import { SIDEBAR_WIDTH } from './sidebarWidth';
import { useSidebarResize } from './useSidebarResize';

export function SidebarResizer() {
  const width = useSidebarWidth();
  const handlers = useSidebarResize();

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_WIDTH.min}
      aria-valuemax={SIDEBAR_WIDTH.max}
      // A separator that moves is a widget (the WAI-ARIA window splitter), so the keyboard reaches it.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={styles.resizer}
      {...handlers}
    />
  );
}
