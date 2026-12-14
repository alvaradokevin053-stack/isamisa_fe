import React, { useEffect, useState } from 'react';
import { KeyRound, Plus, Save, Trash2, UserRound, Users } from 'lucide-react';
import { api } from './api';

const moduleOptions = [
  ['dashboard', 'Dashboard 360°'],
  ['master_data', 'Data maestras'],
  ['warehouses', 'Almacenes'],
  ['audits', 'Auditorías'],
  ['receipts', 'Recepciones'],
  ['labels', 'Etiquetas QR'],
  ['reports', 'Reportes e históricos'],
  ['settings', 'Configuración']
];

const emptyUser = () => ({
  username: '',
  display_name: '',
  job_title: '',
  role: 'USUARIO',
  active: true,
  permissions: [],
  password: ''
});

export default function UserManagement({ currentUser, setCurrentUser }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyUser);
  const [editingId, setEditingId] = useState(null);
  const [resetPasswords, setResetPasswords] = useState({});
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadUsers() {
    if (currentUser.role === 'ADMIN') setUsers(await api('/api/users'));
  }

  useEffect(() => {
    loadUsers().catch(error => setMessage(error.message));
  }, [currentUser.role]);

  function startEdit(user) {
    setEditingId(user.id);
    setForm({
      username: user.username,
      display_name: user.display_name,
      job_title: user.job_title || '',
      role: user.role,
      active: user.active,
      permissions: user.permissions || [],
      password: ''
    });
    setMessage('');
  }

  function togglePermission(permission) {
    setForm(value => ({
      ...value,
      permissions: value.permissions.includes(permission)
        ? value.permissions.filter(item => item !== permission)
        : [...value.permissions, permission]
    }));
  }

  async function saveUser(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (editingId) {
        const updated = await api(`/api/users/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            display_name: form.display_name,
            job_title: form.job_title,
            role: form.role,
            active: form.active,
            permissions: form.permissions
          })
        });
        if (updated.id === currentUser.id) setCurrentUser(updated);
        setMessage('Usuario actualizado.');
      } else {
        await api('/api/users', { method: 'POST', body: JSON.stringify(form) });
        setMessage('Usuario creado. Deberá cambiar la contraseña temporal al ingresar.');
      }
      setForm(emptyUser());
      setEditingId(null);
      await loadUsers();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function changeOwnPassword(event) {
    event.preventDefault();
    setMessage('');
    if (newPassword !== confirmPassword) {
      setMessage('La confirmación de contraseña no coincide.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Tu contraseña se actualizó correctamente.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(user) {
    const password = resetPasswords[user.id] || '';
    setMessage('');
    if (password.length < 8) {
      setMessage('La contraseña temporal debe tener al menos 8 caracteres.');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/users/${user.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: password })
      });
      setResetPasswords(value => ({ ...value, [user.id]: '' }));
      setMessage(`Se restableció la contraseña de ${user.username}. Deberá cambiarla al ingresar.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteUser(user) {
    if (!window.confirm(`¿Eliminar la cuenta de ${user.display_name} (${user.username})? Se cerrarán sus sesiones y perderá el acceso.`)) return;

    setBusy(true);
    setMessage('');
    try {
      await api(`/api/users/${user.id}`, { method: 'DELETE' });
      setUsers(value => value.filter(account => account.id !== user.id));
      setResetPasswords(value => {
        const remaining = { ...value };
        delete remaining[user.id];
        return remaining;
      });
      if (editingId === user.id) {
        setEditingId(null);
        setForm(emptyUser());
      }
      setMessage(`Se eliminó la cuenta de ${user.username}.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="user-settings">
    <section className="panel">
      <div className="panel-title"><div><h2>Mi cuenta</h2><p>Actualiza tu contraseña de acceso.</p></div><UserRound size={18}/></div>
      <form className="user-password-form" onSubmit={changeOwnPassword}>
        <label className="field"><span>Contraseña actual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required/></label>
        <label className="field"><span>Nueva contraseña</span><input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required/></label>
        <label className="field"><span>Confirmar nueva contraseña</span><input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required/></label>
        <button className="primary" type="submit" disabled={busy}><KeyRound size={16}/> Cambiar contraseña</button>
      </form>
    </section>

    {currentUser.role === 'ADMIN' && <section className="panel">
      <div className="panel-title"><div><h2>Usuarios y permisos</h2><p>Crea cuentas y limita los módulos visibles y sus operaciones.</p></div><Users size={18}/></div>
      <form className="user-admin-form" onSubmit={saveUser}>
        <h3>{editingId ? 'Editar usuario' : 'Crear usuario'}</h3>
        <div className="form-grid">
          <label className="field"><span>Usuario</span><input value={form.username} disabled={Boolean(editingId)} minLength={3} maxLength={40} pattern="[A-Za-z0-9._-]+" onChange={event => setForm({ ...form, username: event.target.value })} required/></label>
          <label className="field"><span>Nombre completo</span><input value={form.display_name} maxLength={120} onChange={event => setForm({ ...form, display_name: event.target.value })} required/></label>
          <label className="field"><span>Cargo</span><input value={form.job_title} maxLength={80} onChange={event => setForm({ ...form, job_title: event.target.value })}/></label>
          <label className="field"><span>Rol</span><select value={form.role} disabled={editingId === currentUser.id} onChange={event => setForm({ ...form, role: event.target.value })}><option value="USUARIO">Usuario</option><option value="ADMIN">Administrador</option></select></label>
          {!editingId && <label className="field"><span>Contraseña temporal</span><input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} required/></label>}
          {editingId && <label className="user-active-toggle"><input type="checkbox" checked={form.active} disabled={editingId === currentUser.id} onChange={event => setForm({ ...form, active: event.target.checked })}/> Cuenta activa</label>}
        </div>
        <div className="user-permissions"><b>Acceso a módulos</b><div>{moduleOptions.map(([id, label]) => <label key={id}><input type="checkbox" checked={form.role === 'ADMIN' || form.permissions.includes(id)} disabled={form.role === 'ADMIN'} onChange={() => togglePermission(id)}/>{label}</label>)}</div></div>
        <div className="form-actions"><button className="primary" type="submit" disabled={busy}><Save size={16}/>{editingId ? 'Guardar cambios' : <><Plus size={16}/> Crear usuario</>}</button>{editingId && <button className="secondary" type="button" onClick={() => { setEditingId(null); setForm(emptyUser()); }}>Cancelar</button>}</div>
      </form>
      <div className="user-list">
        <h3>Cuentas registradas</h3>
        {users.map(user => <article className="user-list-row" key={user.id}>
          <div className="user-list-info"><b>{user.display_name}</b><span>{user.username} · {user.job_title || user.role}</span><small>{user.permissions.length} módulos · {user.active ? 'Activa' : 'Desactivada'}</small></div>
          <div className="user-list-actions">
            <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => startEdit(user)}>Editar</button>
            {user.id !== currentUser.id && <>
              <div className="user-reset-control"><input type="password" minLength={8} autoComplete="new-password" aria-label={`Nueva contraseña temporal para ${user.username}`} placeholder="Clave temporal" value={resetPasswords[user.id] || ''} onChange={event => setResetPasswords(value => ({ ...value, [user.id]: event.target.value }))}/><button type="button" className="secondary compact-btn" disabled={busy} onClick={() => resetPassword(user)}>Restablecer</button></div>
              <button type="button" className="secondary compact-btn user-delete-button" aria-label={`Eliminar usuario ${user.username}`} disabled={busy} onClick={() => deleteUser(user)}><Trash2 size={14}/> Eliminar</button>
            </>}
          </div>
        </article>)}
      </div>
    </section>}
    {message && <div className="user-feedback" role="status">{message}</div>}
  </div>;
}
