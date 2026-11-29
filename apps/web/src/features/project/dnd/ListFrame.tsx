import { Component, type ReactNode, type RefObject } from 'react';
import { listChanged, snapshotList, type ListSnapshot, type ListWatch } from './listSnapshot';

export interface ListFrameProps {
  frameRef: RefObject<HTMLDivElement | null>;
  className?: string;
  watch: ListWatch;
  onChange: (before: ListSnapshot) => void;
  children: ReactNode;
}

// Where the list showed everything just before React changes it, which only a class can read
// (getSnapshotBeforeUpdate): the drag's motion then starts each thing from there.
export class ListFrame extends Component<ListFrameProps> {
  override getSnapshotBeforeUpdate(last: ListFrameProps): ListSnapshot | null {
    return listChanged(last.watch, this.props.watch)
      ? snapshotList(this.props.frameRef.current)
      : null;
  }

  override componentDidUpdate(
    _last: ListFrameProps,
    _state: unknown,
    before: ListSnapshot | null,
  ): void {
    if (before) this.props.onChange(before);
  }

  override render() {
    const { frameRef, className, children } = this.props;

    return (
      <div ref={frameRef} className={className}>
        {children}
      </div>
    );
  }
}
