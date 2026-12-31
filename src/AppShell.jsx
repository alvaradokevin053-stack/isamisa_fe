import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CloudOff, Info, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { avatarColor, firstName, greeting, initials, moduleStyle } from './moduleTheme';
import { formatClock, timeAgo, useNow } from './settingsUtils';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
export const shortcut = key => `${isMac ? '⌘' : 'Ctrl'} ${key}`;

// Los atajos de teclado se indican solo durante la primera semana de la cuenta; después los atajos siguen
// funcionando, pero dejan de mostrarse.
const KEY_HINT_DAYS = 7;
export function showsKeyHints(user) {
  const created = Date.parse(user?.created_at);
  return Number.isFinite(created) && Date.now() - created < KEY_HINT_DAYS * 86400000;
}

export function Avatar({ user, size = 36 }) {
  return <span className="avatar" style={{ width: size, height: size, background: avatarColor(user), fontSize: Math.round(size * .38) }} aria-hidden="true">{initials(user)}</span>;
}

// ---------- Menú lateral ----------

function NavItem({ item, section, onSelect, child = false }) {
  const Icon = item.icon;
  const selected = section === item.label;
  return <button type="button" className={`nav-item${child ? ' nav-child' : ''} ${selected ? 'selected' : ''}`} style={moduleStyle(item)}
    data-label={item.label} aria-label={item.label} aria-current={selected ? 'page' : undefined} onClick={() => onSelect(item.label)}>
    <span className="nav-icon"><Icon size={child ? 15 : 17} aria-hidden="true"/></span>
    <span className="nav-text">{item.label}</span>
  </button>;
}

// Módulo con submódulos: el clic los abre o los cierra, sin salir de la pantalla actual.
function NavBranch({ item, section, onSelect, collapsed, open, onToggle }) {
  const inside = item.children.some(child => child.label === section);
  const Icon = item.icon;
  const id = `nav-${item.key}`;
  return <div className={`nav-branch${open ? ' open' : ''}`}>
    <button type="button" className={`nav-item nav-parent${inside ? ' inside' : ''}`} style={moduleStyle(item)} data-label={item.label} aria-label={collapsed ? item.label : undefined}
      aria-expanded={open} aria-controls={id} onClick={onToggle}>
      <span className="nav-icon"><Icon size={17} aria-hidden="true"/></span>
      <span className="nav-text">{item.label}</span>
      <ChevronDown className="nav-chevron" size={16} aria-hidden="true"/>
    </button>
    <div className="nav-fold" id={id} role="group" aria-label={`Submódulos de ${item.label}`} inert={!open}><div className="nav-fold-in"><div className="nav-children">
      {item.children.map(child => <NavItem key={child.label} item={child} section={section} onSelect={onSelect} child/>)}
    </div></div></div>
  </div>;
}

