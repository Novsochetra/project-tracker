import { useId } from 'react';
import { useEditingText } from './useEditingText';

export interface BarPlacement {
  id: string;
  hidden: boolean;
}

// The keyboard covers the bar, so it slides away while a field is edited. No bar holds a field:
// one riding on the keyboard followed the visual viewport's late events and jumped (PT-300).
export function useBarPlacement(): BarPlacement {
  const id = useId();
  const hidden = useEditingText();

  return { id, hidden };
}
