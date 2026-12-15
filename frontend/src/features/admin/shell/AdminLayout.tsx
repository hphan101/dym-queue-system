import { useState, type ComponentProps, type ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import '@astryxdesign/core/astryx.css';
import { cn } from '@/lib/utils';
import { AdminSidebar } from './AdminSidebar';
import { signOutAdminSession } from '../shared/adminIdentity';
import { useAdminTheme } from './useAdminTheme';
import { useSidebarResponsive } from './useSidebarResponsive';
import { useIdleSignOut } from './useIdleSignOut';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { dymAdminTheme } from './theme';
import './admin.css';
import './buttonFeedback.css';
import { AdminBreadcrumbContext, getAdminBreadcrumbs } from './adminBreadcrumbs';
import { PermissionModuleContext, DESTINATION_PERMISSIONS } from '../shared/useStaffPermissions';

type AdminLayoutProps = Pick<
  ComponentProps<typeof AdminSidebar>,
  'activePage' | 'branch' | 'date' | 'staffName' | 'isAdmin' | 'staffRole'
> & {
  className?: string;
  children: ReactNode;
  overlays?: ReactNode;
};

export function AdminLayout({
  children,
  overlays,
  className,
  ...sidebar
}: AdminLayoutProps) {
  const { themeMode, setThemeMode } = useAdminTheme();
  const { isSidebarCollapsed, setIsSidebarCollapsed } = useSidebarResponsive();
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  useIdleSignOut();

  return (
    <PermissionModuleContext.Provider value={DESTINATION_PERMISSIONS[sidebar.activePage]}><Theme theme={dymAdminTheme} mode={themeMode}>
      <div
        className={cn('dym-admin-shell', className)}
        data-color-mode={themeMode}
      >
        <AdminSidebar
          {...sidebar}
          themeMode={themeMode}
          isCollapsed={isSidebarCollapsed}
          onCollapsedChange={setIsSidebarCollapsed}
          onThemeToggle={() =>
            setThemeMode((current) => (current === 'dark' ? 'light' : 'dark'))
          }
          onChangePassword={() => setIsChangingPassword(true)}
          onLogout={() => void signOutAdminSession()}
        />
        <AdminBreadcrumbContext.Provider value={getAdminBreadcrumbs(sidebar.activePage)}>
          <div className="dym-admin-workspace">{children}</div>
        </AdminBreadcrumbContext.Provider>
        {overlays}
        {isChangingPassword && <ChangePasswordDialog onClose={() => setIsChangingPassword(false)} />}
      </div>
    </Theme></PermissionModuleContext.Provider>
  );
}
