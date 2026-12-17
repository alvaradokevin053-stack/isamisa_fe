import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut, Pencil, Plus, Power, Search, ShieldCheck, Trash2, UserPlus, Users, Wand2 } from 'lucide-react';
import { api } from './api';
import { Avatar } from './AppShell';
import { modules as allModules, moduleStyle } from './moduleTheme';
import { ConfirmDialog, CopyButton, PasswordInput, Segmented, SettingsCard, SettingsDialog, StrengthMeter } from './settingsUi';
import { generatePassword, timeAgo, useNow } from './settingsUtils';

// Configuración siempre está disponible para todos, así que no se ofrece como permiso.
const grantable = allModules.filter(module => module.key !== 'settings');
const filters = [
  ['TODOS', 'Todas', () => true],
  ['ACTIVOS', 'Activas', user => user.active],
  ['INACTIVOS', 'Desactivadas', user => !user.active],
  ['ADMIN', 'Administradores', user => user.role === 'ADMIN'],
  ['PENDIENTES', 'Clave pendiente', user => user.must_change_password],
];
const normalize = value => String(value || '').toLocaleLowerCase('es-PE');

function emptyForm() {
  return { username: '', display_name: '', job_title: '', role: 'USUARIO', active: true, permissions: [], password: generatePassword() };
}

