import React, { useState } from 'react';
import { Clock3, LockKeyhole, LogIn, LogOut } from 'lucide-react';
import { api } from './api';
import { SettingsDialog } from './settingsUi';

function AuthBrand() {
  return <div className="auth-brand">
    <img src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/>
    <span>SISTEMA INTEGRAL DE CONTROL LOGÍSTICO</span>
  </div>;
}

export function LoginScreen({ onLogin, notice = '' }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      onLogin(await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      }));
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setSaving(false);
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <AuthBrand/>
      <div className="auth-heading"><span>Acceso seguro</span><h1>Bienvenido</h1><p>Ingresa tus credenciales para continuar.</p></div>
      <form className="auth-form" onSubmit={submit}>
        {notice && !error && <div className="auth-notice" role="status"><Clock3 size={16}/><span>{notice}</span></div>}
        <label className="field"><span>Usuario</span><input autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} required autoFocus/></label>
        <label className="field"><span>Contraseña</span><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required/></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="primary" type="submit" disabled={saving}>{saving ? 'Ingresando…' : <><LogIn size={17}/> Ingresar</>}</button>
      </form>
      <small className="auth-footer">GRUPO ISAMISA · Plataforma de gestión de inventarios</small>
    </section>
  </main>;
}

export function ChangePasswordScreen({ user, onComplete }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (newPassword !== confirmation) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      onComplete(await api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
      }));
    } catch (changeError) {
      setError(changeError.message);
    } finally {
      setSaving(false);
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <AuthBrand/>
      <div className="auth-heading"><span>¡Bienvenido, {user.display_name}!</span><h1>{user.must_change_password ? 'Actualiza tu contraseña' : 'Cambiar contraseña'}</h1><p>{user.must_change_password ? 'Por seguridad, establece una contraseña personal para activar tu cuenta.' : 'Confirma tu contraseña actual y registra una nueva.'}</p></div>
      <form className="auth-form" onSubmit={submit}>
        {!user.must_change_password && <label className="field"><span>Contraseña actual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required/></label>}
        <label className="field"><span>Nueva contraseña</span><input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required/><small>Mínimo 8 caracteres.</small></label>
        <label className="field"><span>Confirmar nueva contraseña</span><input type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={event => setConfirmation(event.target.value)} required/></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="primary" type="submit" disabled={saving}><LockKeyhole size={17}/>{saving ? 'Guardando…' : 'Guardar y continuar'}</button>
      </form>
    </section>
  </main>;
}

// Aviso del último minuto antes de cerrar la sesión por inactividad.
export function IdleWarning({ seconds, onStay, onLeave }) {
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <SettingsDialog title="¿Sigues ahí?" onClose={onStay}
    description="Por seguridad, la sesión se cierra cuando no hay actividad."
    footer={<>
      <button type="button" className="secondary" onClick={onLeave}><LogOut size={16}/> Cerrar sesión</button>
      <button type="button" className="primary" autoFocus onClick={onStay}>Seguir conectado</button>
    </>}>
    <div className="idle-warning">
      <span className="idle-warning-clock" aria-hidden="true"><Clock3 size={22}/></span>
      <p role="timer" aria-live="off">Tu sesión se cerrará en <b>{clock}</b>. Lo que ya guardaste no se pierde.</p>
    </div>
  </SettingsDialog>;
}
