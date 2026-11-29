import clsx from 'clsx';
import { useRef, type ReactNode } from 'react';
import { useIsPhone } from '../lib/media';
import styles from './BottomBar.module.css';
import { useRegisterBottomBar } from './bottomBarStore';
import { useBarPlacement, type BarPlacement } from './barPlacement';
import { useKeepFieldInSight, useKeepSentFormInSight } from './keepFieldInSight';
import { useOptionalScreen } from './ScreenContext';

export interface BottomBarProps {
  children: ReactNode;
  // One round button over the screen's bottom right corner instead of a bar across it.
  floating?: boolean;
  // A floating bar that also holds a field, such as a search, left of its button.
  wide?: boolean;
}

const barData = ({ id, hidden, style }: BarPlacement, floating: boolean) => ({
  'data-bottom-bar': id,
  'data-floating': floating || undefined,
  'data-hidden': hidden || undefined,
  'data-lifted': style ? '' : undefined,
});

export function BottomBar({ children, floating = false, wide = false }: BottomBarProps) {
  const isPhone = useIsPhone();
  const screen = useOptionalScreen();
  const isTop = screen?.isTop ?? true;
  const placement = useBarPlacement();
  const { hidden } = placement;
  const barRef = useRef<HTMLDivElement>(null);
  // A bar that stays for its own field still holds toasts above it, as on Android, where the window
  // shortens and the bar sits on the keyboard.
  useRegisterBottomBar(isPhone && isTop && !hidden);
  useKeepFieldInSight(barRef, screen?.scrollRef, hidden);
  useKeepSentFormInSight(barRef, screen?.scrollRef, isPhone && isTop);
  if (!isPhone) return null;

  return (
    <div
      ref={barRef}
      className={clsx(styles.bar, floating && styles.floating, wide && styles.wide)}
      style={placement.style}
      inert={hidden}
      {...barData(placement, floating)}
    >
      {children}
    </div>
  );
}