export function Sidebar({ items, section, onSelect, collapsed, onToggle, open, onClose, user, onAccount, onSignOut }) {
  const groups = useMemo(() => items.reduce((list, item) => {
    const last = list[list.length - 1];
    if (last?.name === item.group) last.items.push(item); else list.push({ name: item.group, items: [item] });
    return list;
  }, []), [items]);
  // Un módulo abierto a la vez. Al entrar a un submódulo por otro camino (buscador, enlaces), el suyo se abre solo.
  const [branch, setBranch] = useState('');
  useEffect(() => { setBranch(items.find(item => item.children?.some(child => child.label === section))?.label || ''); }, [section]);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const close = event => { if (!menuRef.current?.contains(event.target)) setMenu(false); };
    const escape = event => { if (event.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [menu]);
  const role = user?.role === 'ADMIN' ? 'Administrador' : 'Usuario';
  const keyHints = showsKeyHints(user);

  return <>
    {open && <div className="sidebar-scrim" onClick={onClose} aria-hidden="true"/>}
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Menú lateral">
      <div className="brand">
        <img className="brand-logo" src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/>
        <span className="brand-mark" role="img" aria-label="Grupo Isamisa"/>
      </div>
      <button className="sidebar-handle" type="button" onClick={onToggle} aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
        title={`${collapsed ? 'Expandir' : 'Contraer'} menú${keyHints ? ` (${shortcut('B')})` : ''}`}>
        {collapsed ? <ChevronRight size={15}/> : <ChevronLeft size={15}/>}
      </button>
      <nav className="sidebar-nav" aria-label="Menú principal">
        {groups.map(group => <div className="nav-group" key={group.name}>
          <span className="nav-caption">{group.name}</span>
          {group.items.map(item => (item.children
            ? <NavBranch key={item.label} item={item} section={section} onSelect={onSelect} collapsed={collapsed}
                open={branch === item.label} onToggle={() => setBranch(value => (value === item.label ? '' : item.label))}/>
            : <NavItem key={item.label} item={item} section={section} onSelect={onSelect}/>))}
        </div>)}
      </nav>
      <div className="sidebar-bottom" ref={menuRef}>
        {menu && <div className="user-menu" role="menu">
          <div className="user-menu-head">
            <Avatar user={user} size={40}/>
            <div><b>{user?.display_name}</b><small>{user?.job_title || role}</small></div>
          </div>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); onAccount(); }}><KeyRound size={16}/> Mi cuenta y contraseña</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); onToggle(); }}>
            {collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>} {collapsed ? 'Expandir menú' : 'Contraer menú'}{keyHints && <kbd>{shortcut('B')}</kbd>}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); onSignOut(); }}><LogOut size={16}/> Cerrar sesión</button>
        </div>}
        <button type="button" className="user-card" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(value => !value)}
          data-label={user?.display_name} title={collapsed ? `${user?.display_name} · ${role}` : undefined}>
          <Avatar user={user} size={36}/>
          <span className="user-card-text"><b>{user?.display_name}</b><small>{role}</small></span>
          <i className="user-card-dot" aria-hidden="true"/>
        </button>
      </div>
    </aside>
  </>;
}

// ---------- Cabecera del módulo ----------

// Estado de los datos: discreto cuando están al día (un punto y «Al día»), visible solo si hay un problema.
// La hora de la última actualización queda en el detalle al pasar el cursor.
export function SyncStatus({ state, lastSync, onSync }) {
  const now = useNow(20000);
  const ago = lastSync ? timeAgo(lastSync, now) : '';
  const label = state === 'offline' ? 'Sin conexión' : state === 'syncing' ? 'Actualizando…' : 'Al día';
  const detail = state === 'offline' ? 'Reintentar' : '';
  const title = state === 'offline'
    ? 'Sin conexión con el servidor. Pulsa para reintentar.'
    : `Datos ${lastSync ? `actualizados a las ${formatClock(lastSync)} (${ago})` : 'cargados'}. Pulsa para actualizar.`;
  return <button type="button" className="sync-status" data-state={state} onClick={onSync} disabled={state === 'syncing'}
    title={title} aria-label={`${label}${ago && state !== 'offline' ? `, ${ago}` : ''}${detail ? `, ${detail}` : ''}`}>
    {state === 'offline' ? <CloudOff size={14} aria-hidden="true"/> : <i aria-hidden="true"/>}
    <span className="sync-label">{label}</span>
    {detail && <small>{detail}</small>}
  </button>;
}

export function Topbar({ module, user, sync, loading, onRefresh, onMenu, menuOpen, onSignOut, onPalette }) {
  const Icon = module.icon;
  const [spin, setSpin] = useState(0);
  return <header className="topbar">
    <div className="topbar-heading">
      <button className="icon-button mobile-menu" aria-label="Menú principal" aria-expanded={menuOpen} onClick={onMenu}><Menu size={20}/></button>
      <span className="module-badge" key={module.key}><Icon size={22} aria-hidden="true"/></span>
      <div className="topbar-titles">
        <div className="eyebrow"><span>{module.group}</span><i aria-hidden="true">·</i><span className="topbar-greeting">{greeting()}, {firstName(user)}</span></div>
        <h1>{module.label}</h1>
        <p className="topbar-desc">{module.description}</p>
      </div>
    </div>
    <div className="top-actions">
      <button type="button" className="palette-trigger" onClick={onPalette} aria-label="Ir a un módulo">
        <Search size={16} aria-hidden="true"/><span>Ir a un módulo…</span>
      </button>
      <SyncStatus state={sync.state} lastSync={sync.lastSync} onSync={() => { setSpin(value => value + 1); onRefresh(); }}/>
      <button className={`icon-button refresh-button ${loading ? 'is-loading' : ''}`} key={spin}
        onClick={() => { setSpin(value => value + 1); onRefresh(); }} title="Actualizar datos" aria-label="Actualizar datos"><RefreshCw size={18}/></button>
      <button className="icon-button logout-button" onClick={onSignOut} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18}/></button>
    </div>
  </header>;
}

