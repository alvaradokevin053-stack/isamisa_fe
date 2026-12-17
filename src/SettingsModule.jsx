import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity, CheckCircle2, CloudOff, Database, Eye, EyeOff, Gauge, Globe, KeyRound, Keyboard, LayoutGrid,
  LogOut, Monitor, RefreshCw, RotateCcw, Save, Server, ShieldCheck, SlidersHorizontal, Smartphone, UserRound, Users
} from 'lucide-react';
import { version as appVersion } from '../package.json';
import { api } from './api';
import { Avatar, shortcut } from './AppShell';
import { moduleStyle } from './moduleTheme';
import { ConfirmDialog, PasswordInput, Segmented, SettingsCard, StrengthMeter } from './settingsUi';
import { describeDevice, formatClock, formatDate, passwordStrength, timeAgo, useNow } from './settingsUtils';
import UserManagement from './UserManagement';

const roleLabel = role => role === 'ADMIN' ? 'Administrador' : 'Usuario';

// ---------- Perfil ----------

function ProfileSection({ currentUser, setCurrentUser, modules, setError, onOpenModule }) {
  const [form, setForm] = useState({ display_name: currentUser.display_name, job_title: currentUser.job_title || '' });
  const [saving, setSaving] = useState(false);
  const now = useNow(60000);
  const dirty = form.display_name.trim() !== currentUser.display_name || form.job_title.trim() !== (currentUser.job_title || '');

  async function save(event) {
    event.preventDefault();
    if (!form.display_name.trim()) { setError('Ingresa tu nombre completo.'); return; }
    setSaving(true);
    try {
      const updated = await api('/api/auth/profile', { method: 'PUT', body: JSON.stringify(form) });
      setCurrentUser(updated);
      setForm({ display_name: updated.display_name, job_title: updated.job_title || '' });
      setError('Perfil actualizado.');
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <SettingsCard icon={UserRound} title="Mi perfil" description="Tu nombre y cargo aparecen en el menú y en la trazabilidad de las auditorías.">
      <div className="settings-profile-hero">
        <Avatar user={currentUser} size={64}/>
        <div className="settings-profile-text">
          <b>{currentUser.display_name}</b>
          <span>{currentUser.job_title || 'Sin cargo registrado'}</span>
          <div className="settings-tags">
            <em className="settings-tag">@{currentUser.username}</em>
            <em className={`settings-tag ${currentUser.role === 'ADMIN' ? 'admin' : ''}`}>{roleLabel(currentUser.role)}</em>
          </div>
        </div>
        <dl className="settings-profile-meta">
          <div><dt>Último ingreso</dt><dd>{currentUser.last_login_at ? timeAgo(currentUser.last_login_at, now) : '—'}</dd></div>
          <div><dt>Cuenta creada</dt><dd>{formatDate(currentUser.created_at)}</dd></div>
        </dl>
      </div>
      <form className="settings-form" onSubmit={save}>
        <label className="settings-field"><span>Nombre completo</span>
          <input value={form.display_name} maxLength={120} required onChange={event => setForm({ ...form, display_name: event.target.value })}/></label>
        <label className="settings-field"><span>Cargo</span>
          <input value={form.job_title} maxLength={80} placeholder="Ej. Jefe de almacén" onChange={event => setForm({ ...form, job_title: event.target.value })}/></label>
        <div className="settings-form-actions">
          {dirty && <button type="button" className="secondary" disabled={saving}
            onClick={() => setForm({ display_name: currentUser.display_name, job_title: currentUser.job_title || '' })}>Descartar</button>}
          <button type="submit" className="primary" disabled={!dirty || saving}><Save size={16}/>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </SettingsCard>

    <SettingsCard icon={LayoutGrid} title="Mis accesos"
      description={currentUser.role === 'ADMIN' ? 'Como administrador tienes acceso a todos los módulos.' : 'Módulos habilitados para tu cuenta. Pide a un administrador si necesitas otro.'}>
      <div className="settings-access-grid">
        {modules.map(module => {
          const Icon = module.icon;
          return <button type="button" key={module.key} className="settings-access" style={moduleStyle(module)} onClick={() => onOpenModule(module.label)}>
            <span className="settings-access-icon"><Icon size={18}/></span>
            <span><b>{module.label}</b><small>{module.group}</small></span>
          </button>;
        })}
      </div>
    </SettingsCard>
  </>;
}

// ---------- Seguridad ----------

function SecuritySection({ currentUser, setError, signOut, idleMinutes = 10 }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sessions, setSessions] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const now = useNow(30000);

  const loadSessions = useCallback(() => api('/api/auth/sessions').then(setSessions).catch(error => { setSessions([]); setError(error.message); }), [setError]);
  useEffect(() => { loadSessions(); }, [loadSessions]);

  const strength = passwordStrength(form.next);
  const mismatch = form.confirm && form.confirm !== form.next;

  async function changePassword(event) {
    event.preventDefault();
    if (form.next !== form.confirm) { setError('La confirmación de contraseña no coincide.'); return; }
    if (form.next.length < 8) { setError('Ingresa una contraseña de al menos 8 caracteres.'); return; }
    setSaving(true);
    try {
      await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current_password: form.current, new_password: form.next }) });
      setForm({ current: '', next: '', confirm: '' });
      setError('Contraseña actualizada. Por seguridad se cerraron tus sesiones en otros equipos.');
      loadSessions();
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  const others = (sessions || []).filter(session => !session.current);
  const SESSION_LIMIT = 5;
  const visibleSessions = showAll ? sessions || [] : [...(sessions || []).filter(session => session.current), ...others.slice(0, SESSION_LIMIT)];
  const hiddenSessions = (sessions || []).length - visibleSessions.length;
  return <>
    <SettingsCard icon={KeyRound} title="Contraseña" description="Usa una contraseña que no utilices en otros sistemas. Al cambiarla se cierran tus sesiones en otros equipos."
      action={<button type="button" className="secondary compact-btn" onClick={() => setShow(value => !value)} aria-pressed={show}>
        {show ? <><EyeOff size={14}/> Ocultar</> : <><Eye size={14}/> Mostrar</>}</button>}>
      <form className="settings-form settings-password-form" onSubmit={changePassword}>
        <label className="settings-field"><span>Contraseña actual</span>
          <PasswordInput show={show} value={form.current} onChange={value => setForm({ ...form, current: value })} autoComplete="current-password" required/></label>
        <label className="settings-field"><span>Nueva contraseña</span>
          <PasswordInput show={show} value={form.next} onChange={value => setForm({ ...form, next: value })} autoComplete="new-password" minLength={8} required/></label>
        <label className="settings-field"><span>Confirmar nueva contraseña</span>
          <PasswordInput show={show} value={form.confirm} onChange={value => setForm({ ...form, confirm: value })} autoComplete="new-password" minLength={8} required
            aria-invalid={Boolean(mismatch)}/>
          {mismatch && <small className="settings-field-error">No coincide con la nueva contraseña.</small>}</label>
        <StrengthMeter password={form.next}/>
        <div className="settings-form-actions">
          <button type="submit" className="primary" disabled={saving || !form.current || strength.score < 2 || Boolean(mismatch)}>
            <KeyRound size={16}/>{saving ? 'Actualizando…' : 'Cambiar contraseña'}</button>
        </div>
      </form>
    </SettingsCard>

    <SettingsCard icon={ShieldCheck} title="Sesiones abiertas" description={`Equipos donde tu cuenta está iniciada. Se cierran tras ${idleMinutes} ${idleMinutes === 1 ? 'minuto' : 'minutos'} sin actividad o al cerrar el navegador.`}
      action={others.length > 0 && <button type="button" className="secondary compact-btn" onClick={() => setConfirm('others')}><LogOut size={14}/> Cerrar las demás ({others.length})</button>}>
      {sessions == null ? <p className="settings-muted">Consultando sesiones…</p> : <ul className="settings-session-list">
        {visibleSessions.map(session => {
          const device = describeDevice(session.user_agent);
          const DeviceIcon = device.mobile ? Smartphone : Monitor;
          return <li key={session.id} className={session.current ? 'current' : ''}>
            <span className="settings-session-icon"><DeviceIcon size={18}/></span>
            <div>
              <b>{device.browser} en {device.system}{session.current && <em className="settings-tag ok">Esta sesión</em>}</b>
              <small>Inició {timeAgo(session.created_at, now)} · {session.current ? 'activa ahora' : `sin actividad se cierra a las ${formatClock(session.expires_at)}`}</small>
            </div>
            {session.current
              ? <button type="button" className="secondary compact-btn" onClick={signOut}><LogOut size={14}/> Salir</button>
              : <button type="button" className="secondary compact-btn" onClick={() => setConfirm(session)}>Cerrar</button>}
          </li>;
        })}
      </ul>}
      {(hiddenSessions > 0 || (showAll && others.length > SESSION_LIMIT)) && <button type="button" className="settings-more" onClick={() => setShowAll(value => !value)}>
        {showAll ? 'Mostrar menos' : `Ver ${hiddenSessions} ${hiddenSessions === 1 ? 'sesión más' : 'sesiones más'}`}</button>}
    </SettingsCard>

    {confirm && <ConfirmDialog
      title={confirm === 'others' ? 'Cerrar las demás sesiones' : 'Cerrar sesión en otro equipo'}
      message={confirm === 'others'
        ? `Se cerrará tu cuenta en ${others.length} ${others.length === 1 ? 'equipo' : 'equipos'}. Esta sesión seguirá abierta.`
        : `Se cerrará la sesión de ${describeDevice(confirm.user_agent).browser} en ${describeDevice(confirm.user_agent).system}. Quien la use tendrá que volver a ingresar.`}
      confirmLabel="Cerrar sesión" danger
      onConfirm={async () => {
        if (confirm === 'others') {
          const result = await api('/api/auth/sessions/close-others', { method: 'POST' });
          setError(`Se cerraron ${result.closed} ${result.closed === 1 ? 'sesión' : 'sesiones'} en otros equipos.`);
        } else {
          await api(`/api/auth/sessions/${confirm.id}`, { method: 'DELETE' });
          setError('Sesión cerrada en el otro equipo.');
        }
        await loadSessions();
      }}
      onClose={() => setConfirm(null)}/>}
  </>;
}

