import type { WorkflowDraftArrow, WorkflowProblem } from '@tracker/shared';
import clsx from 'clsx';
import type { KeyboardEvent } from 'react';
import { chipText, staysPut } from '../draftModel';
import { arrowRoute, PORT_Y, selfRoute, type Box, type Point, type Route } from './geometry';
import { routeArrows, type RoutedArrow } from './routes';
import styles from './Canvas.module.css';
import type { PendingArrow } from './useConnect';

interface ArrowLayerProps {
  arrows: readonly WorkflowDraftArrow[];
  boxOf: (stepId: string) => Box | undefined;
  nameOf: (stepId: string) => string;
  problem: WorkflowProblem | null;
  pending: PendingArrow | null;
  openId: string | null;
  onOpen: (arrowId: string, at: Point, opener?: HTMLElement) => void;
  onDelete: (arrowId: string) => void;
}

function pendingRoute(pending: PendingArrow, boxOf: ArrowLayerProps['boxOf']): Route | null {
  const from = boxOf(pending.fromId);
  if (!from) return null;

  if (pending.targetId === pending.fromId) return selfRoute(from);

  const target = pending.targetId ? boxOf(pending.targetId) : undefined;
  const point = { x: pending.point.x, y: pending.point.y - PORT_Y, width: 0, height: 0 };

  return arrowRoute(from, target ?? point);
}

function Wires({ drawn, pending, problem, openId, onOpen }: WiresProps) {
  // A click, not a pointer up: an arrow drawn and dropped across this one starts its press on a
  // handle, so it is no click on this line. Its chip is the one keys and screen readers reach.
  return (
    <svg className={styles.wires} aria-hidden="true">
      {drawn.map(({ arrow, route }) => (
        <g
          key={arrow.id}
          className={styles.wire}
          data-problem={problem?.arrowId === arrow.id || undefined}
          data-open={openId === arrow.id || undefined}
        >
          <path d={route.path} className={styles.line} />
          <path d={route.head} className={styles.head} />
          <path
            d={route.path}
            className={styles.hit}
            data-canvas-item=""
            onClick={() => onOpen(arrow.id, route.label)}
          />
        </g>
      ))}
      {pending && (
        <g className={clsx(styles.wire, styles.pending)}>
          <path d={pending.path} className={styles.line} />
          <path d={pending.head} className={styles.head} />
        </g>
      )}
    </svg>
  );
}

interface WiresProps {
  drawn: RoutedArrow[];
  pending: Route | null;
  problem: WorkflowProblem | null;
  openId: string | null;
  onOpen: (arrowId: string, at: Point) => void;
}

const routeName = (arrow: WorkflowDraftArrow, nameOf: ArrowLayerProps['nameOf']): string =>
  staysPut(arrow)
    ? `${nameOf(arrow.fromStepId)}, stays here`
    : `${nameOf(arrow.fromStepId)} to ${nameOf(arrow.toStepId)}`;

export function ArrowLayer(props: ArrowLayerProps) {
  const { arrows, boxOf, nameOf, problem, onOpen, onDelete } = props;
  const drawn = routeArrows(arrows, boxOf);

  const onKeyDown = (arrowId: string) => (event: KeyboardEvent) => {
    if (event.key !== 'Delete' && event.key !== 'Backspace') return;

    event.preventDefault();
    onDelete(arrowId);
  };

  return (
    <>
      <Wires
        drawn={drawn}
        pending={props.pending && pendingRoute(props.pending, boxOf)}
        problem={problem}
        openId={props.openId}
        onOpen={onOpen}
      />
      {drawn.map(({ arrow, route }) => (
        <div
          key={arrow.id}
          className={styles.chipSpot}
          style={{ left: route.label.x, top: route.label.y }}
          data-canvas-item=""
          data-arrow-id={arrow.id}
        >
          <button
            type="button"
            className={styles.chip}
            data-problem={problem?.arrowId === arrow.id || undefined}
            aria-label={`${chipText(arrow)}: ${routeName(arrow, nameOf)}`}
            onClick={(event) => onOpen(arrow.id, route.label, event.currentTarget)}
            onKeyDown={onKeyDown(arrow.id)}
          >
            {chipText(arrow)}
          </button>
          {problem?.arrowId === arrow.id && (
            <span role="alert" className={clsx(styles.chipProblem, 'fade-in')}>
              {problem.message}
            </span>
          )}
        </div>
      ))}
    </>
  );
}
