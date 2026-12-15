// Space calls the next number. Ignore it while the key auto-repeats (holding Space would
// call several customers) and when it belongs to a focused button, link or open dialog.
export function ignoresCallNextShortcut(event: Pick<KeyboardEvent, 'repeat' | 'target'>): boolean {
  if (event.repeat) return true;
  const target = event.target as Element | null;
  return Boolean(target?.closest?.('button, a, [role="dialog"], [role="alertdialog"]'));
}