// ---------- Preferencias ----------

function PreferenceRow({ title, description, children }) {
  return <div className="settings-pref-row"><div><b>{title}</b><small>{description}</small></div><div className="settings-pref-control">{children}</div></div>;
}

function PreferencesSection({ modules, prefs, updatePrefs, sidebarCollapsed, toggleSidebar, setError }) {
  const startModule = prefs.startModule || 'last';
  return <SettingsCard icon={SlidersHorizontal} title="Preferencias" description="Se aplican al instante y se guardan en este navegador para tu usuario."
    action={<button type="button" className="secondary compact-btn" onClick={() => {
      updatePrefs({ startModule: 'last', autoRefresh: 0, reduceMotion: false });
      if (sidebarCollapsed) toggleSidebar();
      setError('Preferencias restablecidas.');
    }}><RotateCcw size={14}/> Restablecer</button>}>
    <div className="settings-pref-list">
      <PreferenceRow title="Módulo al ingresar" description="Lo primero que verás al iniciar sesión.">
        <select className="settings-select" value={startModule} onChange={event => updatePrefs({ startModule: event.target.value })}>
          <option value="last">El último que abrí</option>
          {modules.map(module => <option key={module.key} value={module.label}>{module.label}</option>)}
        </select>
      </PreferenceRow>
      <PreferenceRow title="Menú lateral" description={`En computadoras. También con ${shortcut('B')}.`}>
        <Segmented label="Menú lateral" value={sidebarCollapsed ? 'collapsed' : 'expanded'}
          options={[['expanded', 'Expandido'], ['collapsed', 'Contraído']]}
          onChange={value => { if ((value === 'collapsed') !== sidebarCollapsed) toggleSidebar(); }}/>
      </PreferenceRow>
      <PreferenceRow title="Actualización automática" description="Vuelve a consultar los datos del módulo abierto mientras la pestaña esté visible.">
        <Segmented label="Actualización automática" value={Number(prefs.autoRefresh || 0)}
          options={[[0, 'No'], [5, '5 min'], [15, '15 min'], [30, '30 min']]}
          onChange={value => updatePrefs({ autoRefresh: value })}/>
      </PreferenceRow>
      <PreferenceRow title="Animaciones" description="Redúcelas en equipos lentos o si prefieres menos movimiento.">
        <Segmented label="Animaciones" value={prefs.reduceMotion ? 'reduced' : 'full'}
          options={[['full', 'Completas'], ['reduced', 'Reducidas']]}
          onChange={value => updatePrefs({ reduceMotion: value === 'reduced' })}/>
      </PreferenceRow>
    </div>
  </SettingsCard>;
}

