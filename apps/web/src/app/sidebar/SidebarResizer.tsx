import { useSidebarDragged } from './sidebarSetting';
import styles from './SidebarResizer.module.css';
import { SIDEBAR_ID, SIDEBAR_WIDTH } from './sidebarWidth';
import { useSidebarResize } from './useSidebarResize';

export function SidebarResizer() {
  const { shown, widest, handlers } = useSidebarResize();
  const dragged = useSidebarDragged();

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-controls={SIDEBAR_ID}
      aria-valuenow={shown}
      aria-valuetext={`${shown} pixels`}
      aria-valuemin={SIDEBAR_WIDTH.min}
      aria-valuemax={widest}
      // A separator that moves is a widget (the WAI-ARIA window splitter), so the keyboard reaches it.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={styles.resizer}
      data-dragging={dragged || undefined}
      {...handlers}
    >
      <span className={styles.grabber} />
    </div>
  );
}
