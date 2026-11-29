import { useId, type CSSProperties } from 'react';
import { useKeyboardInset } from '../gestures/useKeyboardInset';
import { useEditedField } from './useEditingText';

export interface BarPlacement {
  id: string;
  editing: boolean;
  hidden: boolean;
  style: CSSProperties | undefined;
}

const barOf = (field: Element | null): string | null =>
  field?.closest('[data-bottom-bar]')?.getAttribute('data-bottom-bar') ?? null;

// The keyboard covers the bar, so it slides away while another field is edited. A field of its own,
// such as a search, keeps it, and it rides on the keyboard: iOS keeps the layout viewport behind the
// keyboard, while Android shortens it and reports no inset.
export function useBarPlacement(): BarPlacement {
  const id = useId();
  const field = useEditedField();
  const { inset } = useKeyboardInset();
  const editing = field !== null;
  const own = editing && barOf(field) === id;
  const style = own ? ({ '--bar-keyboard': `${inset}px` } as CSSProperties) : undefined;

  return { id, editing, hidden: editing && !own, style };
}
