import { Moon, Sun } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/ui/Misc';
import { useTheme } from '../../context/ThemeContext';
import type { Portal } from './portals';

export function AuthShell({ portal, children, title, subtitle }: { portal?: Portal; children: ReactNode; title: string; subtitle?: string }) {
  const { theme, toggle } = useTheme();
  const hue = portal?.hue ?? '99 102 241';
  const Icon = portal?.icon;
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-[#0a1020] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 top-1/3 h-px w-[140%] origin-left -rotate-[8deg] bg-gradient-to-r from-transparent via-white/40 to-white/70" />
          {['139 92 246', '99 102 241', '6 182 212', '16 185 129'].map((c, i) => (
            <div key={c} className="absolute left-[46%] top-[27%] h-[3px] w-[70%] origin-left rounded-full opacity-70" style={{ background: `linear-gradient(90deg, rgb(${c}), transparent)`, transform: `rotate(${-18 + i * 11}deg)` }} />
          ))}
          <div className="absolute inset-0" style={{ background: `radial-gradient(60% 50% at 20% 100%, rgb(${hue} / .28), transparent)` }} />
        </div>
        <Link to="/login" className="relative"><Logo size={34} tone="light" /></Link>
        <div className="relative max-w-md">
          {Icon && <span className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: `rgb(${hue} / .22)`, color: `rgb(${hue})` }}><Icon className="h-5 w-5" /></span>}
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">{portal?.tagline ?? 'One lifecycle for every ticket.'}</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-white/65">{portal?.blurb ?? 'Intake, smart assignment, development, QA and resolution — tracked end to end with a tamper-evident history.'}</p>
        </div>
        <p className="relative text-xs text-white/40">Enterprise Ticket Management · Visual lifecycle & smart assignment</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 lg:justify-end">
          <Link to="/login" className="lg:hidden"><Logo /></Link>
          <button className="btn btn-ghost btn-icon" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>{theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}</button>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-12">
          <div className="w-full max-w-[400px]">
            <h1 className="text-2xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-[13px] text-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
