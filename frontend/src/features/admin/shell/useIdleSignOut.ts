import { useEffect } from 'react';
import { signOutAdminSession } from '../shared/adminIdentity';

const IDLE_SIGN_OUT_MS = 30 * 60_000;
const LAST_ACTIVITY_KEY = 'dym-admin-last-activity';
// Read by the login page to explain why the staff member is signed out.
export const IDLE_SIGN_OUT_NOTICE_KEY = 'dym-admin-idle-signed-out';
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

// Shared reception computers: sign this device out after 30 idle minutes. Activity is shared
// through localStorage so an idle tab does not sign out a tab the staff member is using.
export function useIdleSignOut() {
  useEffect(() => {
    let lastActivityAt = 0;
    const markActive = () => {
      const now = Date.now();
      if (now - lastActivityAt < 15_000) return;
      lastActivityAt = now;
      try {
        window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // The in-memory timestamp still covers this tab.
      }
    };
    markActive();
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, markActive, { passive: true });
    const timer = window.setInterval(() => {
      let latest = lastActivityAt;
      try {
        latest = Math.max(latest, Number(window.localStorage.getItem(LAST_ACTIVITY_KEY)) || 0);
      } catch {
        // Fall back to this tab's own activity.
      }
      // Local scope: do not end the same account's sessions on other computers.
      if (Date.now() - latest < IDLE_SIGN_OUT_MS) return;
      try {
        window.sessionStorage.setItem(IDLE_SIGN_OUT_NOTICE_KEY, '1');
      } catch {
        // The sign-out still happens; only the explanation is lost.
      }
      void signOutAdminSession('local');
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActive);
    };
  }, []);
}
