import type { Status } from '@tracker/shared';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Dropdown, IconButton } from '../../../components';
import { statusOptions } from '../../ticket/side/detailOptions';
import styles from './Canvas.module.css';
import type { CanvasView } from './useCanvasView';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, zoomLabel } from './view';

interface CanvasToolbarProps {
  statuses: readonly Status[];
  view: CanvasView;
  onAddStep: (status: Status) => void;
}

// Pinch and Ctrl+wheel zoom too; the buttons are there for keys and for a mouse without a wheel.
export function CanvasToolbar({ statuses, view, onAddStep }: CanvasToolbarProps) {
  const addRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const zoom = view.zoomShown;

  return (
    <div className={styles.toolbar}>
      <Button
        ref={addRef}
        size="sm"
        icon={Plus}
        aria-haspopup="listbox"
        aria-expanded={picking}
        onClick={() => setPicking((open) => !open)}
      >
        Add step
      </Button>
      <Dropdown
        open={picking}
        anchorRef={addRef}
        label="Status of the new step"
        options={statusOptions(statuses)}
        value={null}
        onSelect={(statusId) => {
          const status = statuses.find((candidate) => candidate.id === statusId);
          if (status) onAddStep(status);
        }}
        onClose={() => setPicking(false)}
      />
      <div className={styles.zoom}>
        <IconButton
          icon={Minus}
          size="sm"
          aria-label="Zoom out"
          disabled={zoom <= ZOOM_MIN}
          onClick={() => view.zoomTo(zoom / ZOOM_STEP)}
        />
        <button
          type="button"
          className={styles.zoomLabel}
          aria-label={`Zoom ${zoomLabel(zoom)}, show at 100%`}
          onClick={() => view.zoomTo(1)}
        >
          {zoomLabel(zoom)}
        </button>
        <IconButton
          icon={Plus}
          size="sm"
          aria-label="Zoom in"
          disabled={zoom >= ZOOM_MAX}
          onClick={() => view.zoomTo(zoom * ZOOM_STEP)}
        />
        <Button size="sm" icon={Maximize2} onClick={view.fit}>
          Fit
        </Button>
      </div>
    </div>
  );
}
