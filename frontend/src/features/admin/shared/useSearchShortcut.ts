import { useEffect } from 'react';

export function useSearchShortcut(searchInputId: string, isActive = true) {
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (event.key !== '/' || event.metaKey || event.ctrlKey || activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      event.preventDefault();
      document.getElementById(searchInputId)?.focus();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, searchInputId]);
}
