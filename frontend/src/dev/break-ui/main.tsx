import { loadDataState, readDataState } from './fakeBackend';
import '../../styles/global.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TooltipProvider } from '../../components/ui/tooltip';
import { RosterDataProvider, RosterInsitePage, RosterOnsitePage } from '../../features/admin/roster';
import { StaffPermissionsContext } from '../../features/admin/shared/useStaffPermissions';
import { APP_NAVIGATION_EVENT, navigateWithinApp } from '../../lib/navigation';
import { queryClient } from '../../lib/queryClient';
import { getDefaultPermissions } from '../../lib/staffPermissions';
import { DATA_STATES, type DataState } from './fixtures';

const permissions = getDefaultPermissions('admin');
const track = {
  position: 'fixed', bottom: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 100, display: 'flex', gap: 2,
  maxWidth: 'calc(100vw - 16px)', overflowX: 'auto', padding: 3, borderRadius: 999, background: '#d4d4d4',
  font: '12px system-ui', color: '#171717', whiteSpace: 'nowrap',
} as const;

function BreakUi() {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => {
      loadDataState(readDataState());
      refresh((value) => value + 1);
    };
    window.addEventListener(APP_NAVIGATION_EVENT, update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener(APP_NAVIGATION_EVENT, update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  const state = readDataState();
  const page = new URLSearchParams(window.location.search).get('page');
  const choose = (next: DataState) => {
    const url = new URL(window.location.href);
    url.searchParams.set('data', next);
    queryClient.clear();
    navigateWithinApp(url.href, { replace: true });
  };

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={120}>
        <StaffPermissionsContext.Provider value={permissions}>
          <RosterDataProvider key={state}>
            {page === 'roster-onsite' ? <RosterOnsitePage /> : <RosterInsitePage />}
          </RosterDataProvider>
        </StaffPermissionsContext.Provider>
      </TooltipProvider>
      <div role="group" aria-label="Bộ dữ liệu thử" style={track}>
        {DATA_STATES.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={key === state} onClick={() => choose(key)}
            style={{ padding: '4px 10px', borderRadius: 999, background: key === state ? '#fff' : 'transparent' }}>
            {label}
          </button>
        ))}
      </div>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(<BreakUi />);