// ---------- Avisos ----------

const toneInfo = {
  success: { icon: CheckCircle2, title: 'Listo' },
  warning: { icon: AlertTriangle, title: 'Revisa este dato' },
  error: { icon: CircleAlert, title: 'No se pudo completar' },
  info: { icon: Sparkles, title: 'Bienvenido' },
};

export function Notice({ message, tone, title, onClose, duration }) {
  const info = toneInfo[tone] || toneInfo.info;
  const Icon = info.icon;
  const auto = duration ?? (tone === 'success' || tone === 'info' ? 5200 : 0);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(auto);
  useEffect(() => {
    remaining.current = auto;
  }, [message, auto]);
  useEffect(() => {
    if (!auto || paused) return undefined;
    const started = Date.now();
    const timer = setTimeout(onClose, remaining.current);
    return () => { clearTimeout(timer); remaining.current -= Date.now() - started; };
  }, [message, auto, paused, onClose]);
  if (!message) return null;
  return <div className="notice" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'} key={message}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
    <span className="notice-icon"><Icon size={20} aria-hidden="true"/></span>
    <div className="notice-body"><b>{title || info.title}</b><p>{message}</p></div>
    <button type="button" className="notice-close" onClick={onClose} aria-label="Cerrar aviso"><X size={16}/></button>
    {auto > 0 && <i className="notice-timer" style={{ animationDuration: `${auto}ms`, animationPlayState: paused ? 'paused' : 'running' }} aria-hidden="true"/>}
  </div>;
}

// ---------- Buscador rápido de módulos y acciones (Ctrl/⌘ K) ----------

const normalize = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function CommandPalette({ open, items, actions, onClose }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  useEffect(() => { if (open) { setQuery(''); setActive(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);
  const entries = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return [...items, ...actions].filter(entry => words.every(word => normalize(`${entry.label} ${entry.description} ${entry.group || ''}`).includes(word)));
  }, [items, actions, query]);
  useEffect(() => { setActive(index => Math.min(index, Math.max(entries.length - 1, 0))); }, [entries.length]);
  if (!open) return null;
  const run = entry => { onClose(); entry.run(); };
  function keyDown(event) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => (index + 1) % Math.max(entries.length, 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => (index - 1 + entries.length) % Math.max(entries.length, 1)); }
    else if (event.key === 'Enter' && entries[active]) { event.preventDefault(); run(entries[active]); }
    else if (event.key === 'Escape') onClose();
  }
  return <div className="palette-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="palette" role="dialog" aria-modal="true" aria-label="Ir a un módulo">
      <label className="palette-search"><Search size={18} aria-hidden="true"/>
        <input ref={input} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={keyDown}
          placeholder="Escribe un módulo o una acción…" aria-label="Buscar módulo o acción" role="combobox" aria-expanded="true" aria-controls="palette-list"/>
      </label>
      <ul className="palette-list" id="palette-list" role="listbox">
        {entries.length ? entries.map((entry, index) => {
          const Icon = entry.icon;
          return <li key={entry.label} role="option" aria-selected={index === active}>
            <button type="button" className={index === active ? 'active' : ''} style={entry.accent ? moduleStyle(entry) : undefined}
              onMouseEnter={() => setActive(index)} onClick={() => run(entry)}>
              <span className="palette-icon" data-kind={entry.accent ? 'module' : 'action'}><Icon size={17} aria-hidden="true"/></span>
              <span className="palette-text"><b>{entry.label}</b><small>{entry.description}</small></span>
              {entry.current && <em>Abierto</em>}
            </button>
          </li>;
        }) : <li className="palette-empty">Nada coincide con «{query}».</li>}
      </ul>
    </div>
  </div>;
}

