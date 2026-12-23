// Bienvenida al iniciar sesión: saludo, «Tu día» (tomas en curso de la persona), indicadores del periodo,
// alertas y accesos rápidos. Aparece una vez por ingreso (no al recargar la página ni al volver al Dashboard).
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Info } from 'lucide-react';
import { api } from './api';
import { showsKeyHints } from './AppShell';
import { AnimatedNumber, ProgressMeter } from './AuditProgress';
import { money, monthLabel, OPEN_STATUSES, readRules, stageOf } from './dashboardData';
import { eriTone } from './dashboardTheme';
import './welcome.css';

const KEY = 'isamisa:welcome:';
// Se muestra una vez por ingreso: la marca vive en esta pestaña y se borra al cerrar la sesión.
export const welcomePending = user => { try { return !sessionStorage.getItem(KEY + user.id); } catch { return false; } };
export const markWelcomeSeen = user => { try { sessionStorage.setItem(KEY + user.id, '1'); } catch { /* sin almacenamiento */ } };
export const clearWelcome = () => {
  try { Object.keys(sessionStorage).filter(key => key.startsWith(KEY)).forEach(key => sessionStorage.removeItem(key)); } catch { /* sin almacenamiento */ }
};

const LIMA = 'America/Lima';
function greeting(date) {
  const hour = Number(new Intl.DateTimeFormat('es-PE', { hour: 'numeric', hourCycle: 'h23', timeZone: LIMA }).format(date));
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
}
const longDate = date => {
  const text = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: LIMA }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const firstName = user => String(user.display_name || user.username || '').trim().split(/\s+/)[0] || 'de nuevo';
const plain = value => String(value || '').trim().toLocaleLowerCase('es-PE');
const pct = value => `${Number(value || 0).toLocaleString('es-PE', { maximumFractionDigits: 1 })} %`;
const integer = value => Math.round(Number(value) || 0).toLocaleString('es-PE');
// Un monto por moneda, cada uno en su propia línea para que ninguno quede cortado en pantallas angostas.
const perCurrency = (rows, field) => rows.map(row => <span key={row.currency}>{money(row[field], row.currency)}</span>);
const DAY = 86400000;
const month = period => monthLabel(period).toLocaleLowerCase('es-PE');

// Lee lo que la persona puede ver: tomas, su avance y, con acceso al análisis, los faltantes valorizados.
function useWelcomeData(user, hasAccess) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let active = true;
    const canAudits = hasAccess('audits') || hasAccess('dashboard');
    if (!canAudits) { setState({ loading: false, limited: true }); return undefined; }
    (async () => {
      try {
        const [audits, summaries, warehouses, subwarehouses] = await Promise.all([
          api('/api/audits'), api('/api/audits/summaries'), api('/api/warehouses').catch(() => []), api('/api/subwarehouses').catch(() => []),
        ]);
        const live = audits.filter(audit => audit.status !== 'ANULADO');
        const period = live.map(audit => audit.period).filter(Boolean).sort().at(-1) || '';
        const analysis = period && (hasAccess('dashboard') || hasAccess('reports'))
          ? await api(`/api/dashboard/analysis?period=${encodeURIComponent(period)}`).catch(() => null) : null;
        if (active) setState({ loading: false, audits: live, summaries, warehouses, subwarehouses, period, analysis });
      } catch (error) {
        if (active) setState({ loading: false, error: error.message });
      }
    })();
    return () => { active = false; };
  }, [user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function summarize(state, user) {
  if (!state.audits) return null;
  const rules = readRules();
  const byAudit = new Map(state.summaries.map(row => [row.audit_id, row]));
  const names = new Map(state.warehouses.map(w => [w.id, w.name]));
  const subNames = new Map(state.subwarehouses.map(sub => [sub.id, sub.name]));
  const open = state.audits.filter(audit => OPEN_STATUSES.includes(audit.status)).map(audit => {
    const summary = byAudit.get(audit.id) || { lines: 0, counted: 0, pending: 0 };
    return {
      ...audit, summary,
      place: [names.get(audit.warehouse_id) || `Almacén ${audit.warehouse_id}`, subNames.get(audit.subwarehouse_id)].filter(Boolean).join(' · '),
      progress: summary.lines ? summary.counted / summary.lines * 100 : 0,
      stage: stageOf(audit.status)?.label || audit.status,
    };
  });
  const me = [plain(user.display_name), plain(user.username)].filter(Boolean);
  const mine = open.filter(audit => audit.assigned_user_id === user.id || me.includes(plain(audit.responsible)));
  const admin = user.role === 'ADMIN';
  const list = (admin ? open : mine).sort((a, b) => b.summary.pending - a.summary.pending);

  const inPeriod = state.audits.filter(audit => audit.period === state.period).map(audit => byAudit.get(audit.id)).filter(Boolean);
  const total = field => inPeriod.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);
  const counted = total('counted');
  const eri = counted ? total('perfect_lines') / counted * 100 : null;
  const progress = total('lines') ? counted / total('lines') * 100 : null;
  const pending = open.reduce((sum, audit) => sum + (Number(audit.summary.pending) || 0), 0);
  const valuations = (state.analysis?.valuation_by_currency || []).filter(row => Number(row.counted_lines) > 0);

  const alerts = [];
  if (eri != null && eri < rules.critico) alerts.push({ tone: 'critical', text: `El ERI de ${month(state.period)} (${pct(eri)}) está bajo el umbral crítico de ${pct(rules.critico)}.` });
  else if (eri != null && eri < rules.meta) alerts.push({ tone: 'warning', text: `El ERI de ${month(state.period)} (${pct(eri)}) todavía no llega a la meta de ${pct(rules.meta)}.` });
  const stale = (admin ? open : mine).filter(audit => audit.summary.pending > 0 && Date.now() - Date.parse(audit.created_at) > rules.stale * DAY);
  if (stale.length) alerts.push({ tone: 'warning', text: `${stale.length === 1 ? '1 toma lleva' : `${stale.length} tomas llevan`} más de ${rules.stale} días abierta${stale.length === 1 ? '' : 's'} con líneas por contar.` });

  return { admin, open, mine, list, eri, eriTone: eri == null ? 'none' : eriTone(eri, rules), progress, pending, valuations, alerts, rules };
}

