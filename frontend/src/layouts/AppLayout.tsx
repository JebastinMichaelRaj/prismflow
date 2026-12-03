import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar, SidebarContent } from '../components/layout/Sidebar';
import { Topbar } from '../components/layout/Topbar';
import { Drawer } from '../components/ui/Modal';
import { cx } from '../utils/format';

const KEY = 'prismflow.sidebar';

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(KEY) === 'collapsed'; } catch { return false; } });
  const [mobile, setMobile] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMobile(false); window.scrollTo({ top: 0 }); }, [pathname]);
  const toggle = () => setCollapsed((c) => { const n = !c; try { localStorage.setItem(KEY, n ? 'collapsed' : 'open'); } catch { /* ignore */ } return n; });

  return (
    <div className="min-h-screen bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">Skip to content</a>
      <Sidebar collapsed={collapsed} />
      <Drawer open={mobile} onClose={() => setMobile(false)} label="Navigation"><SidebarContent onNavigate={() => setMobile(false)} /></Drawer>
      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[68px]' : 'lg:pl-64')}>
        <Topbar onOpenMobile={() => setMobile(true)} collapsed={collapsed} onToggleCollapse={toggle} />
        <main id="main" className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 sm:py-6"><Outlet /></main>
      </div>
    </div>
  );
}
