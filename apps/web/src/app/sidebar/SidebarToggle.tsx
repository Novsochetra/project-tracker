import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { flushSync } from 'react-dom';
import { IconButton } from '../../components';
import { playSound } from '../../sound';
import { setSidebarHidden } from './sidebarSetting';

export interface SidebarToggleProps {
  // The sidebar's own button hides it; the header's, there only while it is hidden, shows it.
  shows: boolean;
}

// The pressed button goes with the sidebar or the header's corner, so focus moves to the one that
// undoes it instead of falling back to the page.
function toggle(shows: boolean): void {
  playSound(shows ? 'switchOn' : 'switchOff');
  flushSync(() => setSidebarHidden(!shows));

  document
    .querySelector<HTMLElement>(`[data-sidebar-toggle="${shows ? 'hide' : 'show'}"]`)
    ?.focus();
}

export function SidebarToggle({ shows }: SidebarToggleProps) {
  return (
    <IconButton
      size="sm"
      icon={shows ? PanelLeftOpen : PanelLeftClose}
      aria-label={shows ? 'Show sidebar' : 'Hide sidebar'}
      data-sidebar-toggle={shows ? 'show' : 'hide'}
      onClick={() => toggle(shows)}
    />
  );
}
