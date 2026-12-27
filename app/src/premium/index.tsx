import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { createContext, useContext, useEffect, useId, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import {
  ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, ClipboardCheck, Home, LibraryBig,
  LoaderCircle, Monitor, Moon, Search, Settings2, Sun, UserRound, X, AlertCircle, type LucideIcon,
} from 'lucide-react';
import './premium.css';

export type ThemeMode = 'light' | 'dark' | 'system';
type ThemeValue = { mode: ThemeMode; dark: boolean; setMode: (mode: ThemeMode) => void };
const ThemeContext = createContext<ThemeValue>({ mode: 'system', dark: false, setMode: () => undefined });
const THEME_KEY = 'comenta-ai-theme-v1';
function preferredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(preferredTheme);
  useEffect(()=>{const refresh=()=>setMode(preferredTheme());window.addEventListener('comenta:restore',refresh);return()=>window.removeEventListener('comenta:restore',refresh)},[]);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const dark = mode === 'dark' || (mode === 'system' && systemDark);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query?.addEventListener('change', listener);
    return () => query?.removeEventListener('change', listener);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    if(Capacitor.isNativePlatform()){void StatusBar.setStyle({style:dark?Style.Dark:Style.Light}).catch(()=>undefined);void StatusBar.setBackgroundColor({color:dark?'#111218':'#F8F9FC'}).catch(()=>undefined)}
    try { localStorage.setItem(THEME_KEY, mode); } catch { /* fallback remains active during session */ }
    return () => {
      delete document.documentElement.dataset.theme;
      document.documentElement.style.colorScheme = '';
    };
  }, [mode, dark]);
  return <ThemeContext.Provider value={{ mode, dark, setMode }}>{children}</ThemeContext.Provider>;
}
export function useTheme() { return useContext(ThemeContext); }
export function ThemeSelector() {
  const { mode, setMode } = useTheme();
  const choices = [{ id: 'light', label: 'Claro', Icon: Sun }, { id: 'dark', label: 'Escuro', Icon: Moon }, { id: 'system', label: 'Automático', Icon: Monitor }] as const;
  return <fieldset className="p-fieldset"><legend> Aparência </legend><div className="p-theme-options" role="group" aria-label="Tema do aplicativo">
    {choices.map(({ id, label, Icon }) => <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)}><Icon size={19} aria-hidden />{label}{mode === id && <Check size={14} aria-hidden />}</button>)}
  </div></fieldset>;
}