function UserEditor({ user, currentUser, onSaved, onClose }) {
  const editing = Boolean(user);
  const [form, setForm] = useState(() => editing
    ? { username: user.username, display_name: user.display_name, job_title: user.job_title || '', role: user.role, active: user.active,
      permissions: (user.permissions || []).filter(key => key !== 'settings'), password: '' }
    : emptyForm());
  const [show, setShow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const self = editing && user.id === currentUser.id;
  const isAdmin = form.role === 'ADMIN';
  const set = patch => setForm(current => ({ ...current, ...patch }));
  const toggle = key => set({ permissions: form.permissions.includes(key) ? form.permissions.filter(item => item !== key) : [...form.permissions, key] });
  const groups = [...new Set(grantable.map(module => module.group))];

  async function submit(event) {
    event.preventDefault();
    if (!isAdmin && !form.permissions.length) { setProblem('Selecciona al menos un módulo para esta cuenta.'); return; }
    setBusy(true);
    setProblem('');
    // Conserva el permiso de Configuración que tuvieran cuentas antiguas.
    const permissions = [...form.permissions, ...(editing && user.permissions?.includes('settings') ? ['settings'] : [])];
    try {
      const saved = editing
        ? await api(`/api/users/${user.id}`, { method: 'PUT', body: JSON.stringify({
          display_name: form.display_name, job_title: form.job_title, role: form.role, active: form.active, permissions }) })
        : await api('/api/users', { method: 'POST', body: JSON.stringify({ ...form, permissions }) });
      onSaved(saved, editing ? null : form.password);
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    }
  }

  return <SettingsDialog wide busy={busy} onClose={onClose}
    title={editing ? `Editar a ${user.display_name}` : 'Nuevo usuario'}
    description={editing ? 'Los cambios de acceso se aplican en su próxima consulta.' : 'La persona deberá cambiar la contraseña temporal en su primer ingreso.'}
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
      <button type="submit" form="settings-user-form" className="primary" disabled={busy}>
        {editing ? <><ShieldCheck size={16}/>{busy ? 'Guardando…' : 'Guardar cambios'}</> : <><UserPlus size={16}/>{busy ? 'Creando…' : 'Crear usuario'}</>}</button>
    </>}>
    <form id="settings-user-form" className="settings-form settings-user-form" onSubmit={submit}>
      <div className="settings-form-grid">
        <label className="settings-field"><span>Usuario</span>
          <input value={form.username} disabled={editing} minLength={3} maxLength={40} pattern="[A-Za-z0-9._\-]+" required autoComplete="off"
            placeholder="Ej. jperez" title="Letras, números, punto, guion o guion bajo" onChange={event => set({ username: event.target.value })}/>
          {!editing && <small>Se guardará en mayúsculas. Solo letras, números, punto y guiones.</small>}</label>
        <label className="settings-field"><span>Nombre completo</span>
          <input value={form.display_name} maxLength={120} required onChange={event => set({ display_name: event.target.value })}/></label>
        <label className="settings-field"><span>Cargo</span>
          <input value={form.job_title} maxLength={80} placeholder="Ej. Auditor de inventarios" onChange={event => set({ job_title: event.target.value })}/></label>
        <div className="settings-field"><span>Rol</span>
          <Segmented label="Rol" value={form.role} disabled={self} options={[['USUARIO', 'Usuario'], ['ADMIN', 'Administrador']]} onChange={role => set({ role })}/>
          {self && <small>No puedes cambiar tu propio rol.</small>}</div>
        {!editing && <div className="settings-field settings-field-wide"><span>Contraseña temporal</span>
          <div className="settings-password-row">
            <PasswordInput show={show} value={form.password} onChange={password => set({ password })} minLength={8} required autoComplete="new-password"/>
            <button type="button" className="secondary compact-btn" onClick={() => setShow(value => !value)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>{show ? <EyeOff size={14}/> : <Eye size={14}/>}</button>
            <button type="button" className="secondary compact-btn" onClick={() => set({ password: generatePassword() })}><Wand2 size={14}/> Generar</button>
            <CopyButton text={form.password}/>
          </div></div>}
        {editing && <label className="settings-switch settings-field-wide">
          <input type="checkbox" checked={form.active} disabled={self} onChange={event => set({ active: event.target.checked })}/>
          <i aria-hidden="true"/><span><b>Cuenta activa</b><small>{self ? 'No puedes desactivar tu propia cuenta.' : 'Si la desactivas, se cierran sus sesiones y no podrá ingresar.'}</small></span>
        </label>}
      </div>

      <fieldset className="settings-permissions" disabled={isAdmin}>
        <legend>Acceso a módulos</legend>
        <div className="settings-permissions-head">
          <small>{isAdmin ? 'Los administradores acceden a todos los módulos y gestionan usuarios.' : `${form.permissions.length} de ${grantable.length} módulos · Configuración siempre está disponible.`}</small>
          {!isAdmin && <div>
            <button type="button" className="secondary compact-btn" onClick={() => set({ permissions: grantable.map(module => module.key) })}>Todos</button>
            <button type="button" className="secondary compact-btn" onClick={() => set({ permissions: [] })}>Ninguno</button>
          </div>}
        </div>
        {groups.map(group => <div key={group} className="settings-permission-group">
          <span>{group}</span>
          <div>{grantable.filter(module => module.group === group).map(module => {
            const Icon = module.icon;
            const checked = isAdmin || form.permissions.includes(module.key);
            return <label key={module.key} className={`settings-permission${checked ? ' on' : ''}`} style={moduleStyle(module)}>
              <input type="checkbox" checked={checked} onChange={() => toggle(module.key)}/>
              <span className="settings-permission-icon"><Icon size={16}/></span>
              <span>{module.label}</span>
            </label>;
          })}</div>
        </div>)}
      </fieldset>
      {problem && <p className="settings-error" role="alert">{problem}</p>}
    </form>
  </SettingsDialog>;
}

function ResetPasswordDialog({ user, onDone, onClose }) {
  const [password, setPassword] = useState(generatePassword);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState('');

  async function reset() {
    if (password.length < 8) { setProblem('La contraseña temporal debe tener al menos 8 caracteres.'); return; }
    setBusy(true);
    setProblem('');
    try {
      await api(`/api/users/${user.id}/reset-password`, { method: 'POST', body: JSON.stringify({ new_password: password }) });
      setDone(true);
      onDone();
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <SettingsDialog busy={busy} onClose={onClose} title={done ? 'Contraseña restablecida' : `Restablecer la contraseña de ${user.display_name}`}
    description={done ? 'Comparte esta contraseña temporal por un medio seguro.' : 'Se cerrarán sus sesiones abiertas y deberá cambiarla al ingresar.'}
    footer={done ? <button type="button" className="primary" onClick={onClose}>Listo</button> : <>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
      <button type="button" className="primary" disabled={busy} onClick={reset}><KeyRound size={16}/>{busy ? 'Restableciendo…' : 'Restablecer contraseña'}</button>
    </>}>
    <div className="settings-field"><span>Contraseña temporal para @{user.username}</span>
      <div className="settings-password-row">
        <input value={password} readOnly={done} minLength={8} spellCheck={false} autoComplete="off" onChange={event => setPassword(event.target.value)} className="settings-mono"/>
        {!done && <button type="button" className="secondary compact-btn" onClick={() => setPassword(generatePassword())}><Wand2 size={14}/> Generar</button>}
        <CopyButton text={password}/>
      </div>
    </div>
    {!done && <StrengthMeter password={password}/>}
    {problem && <p className="settings-error" role="alert">{problem}</p>}
  </SettingsDialog>;
}

export default function UserManagement({ currentUser, setCurrentUser, setError }) {
  const [users, setUsers] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('TODOS');
  const [editor, setEditor] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const now = useNow(60000);

  const load = useCallback(() => api('/api/users').then(setUsers).catch(error => { setUsers([]); setError(error.message); }), [setError]);
  useEffect(() => { load(); }, [load]);

  const list = users || [];
  const stats = [
    ['Cuentas', list.length],
    ['Activas', list.filter(user => user.active).length],
    ['Administradores', list.filter(user => user.role === 'ADMIN').length],
    ['Con sesión abierta', list.filter(user => user.active_sessions > 0).length],
    ['Clave pendiente', list.filter(user => user.must_change_password).length],
  ];
  const counts = useMemo(() => Object.fromEntries(filters.map(([key, , test]) => [key, list.filter(test).length])), [list]);
  const shown = useMemo(() => {
    const term = normalize(query.trim());
    const test = filters.find(([key]) => key === filter)[2];
    return list.filter(user => test(user) && (!term || [user.display_name, user.username, user.job_title].some(value => normalize(value).includes(term))));
  }, [list, query, filter]);

  function saved(user, temporaryPassword) {
    setEditor(null);
    if (user.id === currentUser.id) setCurrentUser(current => ({ ...current, ...user }));
    setError(temporaryPassword ? `Usuario ${user.username} creado. Comparte la contraseña temporal; deberá cambiarla al ingresar.` : `Usuario ${user.username} actualizado.`);
    load();
  }

  const updateActive = (user, active) => api(`/api/users/${user.id}`, { method: 'PUT', body: JSON.stringify({
    display_name: user.display_name, job_title: user.job_title || '', role: user.role, active, permissions: user.permissions }) });

  const confirmations = {
    sessions: user => ({ title: 'Cerrar sus sesiones', confirmLabel: 'Cerrar sesiones', danger: true,
      message: `${user.display_name} tiene ${user.active_sessions} ${user.active_sessions === 1 ? 'sesión abierta' : 'sesiones abiertas'}. Tendrá que volver a ingresar en todos sus equipos.`,
      run: async () => { const result = await api(`/api/users/${user.id}/sessions/close`, { method: 'POST' }); setError(`Se cerraron ${result.closed} ${result.closed === 1 ? 'sesión' : 'sesiones'} de ${user.username}.`); } }),
    deactivate: user => ({ title: 'Desactivar cuenta', confirmLabel: 'Desactivar', danger: true,
      message: `${user.display_name} no podrá ingresar y se cerrarán sus sesiones. Puedes reactivarla cuando quieras.`,
      run: async () => { await updateActive(user, false); setError(`Cuenta de ${user.username} desactivada.`); } }),
    activate: user => ({ title: 'Reactivar cuenta', confirmLabel: 'Reactivar',
      message: `${user.display_name} podrá volver a ingresar con su contraseña actual.`,
      run: async () => { await updateActive(user, true); setError(`Cuenta de ${user.username} activada.`); } }),
    delete: user => ({ title: 'Eliminar cuenta', confirmLabel: 'Eliminar cuenta', danger: true,
      message: `Se eliminará la cuenta de ${user.display_name} (${user.username}) y perderá el acceso. Su nombre se conserva en el historial de las auditorías.`,
      run: async () => { await api(`/api/users/${user.id}`, { method: 'DELETE' }); setError(`Cuenta de ${user.username} eliminada.`); } }),
  };
  const pending = confirm && confirmations[confirm.kind](confirm.user);

  return <>
    <SettingsCard icon={Users} title="Usuarios y permisos" description="Crea cuentas, define a qué módulos accede cada persona y controla sus sesiones."
      action={<button type="button" className="primary" onClick={() => setEditor('new')}><Plus size={16}/> Nuevo usuario</button>}>
      <div className="settings-stats">{stats.map(([label, value]) => <div key={label}><b>{users ? value : '—'}</b><span>{label}</span></div>)}</div>
      <div className="settings-user-tools">
        <div className="settings-search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nombre, usuario o cargo" aria-label="Buscar usuarios"/></div>
        <div className="settings-chips" role="radiogroup" aria-label="Filtrar cuentas">
          {filters.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={filter === key}
            className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}<em>{counts[key]}</em></button>)}
        </div>
      </div>

      {users == null ? <p className="settings-muted">Consultando usuarios…</p> : <ul className="settings-user-list">
        {shown.map(user => {
          const self = user.id === currentUser.id;
          const access = user.role === 'ADMIN' ? 'Todos los módulos' : `${(user.permissions || []).filter(key => key !== 'settings').length} de ${grantable.length} módulos`;
          return <li key={user.id} className={user.active ? '' : 'inactive'}>
            <Avatar user={user} size={42}/>
            <div className="settings-user-main">
              <b>{user.display_name}{self && <em className="settings-tag">Tú</em>}</b>
              <small>@{user.username}{user.job_title ? ` · ${user.job_title}` : ''}</small>
              <div className="settings-tags">
                <em className={`settings-tag ${user.role === 'ADMIN' ? 'admin' : ''}`}>{user.role === 'ADMIN' ? 'Administrador' : 'Usuario'}</em>
                <em className={`settings-tag ${user.active ? 'ok' : 'off'}`}>{user.active ? 'Activa' : 'Desactivada'}</em>
                {user.must_change_password && <em className="settings-tag warn">Clave pendiente</em>}
                {user.active_sessions > 0 && <em className="settings-tag info">{user.active_sessions} {user.active_sessions === 1 ? 'sesión' : 'sesiones'}</em>}
              </div>
            </div>
            <div className="settings-user-meta">
              <span>{access}</span>
              <small>{user.last_login_at ? `Último ingreso ${timeAgo(user.last_login_at, now)}` : 'Aún no ingresa'}</small>
            </div>
            <div className="settings-user-actions">
              <button type="button" className="secondary compact-btn" onClick={() => setEditor(user)}><Pencil size={14}/> Editar</button>
              {!self && <>
                <button type="button" className="secondary compact-btn" onClick={() => setResetFor(user)}><KeyRound size={14}/> Clave</button>
                {user.active_sessions > 0 && <button type="button" className="secondary compact-btn" onClick={() => setConfirm({ kind: 'sessions', user })}><LogOut size={14}/> Sesiones</button>}
                <button type="button" className="secondary compact-btn" onClick={() => setConfirm({ kind: user.active ? 'deactivate' : 'activate', user })}
                  aria-label={`${user.active ? 'Desactivar' : 'Activar'} a ${user.username}`}><Power size={14}/> {user.active ? 'Desactivar' : 'Activar'}</button>
                <button type="button" className="secondary compact-btn settings-danger-ghost" onClick={() => setConfirm({ kind: 'delete', user })}
                  aria-label={`Eliminar a ${user.username}`}><Trash2 size={14}/></button>
              </>}
            </div>
          </li>;
        })}
        {!shown.length && <li className="settings-empty">Ninguna cuenta coincide con la búsqueda o el filtro.</li>}
      </ul>}
    </SettingsCard>

    {editor && <UserEditor user={editor === 'new' ? null : editor} currentUser={currentUser} onSaved={saved} onClose={() => setEditor(null)}/>}
    {resetFor && <ResetPasswordDialog user={resetFor} onDone={load} onClose={() => setResetFor(null)}/>}
    {pending && <ConfirmDialog title={pending.title} message={pending.message} confirmLabel={pending.confirmLabel} danger={pending.danger}
      onConfirm={async () => { await pending.run(); await load(); }} onClose={() => setConfirm(null)}/>}
  </>;
}
