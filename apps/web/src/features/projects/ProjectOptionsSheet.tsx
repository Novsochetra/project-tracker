import { Ellipsis } from 'lucide-react';
import { useState } from 'react';
import { Icon } from '../../components';
import { NavBarButton } from '../../navigation';
import { ActionSheet, type ActionSheetAction } from '../../overlays';
import { playSound } from '../../sound';
import { setViewMode, useViewMode, type ViewMode } from '../project/viewModeStore';
import { deleteSheetCaption } from './projectOptions';
import styles from './ProjectOptionsSheet.module.css';
import { useProjectOptions, type ProjectOptions } from './useProjectOptions';

interface SheetActions {
  close: () => void;
  confirm: () => void;
  views: ActionSheetAction[];
}

// The action sheet hands focus back to its trigger after it closes; opening the next sheet in a
// later task lets that sheet take focus and return it there too.
const afterClose =
  (close: () => void, action: () => void): (() => void) =>
  () => {
    close();
    window.setTimeout(action, 0);
  };

function menuActions(options: ProjectOptions, { close, confirm, views }: SheetActions) {
  const actions: ActionSheetAction[] = [
    ...views,
    { label: 'Edit project', onSelect: afterClose(close, options.edit) },
    { label: 'Manage statuses', onSelect: afterClose(close, options.manageStatuses) },
    { label: 'Manage labels', onSelect: afterClose(close, options.manageLabels) },
    { label: 'Workflow', onSelect: afterClose(close, options.editWorkflow) },
    { label: 'Connect an agent', onSelect: afterClose(close, options.connect) },
    { label: 'Delete project', tone: 'danger', onSelect: confirm },
  ];

  return actions;
}

const VIEWS: Array<{ mode: ViewMode; label: string }> = [
  { mode: 'list', label: 'View as list' },
  { mode: 'board', label: 'View as board' },
];

// A phone's List/Board choice (PT-296), the one in use checked. A new choice sounds, not the sheet
// closing.
function useViewActions(projectKey: string, close: () => void): ActionSheetAction[] {
  const current = useViewMode(projectKey);

  return VIEWS.map(({ mode, label }) => ({
    label,
    checked: mode === current,
    onSelect: () => {
      close();
      if (mode === current) return;

      playSound('tick');
      setViewMode(projectKey, mode);
    },
  }));
}

export function ProjectOptionsSheet({ projectKey }: { projectKey: string }) {
  const options = useProjectOptions(projectKey);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const close = () => setOpen(false);
  const views = useViewActions(projectKey, close);
  const show = () => {
    setConfirming(false);
    options.resetDelete();
    setOpen(true);
  };

  const deleteAction: ActionSheetAction = {
    label: 'Delete project',
    tone: 'danger',
    bold: true,
    onSelect: () => options.deleteProject(close),
  };
  const caption = confirming ? (
    <span role="alert" className={styles.confirm}>
      {options.error ?? deleteSheetCaption(options.name, options.ticketCount)}
    </span>
  ) : (
    options.name
  );

  return (
    <>
      <NavBarButton aria-label="Project options" onClick={show}>
        <Icon icon={Ellipsis} size={20} />
      </NavBarButton>
      <ActionSheet
        open={open}
        onClose={close}
        label="Project options"
        caption={caption}
        actions={
          confirming
            ? [deleteAction]
            : menuActions(options, { close, confirm: () => setConfirming(true), views })
        }
      />
    </>
  );
}
