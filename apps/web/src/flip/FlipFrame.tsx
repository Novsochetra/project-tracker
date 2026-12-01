import clsx from 'clsx';
import { Component, createRef, type ReactNode, type RefObject } from 'react';
import { prefersReducedMotionNow } from '../lib/media';
import styles from './Flip.module.css';
import { canAnimate } from './flipPlay';
import { snapshotFrame, type FlipSnapshot } from './flipRead';
import { flipFrame } from './flipRun';

// A box (`data-flip-box`) renders one first, so its rows draw over the copies fading out in it and
// its overflow clips them to its corners.
export function FlipGhosts() {
  return <div className={styles.ghosts} data-flip-ghosts="" aria-hidden="true" inert />;
}

export interface FlipFrameProps {
  frameRef?: RefObject<HTMLDivElement | null>;
  className?: string;
  // What the frame draws from: when one of these changes, its keyed elements (`data-flip`) move
  // to their new places instead of jumping there.
  watch: readonly unknown[];
  // While what replaces the leaving elements is on its way, their copies stay as they showed.
  hold?: boolean;
  children: ReactNode;
}

const changed = (last: readonly unknown[], next: readonly unknown[]): boolean =>
  last.length !== next.length || last.some((value, index) => value !== next[index]);

// Where everything showed just before React changes the frame, which only a class can read
// (getSnapshotBeforeUpdate); the motion then starts each thing from there (PT-301).
export class FlipFrame extends Component<FlipFrameProps> {
  private readonly ownRef = createRef<HTMLDivElement>();

  private get frame(): HTMLDivElement | null {
    return (this.props.frameRef ?? this.ownRef).current;
  }

  override getSnapshotBeforeUpdate(last: FlipFrameProps): FlipSnapshot | null {
    const frame = this.frame;
    const { watch, hold } = this.props;
    if (!frame || !canAnimate(frame)) return null;

    if (!changed(last.watch, watch) && last.hold === hold) return null;

    return snapshotFrame(frame);
  }

  override componentDidUpdate(
    _last: FlipFrameProps,
    _state: unknown,
    before: FlipSnapshot | null,
  ): void {
    const frame = this.frame;
    if (!frame || !before) return;

    flipFrame(frame, before, {
      reduced: prefersReducedMotionNow(),
      hold: this.props.hold ?? false,
    });
  }

  override render() {
    const { frameRef, className, children } = this.props;

    return (
      <div ref={frameRef ?? this.ownRef} className={clsx(styles.frame, className)}>
        <FlipGhosts />
        {children}
      </div>
    );
  }
}