export default function WelcomeScreen({ user, hasAccess, modules, onEnter, onOpenAudit, reduceMotion = false }) {
  const [now] = useState(() => new Date());
  const data = useWelcomeData(user, hasAccess);
  const view = useMemo(() => summarize(data, user), [data, user]);
  const primary = useRef(null);
  const target = modules[0];
  const hints = showsKeyHints(user);
  const [leaving, setLeaving] = useState(false);
  // Foco en «Ir a…» sin desplazar: en móviles la bienvenida debe abrir desde el saludo, no desde el pie.
  useEffect(() => { primary.current?.focus({ preventScroll: true }); }, []);
  // Sale con un desvanecido breve; sin animaciones, de inmediato.
  function leave(run) {
    if (leaving) return;
    const still = reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still) return run();
    setLeaving(true);
    setTimeout(run, 200);
  }
  const enter = label => leave(() => onEnter(label));

  function keys(event) {
    // Los atajos del sistema (Ctrl+K, Ctrl+B) no actúan detrás de la bienvenida.
    event.stopPropagation();
    if (event.key === 'Escape') enter(target.label);
  }

  const shortcuts = modules.filter(module => module.label !== target.label && module.key !== 'settings').slice(0, 6);
  const listTitle = view?.admin ? 'Tomas en curso' : 'Tus tomas en curso';
  return <div className={`welcome${leaving ? ' leaving' : ''}${reduceMotion ? ' reduce-motion' : ''}`} role="dialog" aria-modal="true" aria-labelledby="welcome-title" onKeyDown={keys}>
    <div className="welcome-card">
      <header className="welcome-head">
        <img src="/grupo-isamisa-logo.png" alt="Grupo ISAMISA" className="welcome-logo"/>
        <span className="welcome-date">{longDate(now)}</span>
      </header>

      <section className="welcome-hero">
        <h1 id="welcome-title">{greeting(now)}, {firstName(user)}</h1>
        <p>{user.job_title ? `${user.job_title} · ` : ''}Esto es lo que tienes para hoy.</p>
      </section>

      <div className="welcome-grid">
        <section className="welcome-panel welcome-day" aria-labelledby="welcome-day">
          <h2 id="welcome-day"><ClipboardCheck size={16} aria-hidden="true"/> {data.limited ? 'Tu día' : listTitle}</h2>
          {data.loading && <div className="welcome-skeleton" aria-label="Cargando"><i/><i/><i/></div>}
          {data.error && <p className="welcome-empty">No se pudo cargar tu resumen ({data.error}). Puedes continuar igual.</p>}
          {data.limited && <p className="welcome-empty">Elige un módulo para empezar.</p>}
          {view && !view.list.length && <p className="welcome-empty">
            {view.admin || !view.open.length ? 'No hay tomas de inventario en curso.' : `No tienes tomas asignadas. Hay ${view.open.length} en curso en total.`}
          </p>}
          {view && view.list.length > 0 && <ul className="welcome-audits">
            {view.list.slice(0, 4).map(audit => <li key={audit.id}>
              <button type="button" disabled={!onOpenAudit} onClick={() => onOpenAudit && leave(() => onOpenAudit(audit))}>
                <span className="welcome-audit-top">
                  <strong>{audit.number}</strong>
                  <span className="welcome-stage">{audit.stage}</span>
                </span>
                <span className="welcome-audit-place">{audit.place}{view.admin && audit.responsible ? ` · ${audit.responsible}` : ''}</span>
                <ProgressMeter value={audit.progress} className="welcome-meter"/>
                <span className="welcome-audit-foot">
                  <span>{pct(audit.progress)} contado</span>
                  <span>{audit.summary.pending ? `${integer(audit.summary.pending)} líneas por contar` : 'Conteo completo'}</span>
                </span>
              </button>
            </li>)}
          </ul>}
          {view && view.list.length > 4 && <p className="welcome-more">y {view.list.length - 4} más en Toma de inventario</p>}
        </section>

        <div className="welcome-side">
          {view && <section className="welcome-panel" aria-labelledby="welcome-kpis">
            <h2 id="welcome-kpis">{view && data.period ? `Indicadores de ${month(data.period)}` : 'Indicadores'}</h2>
            <div className="welcome-kpis">
              <div data-tone={view.eriTone}><span>ERI</span><strong>{view.eri == null ? '—' : <AnimatedNumber value={view.eri} format={pct}/>}</strong><small>Meta {pct(view.rules.meta)}</small></div>
              <div><span>Avance</span><strong>{view.progress == null ? '—' : <AnimatedNumber value={view.progress} format={pct}/>}</strong><small>Líneas contadas</small></div>
              <div><span>Por contar</span><strong><AnimatedNumber value={view.pending} format={integer}/></strong><small>En tomas abiertas</small></div>
              <div data-tone={view.valuations.some(row => row.shortage_value > 0) ? 'critical' : undefined}>
                <span>Faltantes</span><strong className={`welcome-money${view.valuations.length > 1 ? ' is-multi' : ''}`}>{view.valuations.length ? perCurrency(view.valuations, 'shortage_value') : '—'}</strong><small>Valorizados</small></div>
            </div>
          </section>}

          {view && <section className="welcome-panel" aria-labelledby="welcome-alerts">
            <h2 id="welcome-alerts">Alertas</h2>
            {view.alerts.length ? <ul className="welcome-alerts">{view.alerts.map(alert => <li key={alert.text} data-tone={alert.tone}>
              <AlertTriangle size={15} aria-hidden="true"/><span>{alert.text}</span></li>)}</ul>
              : <p className="welcome-ok"><CheckCircle2 size={15} aria-hidden="true"/> Sin alertas por ahora.</p>}
          </section>}

          {shortcuts.length > 0 && <section className="welcome-panel" aria-labelledby="welcome-shortcuts">
            <h2 id="welcome-shortcuts">Accesos rápidos</h2>
            <div className="welcome-shortcuts">{shortcuts.map(module => {
              const Icon = module.icon || Info;
              return <button key={module.label} type="button" onClick={() => enter(module.label)}><Icon size={16} aria-hidden="true"/>{module.label}</button>;
            })}</div>
          </section>}
        </div>
      </div>

      <footer className="welcome-foot">
        {hints && <span className="welcome-hint">Enter para continuar · Esc para saltar</span>}
        <button ref={primary} type="button" className="primary welcome-go" onClick={() => enter(target.label)}>
          Ir a {target.label} <ArrowRight size={17} aria-hidden="true"/>
        </button>
      </footer>
    </div>
  </div>;
}