// ---------- Onda al hacer clic en los botones ----------

export function useRipple() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const selector = '.primary, .secondary, .tool-button, .file-action, .nav-item, .icon-button, .user-card, .action-tile, .master-tabs button, .warehouse-toggle button, .label-type-picker button, .label-size-picker button';
    function down(event) {
      const button = event.target.closest?.(selector);
      if (!button || button.disabled) return;
      const rect = button.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 1.6;
      const ripple = document.createElement('span');
      ripple.className = 'ripple';
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX - rect.left - size / 2}px;top:${event.clientY - rect.top - size / 2}px`;
      button.classList.add('rippling');
      button.appendChild(ripple);
      setTimeout(() => { ripple.remove(); if (!button.querySelector('.ripple')) button.classList.remove('rippling'); }, 620);
    }
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, []);
}

// ---------- Luz que sigue al cursor sobre las tarjetas ----------

export function useSpotlight() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return undefined;
    const selector = '.value-card, .action-tile, .master-kpis > div, .system-item, .report-block, .audit-dashboard-card, .label-product-picker, .label-queue-panel';
    let frame = 0, last = null;
    function move(event) {
      last = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const card = last.target.closest?.(selector);
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--x', `${last.clientX - rect.left}px`);
        card.style.setProperty('--y', `${last.clientY - rect.top}px`);
      });
    }
    document.addEventListener('pointermove', move, { passive: true });
    return () => { document.removeEventListener('pointermove', move); cancelAnimationFrame(frame); };
  }, []);
}

// ---------- Ilustración para módulos sin datos ----------

export function ModuleIllustration({ kind = 'boxes', size = 180 }) {
  return <svg className="module-illustration" width={size} height={size * .72} viewBox="0 0 250 180" role="img" aria-hidden="true">
    <ellipse cx="125" cy="160" rx="105" ry="12" fill="var(--mod-soft)"/>
    <circle cx="200" cy="38" r="22" fill="var(--mod-soft)"/>
    <circle cx="40" cy="58" r="10" fill="var(--mod-soft)"/>
    {kind === 'truck' ? <g>
      <rect x="34" y="70" width="120" height="74" rx="10" fill="var(--mod)"/>
      <rect x="44" y="80" width="100" height="10" rx="5" fill="#fff" opacity=".35"/>
      <path d="M154 92h38l24 28v24h-62z" fill="var(--mod-2)"/>
      <path d="M164 100h24l15 18h-39z" fill="#fff" opacity=".75"/>
      <circle cx="74" cy="146" r="14" fill="#1f2937"/><circle cx="74" cy="146" r="6" fill="#fff"/>
      <circle cx="186" cy="146" r="14" fill="#1f2937"/><circle cx="186" cy="146" r="6" fill="#fff"/>
      <g className="illu-float"><rect x="88" y="30" width="34" height="30" rx="5" fill="var(--gold)"/><path d="M88 42h34M105 30v30" stroke="#fff" strokeWidth="3" opacity=".7"/></g>
    </g> : <g>
      <rect x="58" y="94" width="58" height="52" rx="7" fill="var(--mod)"/>
      <rect x="122" y="94" width="58" height="52" rx="7" fill="var(--mod-2)"/>
      <rect x="90" y="44" width="58" height="50" rx="7" fill="var(--gold)"/>
      <path d="M87 94v18M151 94v18M119 44v16" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".7"/>
      <g className="illu-float"><circle cx="196" cy="86" r="16" fill="#fff" stroke="var(--mod)" strokeWidth="4"/><path d="m189 86 5 5 9-10" fill="none" stroke="var(--mod)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></g>
    </g>}
  </svg>;
}

export function InfoNote({ children }) {
  return <p className="info-note"><Info size={16} aria-hidden="true"/><span>{children}</span></p>;
}