// ---------- Sistema ----------

const databaseNames = { sqlite: 'SQLite', postgresql: 'PostgreSQL', mysql: 'MySQL', mssql: 'SQL Server' };
const shortcuts = [
  [shortcut('K'), 'Ir a un módulo o acción'],
  [shortcut('B'), 'Contraer o expandir el menú'],
  ['Enter', 'En la tabla de conteo, pasa al siguiente producto'],
  ['Shift + Enter', 'En la tabla de conteo, vuelve al producto anterior'],
  ['← →', 'En el conteo rápido, cambia de producto'],
  ['Esc', 'Cierra la ventana abierta'],
];

function SystemSection({ sync, checkServer, onSynced }) {
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const now = useNow(20000);

  const run = useCallback(async () => {
    setChecking(true);
    const result = await checkServer();
    setCheck({ ...result, at: Date.now() });
    if (result.ok) onSynced();
    setChecking(false);
  }, [checkServer, onSynced]);
  useEffect(() => { run(); }, [run]);
  useEffect(() => {
    const update = () => setBrowserOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  const online = check ? check.ok : sync.state !== 'offline';
  const latencyTone = check?.latency == null ? '' : check.latency < 300 ? 'good' : check.latency < 1000 ? 'warn' : 'bad';
  return <>
    <SettingsCard icon={Activity} title="Estado de la conexión" className="settings-system"
      action={<button type="button" className="secondary compact-btn" disabled={checking} onClick={run}><RefreshCw size={14} className={checking ? 'spin' : ''}/> {checking ? 'Verificando…' : 'Verificar ahora'}</button>}>
      <div className={`settings-status-hero ${online ? 'online' : 'offline'}`}>
        <span className="settings-status-icon">{online ? <CheckCircle2 size={26}/> : <CloudOff size={26}/>}</span>
        <div>
          <b>{online ? 'Todo en orden' : 'Sin conexión con el servidor'}</b>
          <span>{online
            ? `Los datos se guardan en el servidor al instante.${sync.lastSync ? ` Última sincronización ${timeAgo(sync.lastSync, now)}.` : ''}`
            : 'Los cambios no se guardarán hasta que vuelva la conexión. Revisa la red o avisa al área de sistemas.'}</span>
        </div>
      </div>
      <div className="settings-system-grid">
        <div><Server size={17}/><span>Servidor</span><b>{online ? 'En línea' : 'No responde'}</b></div>
        <div className={latencyTone}><Gauge size={17}/><span>Tiempo de respuesta</span><b>{check?.latency != null ? `${check.latency} ms` : '—'}</b></div>
        <div><Database size={17}/><span>Base de datos</span><b>{check?.database ? databaseNames[check.database] || check.database : '—'}</b></div>
        <div><Globe size={17}/><span>Red de este equipo</span><b>{browserOnline ? 'Conectada' : 'Sin red'}</b></div>
      </div>
      <p className="settings-muted settings-versions">Aplicación web v{appVersion}{check?.version ? ` · Servidor v${check.version}` : ''} · {import.meta.env.PROD ? 'Producción' : 'Entorno de desarrollo'}
        {check?.at && ` · Verificado a las ${formatClock(check.at)}`}</p>
    </SettingsCard>

    <SettingsCard icon={Keyboard} title="Atajos de teclado" description="Para trabajar más rápido desde una computadora.">
      <ul className="settings-shortcuts">{shortcuts.map(([keys, text]) => <li key={text}><kbd>{keys}</kbd><span>{text}</span></li>)}</ul>
    </SettingsCard>
  </>;
}

// ---------- Módulo ----------

export default function SettingsModule({ tab, setTab, currentUser, setCurrentUser, modules, prefs, updatePrefs, sidebarCollapsed, toggleSidebar,
  sync, checkServer, onSynced, setError, signOut, onOpenModule, idleMinutes }) {
  const isAdmin = currentUser.role === 'ADMIN';
  const tabs = [
    ['perfil', 'Mi perfil', UserRound, 'Nombre, cargo y accesos'],
    ['seguridad', 'Seguridad', ShieldCheck, 'Contraseña y sesiones'],
    ['preferencias', 'Preferencias', SlidersHorizontal, 'Inicio, menú y animaciones'],
    ...(isAdmin ? [['usuarios', 'Usuarios y permisos', Users, 'Cuentas y accesos del equipo']] : []),
    ['sistema', 'Sistema', Activity, 'Conexión, versión y atajos'],
  ];
  const active = tabs.some(([key]) => key === tab) ? tab : 'perfil';

  return <div className="settings-module">
    <nav className="settings-nav" aria-label="Secciones de configuración">
      {tabs.map(([key, label, Icon, hint]) => <button key={key} type="button" className={active === key ? 'selected' : ''}
        aria-current={active === key ? 'page' : undefined} onClick={() => setTab(key)}>
        <span className="settings-nav-icon"><Icon size={17}/></span>
        <span className="settings-nav-text"><b>{label}</b><small>{hint}</small></span>
      </button>)}
    </nav>
    <div className="settings-content" key={active}>
      {active === 'perfil' && <ProfileSection currentUser={currentUser} setCurrentUser={setCurrentUser} modules={modules} setError={setError} onOpenModule={onOpenModule}/>}
      {active === 'seguridad' && <SecuritySection currentUser={currentUser} setError={setError} signOut={signOut} idleMinutes={idleMinutes}/>}
      {active === 'preferencias' && <PreferencesSection modules={modules} prefs={prefs} updatePrefs={updatePrefs}
        sidebarCollapsed={sidebarCollapsed} toggleSidebar={toggleSidebar} setError={setError}/>}
      {active === 'usuarios' && isAdmin && <UserManagement currentUser={currentUser} setCurrentUser={setCurrentUser} setError={setError}/>}
      {active === 'sistema' && <SystemSection sync={sync} checkServer={checkServer} onSynced={onSynced}/>}
    </div>
  </div>;
}