export function IconButton({ label, className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" title={label} aria-label={label} className={'p-icon-btn ' + className} {...props}>{children}</button>;
}
export function PrimaryButton({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={'p-btn p-btn-primary ' + className} {...props}>{children}</button>;
}
export function SecondaryButton({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={'p-btn p-btn-secondary ' + className} {...props}>{children}</button>;
}
export function StandardCard({ children, className = '', ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={'p-card ' + className} {...props}>{children}</section>;
}
export function SectionHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="p-section-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>;
}
export function SearchInput({ className = '', label = 'Pesquisar', ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return <label className={'p-search ' + className}><Search size={20} aria-hidden /><span className="sr-only">{label}</span><input type="search" {...props}/></label>;
}
export function EmptyState({ title, description, action, icon: Icon = BookOpen }: { title: string; description?: string; action?: ReactNode; icon?: LucideIcon }) {
  return <div className="p-empty"><div className="p-icon-tile"><Icon size={23} aria-hidden /></div><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}
export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return <div className="p-loading" role="status"><LoaderCircle className="p-spin" aria-hidden size={22}/><p>{label}</p></div>;
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="p-error" role="alert"><AlertCircle size={20} aria-hidden/><div><p>{message}</p>{onRetry && <SecondaryButton onClick={onRetry}>Tentar novamente</SecondaryButton>}</div></div>;
}
export function ConfirmationDialog({ open, title, description, confirmLabel = 'Confirmar', onConfirm, onClose }: { open: boolean; title: string; description: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const handle = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [open, onClose]);
  if (!open) return null;
  return <div className="p-modal-overlay" onClick={onClose}><section className="p-dialog" role="alertdialog" aria-modal="true" aria-labelledby={id} aria-describedby={id+'-description'} onClick={e => e.stopPropagation()}>
    <div className="p-section-header"><h2 id={id}>{title}</h2><IconButton label="Fechar" onClick={onClose}><X size={20}/></IconButton></div><p id={id+'-description'}>{description}</p>
    <div className="p-dialog-actions"><SecondaryButton onClick={onClose} autoFocus>Cancelar</SecondaryButton><PrimaryButton onClick={onConfirm}>{confirmLabel}</PrimaryButton></div>
  </section></div>;
}
export function AppHeader({ title = 'Comenta Aí', subtitle, onSettings }: { title?: string; subtitle?: string; onSettings?: () => void }) {
  return <header className="p-app-header"><div className="p-brand"><img src="/favicon.svg" alt="" width={36} height={36}/><div><span className="p-app-name">{title}</span>{subtitle && <p>{subtitle}</p>}</div></div>
    {onSettings && <IconButton label="Configurações" onClick={onSettings}><Settings2 size={22}/></IconButton>}
  </header>;
}
const NAV = [
  { id: 'inicio', label: 'Início', Icon: Home },
  { id: 'preparar', label: 'Preparar', Icon: ClipboardCheck },
  { id: 'pesquisar', label: 'Pesquisar', Icon: Search },
  { id: 'biblioteca', label: 'Biblioteca', Icon: LibraryBig },
  { id: 'perfil', label: 'Perfil', Icon: UserRound },
] as const;
export type PremiumArea = (typeof NAV)[number]['id'];
export function BottomNavigation({ active, onNavigate }: { active: PremiumArea; onNavigate: (area: PremiumArea) => void }) {
  return <nav className="p-bottom-navigation" aria-label="Navegação principal">{NAV.map(({ id, label, Icon }) => <button type="button" key={id} onClick={() => onNavigate(id)} aria-current={active === id ? 'page' : undefined}>
    <span className="p-nav-icon"><Icon size={22} strokeWidth={1.8} aria-hidden /></span><span>{label}</span>
  </button>)}</nav>;
}
export interface HubItem {
  id: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  onClick: () => void;
}
export function CompactCard({ item }: { item: HubItem }) {
  const Icon = item.icon ?? BookOpen;
  return <button type="button" className="p-compact-card" onClick={item.onClick}><div className="p-icon-tile"><Icon size={22} aria-hidden /></div>
    <div className="p-item-body"><strong>{item.title}</strong>{item.description && <span>{item.description}</span>}</div><ChevronRight className="p-chevron" size={17} aria-hidden />
  </button>;
}
export function Hub({ title, description, items }: { title: string; description?: string; items: HubItem[] }) {
  return <section className="p-page"><div className="p-page-heading"><h1>{title}</h1>{description && <p>{description}</p>}</div><div className="p-list">{items.map(item => <CompactCard key={item.id} item={item}/>)}</div></section>;
}
export interface HomePanelProps {
  weekLabel?: string;
  meetingLabel?: string;
  progress: number;
  confirmed: boolean;
  onPrepare: () => void;
  onReadOfficial?: () => void;
  onResume?: () => void;
  shortcuts: HubItem[];
  recent?: HubItem[];
}
export function HomePanel({ weekLabel, meetingLabel, progress, confirmed, onPrepare, onReadOfficial, onResume, shortcuts, recent = [] }: HomePanelProps) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date());
  const pct = Math.max(0, Math.min(100, Math.round(progress || 0)));
  return <section className="p-page p-home">
    <div className="p-page-heading"><span className="p-eyebrow">{date}</span><h1>Bem-vindo ao Comenta Aí</h1><p>Seu espaço de preparação e estudo pessoal.</p></div>
    <StandardCard className="p-next"><div className="p-next-heading"><div className="p-icon-tile"><CalendarDays size={22} aria-hidden /></div><div><span className="p-eyebrow">Sua próxima reunião</span><h2>{confirmed ? meetingLabel || 'Preparação da reunião' : 'Programação oficial ao vivo'}</h2>{confirmed && weekLabel && <p>{weekLabel}</p>}</div></div>
      {confirmed ? <><div className="p-progress-label"><span>Progresso da preparação</span><strong>{pct}%</strong></div><div className="p-progress" role="progressbar" aria-label="Progresso da preparação" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }}/></div></> : <p>Abra a programação da semana na Biblioteca On-line. Confirme a organização pessoal ao preparar seus comentários.</p>}
      {onReadOfficial&&<PrimaryButton onClick={onReadOfficial}>Ler programação oficial<ArrowRight size={19} aria-hidden/></PrimaryButton>}<SecondaryButton onClick={onPrepare}>{confirmed ? 'Continuar preparação' : 'Cadastrar ou confirmar reunião'}</SecondaryButton>
    </StandardCard>
    <SectionHeader title="Acesso rápido"/>
    <div className="p-shortcuts">{shortcuts.slice(0, 4).map(item => { const Icon = item.icon ?? BookOpen; return <button type="button" onClick={item.onClick} key={item.id} className="p-shortcut"><span className="p-icon-tile"><Icon size={21} aria-hidden /></span><strong>{item.title}</strong>{item.description && <small>{item.description}</small>}</button>; })}</div>
    <SectionHeader title="Continue de onde parou" action={onResume && <button type="button" onClick={onResume} className="p-text-button">Ver todos</button>}/>
    {recent.length ? <div className="p-list">{recent.slice(0, 4).map(item => <CompactCard key={item.id} item={item}/>)}</div> : <EmptyState title="Seu histórico começa aqui" description="Prepare ou salve um estudo; os últimos conteúdos aparecerão neste espaço."/>}
  </section>;
}
