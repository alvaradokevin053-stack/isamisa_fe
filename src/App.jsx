import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Building2, CheckCircle2, ClipboardList, Layers, TrendingDown, TrendingUp, Download, FileSpreadsheet, LogOut, PackageCheck, PanelLeftClose, Plus, RefreshCw, Search, Settings, ShieldCheck, SlidersHorizontal, Warehouse } from 'lucide-react';
import { api, apiUpload, SESSION_EXPIRED_EVENT } from './api';
import { CommandPalette, ModuleIllustration, Notice, shortcut, Sidebar, Topbar, useRipple, useSpotlight } from './AppShell';
import { firstName, greeting, messageTone, moduleByLabel, modules, moduleStyle, readPrefs, writePrefs } from './moduleTheme';
import { ChangePasswordScreen, IdleWarning, LoginScreen } from './AuthScreens';
import { announceSignOut, clearTabSession, DEFAULT_IDLE_MINUTES, hasTabSession, markTabSession, otherTabIsSignedIn, recordActivity, useIdleTimeout, useSessionChannel } from './sessionGuard';
import SettingsModule from './SettingsModule';
import MasterData from './MasterData';
import WarehouseStockList from './WarehouseStockList';
const ManagementDashboard = lazy(() => import('./ManagementDashboard'));

const AuditModule = lazy(() => import('./AuditModule'));
const LabelModule = lazy(() => import('./LabelModule'));

const nav = modules.map(module => [module.label, module.icon, module.key]);
function App() {
  const [section, setSection] = useState('Dashboard 360°');
  const [auditTab, setAuditTab] = useState('inicio');
  const [menuOpen, setMenuOpen] = useState(false);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [audits, setAudits] = useState([]);
  const [error, setError] = useState('');
  const [selectedAudit, setSelectedAudit] = useState(null);
  const [auditLines, setAuditLines] = useState([]);
  const [auditSummary, setAuditSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [auditForm, setAuditForm] = useState({number:'',warehouse_id:'',subwarehouse_id:'',period:new Date().toISOString().slice(0,7),responsible:'',audit_type:'GENERAL',observations:''});
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [idleMinutes, setIdleMinutes] = useState(DEFAULT_IDLE_MINUTES);
  const [loginNotice, setLoginNotice] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [dashboardRefresh, setDashboardRefresh] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [welcomeNote, setWelcomeNote] = useState('');
  const [connection, setConnection] = useState('online');
  const [lastSync, setLastSync] = useState(null);
  const [prefs, setPrefs] = useState({});
  const [settingsTab, setSettingsTab] = useState('perfil');
  useRipple();
  useSpotlight();

  function hasAccess(module) {
    return currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes(module);
  }

  async function refresh() {
    if (!currentUser || currentUser.must_change_password) return;
    setLoading(true); setError('');
    try {
      const sectionModule = nav.find(([label])=>label===section)?.[2];
      const canLoadSection = sectionModule && hasAccess(sectionModule);
      const needsWarehouses = canLoadSection && ['master_data','warehouses','audits','labels','reports'].includes(sectionModule);
      const needsProducts = canLoadSection && ['master_data','audits','labels'].includes(sectionModule);
      const needsAudits = canLoadSection && sectionModule === 'audits';
      const [w,p,a] = await Promise.all([
        needsWarehouses ? api('/api/warehouses') : Promise.resolve(null),
        needsProducts ? api('/api/products') : Promise.resolve(null),
        needsAudits ? api('/api/audits') : Promise.resolve(null)
      ]);
      if (w) setWarehouses(w);
      if (p) setProducts(p);
      if (a) setAudits(a);
      markSynced();
    } catch(e) {
      if (isConnectionError(e)) {
        setConnection('offline');
        setError('No se pudo conectar con el servidor. Revisa tu conexión; los datos se actualizarán cuando vuelva.');
      } else setError(e.message);
    }
    finally { setLoading(false); }
  }
  const markSynced = useCallback(() => { setLastSync(Date.now()); setConnection('online'); }, []);
  // Consulta liviana al servidor: confirma la conexión y mide el tiempo de respuesta.
  const checkServer = useCallback(async () => {
    const started = performance.now();
    try {
      const health = await api('/api/health');
      setConnection('online');
      return { ok: true, latency: Math.round(performance.now() - started), ...health };
    } catch (error) {
      setConnection('offline');
      return { ok: false, latency: null, message: error.message };
    }
  }, []);
  // Al abrir la página: si se había cerrado (no hay marca de esta pestaña ni otra pestaña con la sesión abierta),
  // la sesión anterior se descarta y se pide ingresar de nuevo. Recargar la página conserva la sesión.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!hasTabSession() && !(await otherTabIsSignedIn())) {
          await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
          return;
        }
        const user = await api('/api/auth/me');
        if (!active) return;
        markTabSession();
        startSession(user);
      } catch (error) {
        if (!active) return;
        clearTabSession();
        if (error.status !== 401) setError(`No se pudo verificar el acceso: ${error.message}`);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (currentUser && !currentUser.must_change_password) refresh();
  }, [currentUser?.id, currentUser?.must_change_password, section]);
  // Cada usuario conserva en este navegador sus preferencias: menú, módulo de inicio, animaciones y actualización automática.
  useEffect(() => {
    if (!currentUser?.id) return;
    const saved = readPrefs(currentUser);
    setPrefs(saved);
    setSidebarCollapsed(Boolean(saved.collapsed));
    const start = saved.startModule && saved.startModule !== 'last' ? saved.startModule : saved.section;
    if (start && nav.some(([label]) => label === start)) setSection(start);
  }, [currentUser?.id]);
  const updatePrefs = useCallback(patch => {
    setPrefs(current => ({ ...current, ...patch }));
    if (currentUser?.id) writePrefs(currentUser, patch);
  }, [currentUser?.id]);
  useEffect(() => { if (currentUser?.id) writePrefs(currentUser, { section }); }, [currentUser?.id, section]);
  const toggleSidebar = useCallback(() => setSidebarCollapsed(value => {
    if (currentUser?.id) writePrefs(currentUser, { collapsed: !value });
    return !value;
  }), [currentUser?.id]);
  useEffect(() => {
    function keys(event) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key === 'k') { event.preventDefault(); setPaletteOpen(value => !value); }
      else if (key === 'b' && window.matchMedia('(min-width: 901px)').matches) { event.preventDefault(); toggleSidebar(); }
    }
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [toggleSidebar]);
  // Verifica el servidor cada minuto y cuando el equipo recupera o pierde la red.
  const refreshRef = useRef(null);
  useEffect(() => {
    if (!currentUser?.id || currentUser.must_change_password) return undefined;
    let previous = 'online';
    async function heartbeat() {
      if (document.hidden) return;
      const result = await checkServer();
      if (result.ok && previous === 'offline') refreshRef.current?.();
      previous = result.ok ? 'online' : 'offline';
    }
    const lost = () => { previous = 'offline'; setConnection('offline'); };
    const timer = setInterval(heartbeat, 60000);
    window.addEventListener('online', heartbeat);
    window.addEventListener('offline', lost);
    return () => { clearInterval(timer); window.removeEventListener('online', heartbeat); window.removeEventListener('offline', lost); };
  }, [currentUser?.id, currentUser?.must_change_password, checkServer]);
  // Actualización automática elegida en Preferencias.
  useEffect(() => {
    const minutes = Number(prefs.autoRefresh || 0);
    if (!currentUser?.id || !minutes) return undefined;
    const timer = setInterval(() => { if (!document.hidden) refreshRef.current?.(); }, minutes * 60000);
    return () => clearInterval(timer);
  }, [currentUser?.id, prefs.autoRefresh]);
  const closeError = useCallback(() => setError(''), []);
  const closeWelcome = useCallback(() => setWelcomeNote(''), []);
  useEffect(() => {
    if (!currentUser || currentUser.must_change_password) return;
    const available = nav.find(([label, , module]) => module === 'settings' || hasAccess(module));
    if (!nav.some(([label, , module]) => label === section && (module === 'settings' || hasAccess(module)))) {
      setSection(available?.[0] || 'Configuración');
    }
  }, [currentUser?.id, currentUser?.permissions, currentUser?.role, section]);

  async function uploadFile(path, file) { const fd=new FormData(); fd.append('file',file); return apiUpload(path,fd); }
  async function openAudit(a) { try { const [l,s]=await Promise.all([api(`/api/audits/${a.id}/lines`),api(`/api/audits/${a.id}/summary`)]);setSelectedAudit({...a,closed_at:a.closed_at||s.closed_at});setAuditLines(l);setAuditSummary(s);return l;}catch(e){setError(e.message);return false} }
  async function openDashboardAudit(row) {
    const registered = await api('/api/audits').catch(error => {setError(error.message);return [];});
    const audit = registered.find(item => item.id === row.id);
    if (audit && await openAudit(audit)) {
      setAuditTab('flujo');
      setSection('Toma de inventario');
    }
  }
  async function countLine(line,qty,reason,notes,condition='NORMAL',location_code='',aisle='',shelf='',count_confirmed=false,lot='') { const physicalQty=Number(qty);if(qty===''||qty==null||!Number.isFinite(physicalQty)||physicalQty<0){setError('Ingresa un conteo físico válido.');return false;}const difference=physicalQty-Number(line.system_qty);const automaticReason=difference<0?'FALTANTE':difference>0?'SOBRANTE':'';try{await api(`/api/audit-lines/${line.id}`,{method:'PUT',body:JSON.stringify({physical_qty:physicalQty,reason:reason||automaticReason,notes,condition,location_code,lot,aisle:'',shelf:'',count_confirmed})});setError(count_confirmed?'Conformidad guardada.':'Conteo guardado.');await openAudit(selectedAudit);return true;}catch(e){setError(e.message);return false} }
  async function submit(path, body, reset) {
    setError('');
    try { await api(path,{method:'POST',body:JSON.stringify(body)}); reset(); await refresh(); }
    catch(e) { setError(e.message); }
  }

  function startSession(user) {
    if (user.session_idle_minutes) setIdleMinutes(user.session_idle_minutes);
    setLoginNotice('');
    recordActivity();
    setCurrentUser(user);
  }
  // Limpia todo lo de la sesión en esta pestaña; `notice` explica en el ingreso por qué se cerró.
  function endSession(notice = '') {
    clearTabSession();
    setCurrentUser(null);
    setWelcomeNote('');
    setPrefs({});
    setLastSync(null);
    setSettingsTab('perfil');
    setSection('Dashboard 360°');
    setWarehouses([]);
    setProducts([]);
    setAudits([]);
    setSelectedAudit(null);
    setAuditLines([]);
    setAuditSummary(null);
    setPaletteOpen(false);
    setMenuOpen(false);
    setError('');
    setLoginNotice(notice);
  }
  async function signOut() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      announceSignOut('manual');
      endSession();
    } catch (logoutError) {
      setError(`No se pudo cerrar la sesión: ${logoutError.message}`);
    }
  }
  const idleNotice = `Tu sesión se cerró tras ${idleMinutes} ${idleMinutes === 1 ? 'minuto' : 'minutos'} sin actividad. Ingresa nuevamente para continuar.`;
  async function expireForInactivity() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    announceSignOut('idle');
    endSession(idleNotice);
  }
  const signedIn = Boolean(currentUser);
  const [idleSeconds, stayConnected] = useIdleTimeout(signedIn, idleMinutes, expireForInactivity);
  // Otra pestaña cerró la sesión: esta también vuelve al ingreso.
  useSessionChannel(signedIn, reason => endSession(reason === 'idle' ? idleNotice : 'La sesión se cerró en otra pestaña. Ingresa nuevamente.'));
  // El servidor rechazó la sesión (venció o se cerró desde otro equipo).
  const endSessionRef = useRef(endSession);
  endSessionRef.current = endSession;
  useEffect(() => {
    if (!signedIn) return undefined;
    const expired = () => endSessionRef.current('Tu sesión expiró o se cerró desde otro equipo. Ingresa nuevamente.');
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, [signedIn]);
  const idleDialog = idleSeconds != null && <IdleWarning seconds={idleSeconds} onStay={stayConnected} onLeave={signOut}/>;

  if (authLoading) return <main className="auth-page"><div className="auth-loading">Verificando acceso…</div></main>;
  const welcomeText = user => {
    const count = user.role === 'ADMIN' ? modules.length : modules.filter(module => module.key === 'settings' || user.permissions?.includes(module.key)).length;
    return `Tienes acceso a ${count} ${count === 1 ? 'módulo' : 'módulos'}. Pulsa ${shortcut('K')} para saltar entre ellos o ${shortcut('B')} para contraer el menú.`;
  };
  if (!currentUser) return <LoginScreen notice={loginNotice} onLogin={user => { markTabSession(); startSession(user); setError(''); if (!user.must_change_password) setWelcomeNote(welcomeText(user)); }}/>;
  if (currentUser.must_change_password) return <>
    <ChangePasswordScreen user={currentUser} onComplete={user => { setCurrentUser(current => ({ ...current, ...user })); setWelcomeNote(welcomeText(user)); }}/>
    {idleDialog}
  </>;

  const visibleNav = nav.filter(([, , module]) => module === 'settings' || hasAccess(module));
  const visibleModules = modules.filter(module => visibleNav.some(([label]) => label === module.label));
  const activeModule = moduleByLabel(section);
  const sync = { state: loading ? 'syncing' : connection, lastSync };
  const tone = messageTone(error);
  const goTo = label => { setSection(label); if (label === 'Toma de inventario') setAuditTab('inicio'); setMenuOpen(false); };
  const openSettings = tab => { setSettingsTab(tab); goTo('Configuración'); };
  const refreshCurrent = () => section === 'Dashboard 360°' ? setDashboardRefresh(value => value + 1)
    : section === 'Configuración' ? checkServer().then(result => { if (result.ok) markSynced(); }) : refresh();
  refreshRef.current = refreshCurrent;
  const paletteItems = visibleModules.map(module => ({ ...module, current: module.label === section, run: () => goTo(module.label) }));
  const paletteActions = [
    { label: sidebarCollapsed ? 'Expandir el menú lateral' : 'Contraer el menú lateral', description: `Atajo ${shortcut('B')}`, icon: PanelLeftClose, run: toggleSidebar },
    { label: 'Actualizar datos', description: `Vuelve a consultar ${section}`, icon: RefreshCw, run: refreshCurrent },
    { label: 'Mi perfil', description: 'Nombre, cargo y accesos de tu cuenta', icon: Settings, run: () => openSettings('perfil') },
    { label: 'Seguridad y contraseña', description: 'Cambia tu contraseña y revisa tus sesiones', icon: ShieldCheck, run: () => openSettings('seguridad') },
    { label: 'Preferencias', description: 'Módulo de inicio, menú, animaciones y actualización automática', icon: SlidersHorizontal, run: () => openSettings('preferencias') },
    { label: 'Cerrar sesión', description: 'Salir del sistema en este navegador', icon: LogOut, run: signOut },
  ];
  return <div className={`shell ${sidebarCollapsed?'sidebar-collapsed':''}${prefs.reduceMotion?' reduce-motion':''}`} data-module={activeModule.key} style={moduleStyle(activeModule)}>
    <Sidebar items={visibleModules} section={section} onSelect={goTo} collapsed={sidebarCollapsed} onToggle={toggleSidebar}
      open={menuOpen} onClose={() => setMenuOpen(false)} user={currentUser} onAccount={() => openSettings('perfil')} onSignOut={signOut}/>
    <main className="main">
      <Topbar module={activeModule} user={currentUser} sync={sync} loading={loading} onRefresh={refreshCurrent}
        onMenu={() => setMenuOpen(!menuOpen)} menuOpen={menuOpen} onSignOut={signOut} onPalette={() => setPaletteOpen(true)}/>
      <div className="notice-stack" aria-live="polite">
        {error ? <Notice message={error} tone={tone} onClose={closeError}/> : welcomeNote ? <Notice message={welcomeNote} tone="info" title={`${greeting()}, ${firstName(currentUser)}`} onClose={closeWelcome}/> : null}
      </div>
      {idleDialog}
      <CommandPalette open={paletteOpen} items={paletteItems} actions={paletteActions} onClose={() => setPaletteOpen(false)}/>
      <div className="content">
<div className="module-enter" key={section}>
        {section==='Dashboard 360°' && hasAccess('dashboard') && <Suspense fallback={<div className="module-loading" role="status">Cargando dashboard…</div>}><ManagementDashboard refreshToken={dashboardRefresh} onSynced={markSynced} openAudit={hasAccess('audits')?openDashboardAudit:null} canViewPhotos={hasAccess('master_data')||hasAccess('audits')}/></Suspense>}
        {section==='Almacenes' && hasAccess('warehouses') && <WarehouseModule warehouses={warehouses} refresh={refresh} setError={setError}/>}
        {section==='Data maestras' && hasAccess('master_data') && <MasterData products={products} warehouses={warehouses} refresh={refresh} uploadFile={uploadFile} setError={setError}/>}
        {section==='Toma de inventario' && hasAccess('audits') && <Suspense fallback={<div className="module-loading" role="status">Cargando tomas de inventario…</div>}><AuditModule tab={auditTab} setTab={setAuditTab} warehouses={warehouses} audits={audits} products={products} refresh={refresh} uploadFile={uploadFile} setError={setError} selectedAudit={selectedAudit} auditLines={auditLines} auditSummary={auditSummary} openAudit={openAudit} countLine={countLine} submit={submit} auditForm={auditForm} setAuditForm={setAuditForm} isAdmin={currentUser.role==='ADMIN'}/></Suspense>}
        {section==='Reportes e históricos' && hasAccess('reports') && <ReportsModule warehouses={warehouses} setError={setError}/>}
        {section==='Recepciones' && <section className="panel module-empty-state"><ModuleIllustration kind="truck" size={230}/><div><span className="soon-chip">Próximamente</span><h2>Recepciones de mercancía</h2><p>Aquí registrarás cada ingreso a los almacenes: guía, proveedor, productos recibidos y diferencias contra la orden. Este módulo aún no guarda operaciones en la base de datos.</p><ul className="feature-list"><li><PackageCheck size={16}/> Ingreso por guía y proveedor</li><li><CheckCircle2 size={16}/> Verificación contra la orden de compra</li><li><Warehouse size={16}/> Ubicación directa en almacén o subalmacén</li></ul></div></section>}
        {section==='Etiquetas QR' && hasAccess('labels') && <Suspense fallback={<div className="module-loading" role="status">Cargando etiquetas…</div>}><LabelModule warehouses={warehouses} products={products} setError={setError}/></Suspense>}
        {section==='Configuración' && <SettingsModule tab={settingsTab} setTab={setSettingsTab} currentUser={currentUser} setCurrentUser={setCurrentUser}
          modules={visibleModules} prefs={prefs} updatePrefs={updatePrefs} sidebarCollapsed={sidebarCollapsed} toggleSidebar={toggleSidebar}
          sync={sync} checkServer={checkServer} onSynced={markSynced} setError={setError} signOut={signOut} onOpenModule={goTo} idleMinutes={idleMinutes}/>}
      </div>
      </div>
      <footer>GRUPO ISAMISA · Sistema Integral de Gestión de Inventarios <span>Entorno de desarrollo</span></footer>
    </main>
  </div>;
}

function WarehouseModule({warehouses,refresh,setError}) {
  const [subs,setSubs]=useState([]),[query,setQuery]=useState(''),[viewList,setViewList]=useState(false),[showForm,setShowForm]=useState(false),[editing,setEditing]=useState(null),[editSub,setEditSub]=useState(null);
  const [form,setForm]=useState({code:'',name:'',hasSub:false,subNames:['']});
  async function loadSubs(){try{setSubs(await api('/api/subwarehouses'))}catch(e){setError(e.message)}}
  useEffect(()=>{loadSubs()},[warehouses]);
  const nextCentralCode=()=>String(Math.max(1000,...warehouses.map(w=>Number(w.code)||0))+1);
  const nextSubNum=(parentCode)=>Math.max(0,...subs.filter(x=>String(x.code||'').startsWith(`${parentCode}-`)).map(x=>{const m=(x.code||'').match(/-(\d+)$/);return m?Number(m[1]):0}))+1;
  const reset=()=>{setForm({code:'',name:'',hasSub:false,subNames:['']});setEditing(null);setEditSub(null);setShowForm(false)};
  function openNew(){reset();setForm(f=>({...f,code:nextCentralCode()}));setShowForm(true)}
  function openEditCentral(w){setEditing(w);setForm({code:w.code,name:w.name,hasSub:false,subNames:['']});setShowForm(true);setViewList(false)}
  function openEditSub(x){setEditSub(x);setForm({code:x.code,name:x.name,hasSub:false,subNames:['']});setShowForm(true);setViewList(false)}
  async function save(e){e.preventDefault();setError('');try{
    if(editSub){await api(`/api/subwarehouses/${editSub.id}`,{method:'PUT',body:JSON.stringify({warehouse_id:editSub.warehouse_id,code:'',name:form.name.trim()})});}
    else {let parentId=editing?.id;if(editing){await api(`/api/warehouses/${editing.id}`,{method:'PUT',body:JSON.stringify({code:editing.code,name:form.name.trim()})});}else{const w=await api('/api/warehouses',{method:'POST',body:JSON.stringify({code:'',name:form.name.trim()})});parentId=w.id;}
      if(form.hasSub){const parentCode=editing?.code||form.code;let n=nextSubNum(parentCode);for(const nm of form.subNames.map(x=>x.trim()).filter(Boolean)){await api('/api/subwarehouses',{method:'POST',body:JSON.stringify({warehouse_id:Number(parentId),code:'',name:nm})});n++;}}
    }
    setError('Registro guardado.');reset();await refresh();await loadSubs();
  }catch(err){setError(err.message)}}
  async function exportDM(fmt='csv'){const rows=[['Código','Código principal','Nombre','Tipo','Estado','Fecha de creación','Última modificación']];warehouses.forEach(w=>{rows.push([w.code,'',w.name,'Principal',w.active?'Activo':'Inactivo','','']);subs.filter(x=>x.warehouse_id===w.id).forEach(x=>rows.push([x.code,w.code,x.name,'Subalmacén',x.active&&w.active?'Activo':'Inactivo','','']))});if(fmt==='xlsx'){try{const XLSX=await import('xlsx');const ws=XLSX.utils.aoa_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'DM Almacenes');XLSX.writeFile(wb,'DM_Almacenes.xlsx')}catch(error){setError(`No se pudo exportar el maestro de almacenes: ${error.message}`)}}else{const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='DM_Almacenes.csv';a.click();URL.revokeObjectURL(url)}}
  async function statusCentral(w){try{await api(`/api/warehouses/${w.id}/status`,{method:'PATCH'});await refresh();await loadSubs()}catch(e){setError(e.message)}}
  async function statusSub(x){try{await api(`/api/subwarehouses/${x.id}/status`,{method:'PATCH'});await loadSubs()}catch(e){setError(e.message)}}
  const activeCentrals=warehouses.filter(w=>w.active).length, activeSubs=subs.filter(x=>x.active).length;
  return <section className='warehouse-module'><section className='panel'><div className='warehouse-searchbar'><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder='Buscar por código, nombre o palabra clave'/></div>
    <div className='valuation-kpis warehouse-kpis'>
      <div className='value-card'><i className='kpi-icon'><Building2 size={18}/></i><span>Almacenes principales</span><strong>{warehouses.length}</strong><small>{warehouses.length-activeCentrals ? `${warehouses.length-activeCentrals} inactivos` : 'Todos activos'}</small></div>
      <div className='value-card'><i className='kpi-icon'><CheckCircle2 size={18}/></i><span>Principales activos</span><strong>{activeCentrals}</strong><small>{warehouses.length ? `${Math.round(activeCentrals/warehouses.length*100)} % del total` : 'Sin registros'}</small></div>
      <div className='value-card'><i className='kpi-icon'><Boxes size={18}/></i><span>Subalmacenes</span><strong>{subs.length}</strong><small>{subs.length-activeSubs ? `${subs.length-activeSubs} inactivos` : 'Todos activos'}</small></div>
      <div className='value-card'><i className='kpi-icon'><Warehouse size={18}/></i><span>Subalmacenes activos</span><strong>{activeSubs}</strong><small>{subs.length ? `${Math.round(activeSubs/subs.length*100)} % del total` : 'Sin registros'}</small></div>
    </div>
    <div className='action-tiles'>
      <button type='button' className='action-tile featured' onClick={openNew}><span className='action-art'><Plus size={22}/></span><span><b>Registrar almacén</b><small>Crea un principal y sus subalmacenes</small></span></button>
      <button type='button' className='action-tile' onClick={()=>setViewList(true)}><span className='action-art'><Boxes size={22}/></span><span><b>Ver lista de almacenes</b><small>Edita, activa o revisa el stock</small></span></button>
      <button type='button' className='action-tile' onClick={()=>exportDM('xlsx')}><span className='action-art'><FileSpreadsheet size={22}/></span><span><b>Descargar DM Excel</b><small>Maestro de almacenes en .xlsx</small></span></button>
      <button type='button' className='action-tile' onClick={()=>exportDM('csv')}><span className='action-art'><Download size={22}/></span><span><b>Descargar DM CSV</b><small>Formato plano para otros sistemas</small></span></button>
    </div></section>
    {viewList && <WarehouseStockList warehouses={warehouses} subs={subs} query={query} setQuery={setQuery}
      onClose={() => setViewList(false)}
      onEdit={(sub, warehouse) => sub ? openEditSub(sub) : openEditCentral(warehouse)}
      onStatus={(sub, warehouse) => sub ? statusSub(sub) : statusCentral(warehouse)}/>}
    {showForm && <div className="warehouse-modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)reset()}}>
      <section className="warehouse-modal compact-warehouse-form">
        <div className="warehouse-modal-header"><h2>{editSub?'Editar subalmacén':editing?'Editar almacén principal':'Registrar almacén'}</h2><button className="icon-button" type="button" onClick={reset}>×</button></div>
        <form onSubmit={save}>
          {editSub ? <div className="form-grid"><Field label="Código" value={editSub.code} onChange={()=>{}}/><Field label="Nombre del subalmacén *" value={form.name} onChange={v=>setForm({...form,name:v})}/></div> : <>
            <div className="form-grid"><Field label="Código automático" value={editing?.code||form.code} onChange={()=>{}}/><Field label="Nombre del almacén principal *" value={form.name} onChange={v=>setForm({...form,name:v})} placeholder="Almacén principal"/></div>
            {!editing && <label className="field warehouse-yesno"><span>¿Cuenta con subalmacén?</span><div className="warehouse-toggle"><button type="button" className={form.hasSub?'selected':''} onClick={()=>setForm({...form,hasSub:true})}>Sí</button><button type="button" className={!form.hasSub?'selected':''} onClick={()=>setForm({...form,hasSub:false,subNames:['']})}>No</button></div></label>}
            {form.hasSub&&!editing && <div className="warehouse-subform"><h3>Subalmacenes</h3>{form.subNames.map((nm,i)=><div className="sub-entry-row" key={i}><Field label={`Código automático ${i+1}`} value={`${form.code}-${nextSubNum(form.code)+i}`} onChange={()=>{}}/><Field label="Nombre *" value={nm} onChange={v=>setForm(f=>({...f,subNames:f.subNames.map((n,j)=>j===i?v:n)}))} placeholder="Nombre del subalmacén"/><button type="button" className="secondary compact-btn" onClick={()=>setForm(f=>({...f,subNames:f.subNames.filter((_,j)=>j!==i)}))} disabled={form.subNames.length===1}>×</button></div>)}<button type="button" className="secondary compact-btn" onClick={()=>setForm(f=>({...f,subNames:[...f.subNames,'']}))}><Plus size={15}/> Agregar subalmacén</button></div>}
          </>}
          <div className="warehouse-modal-footer"><button type="button" className="secondary" onClick={reset}>Cancelar</button><button type="submit" className="primary">Guardar</button></div>
        </form>
      </section>
    </div>}
  </section>;
}

function ReportsModule({warehouses,setError}) {
 const [warehouse,setWarehouse]=useState(''),[period,setPeriod]=useState(''),[data,setData]=useState(null),[busy,setBusy]=useState(false);
 async function run(){setBusy(true);try{const qs=new URLSearchParams();if(warehouse)qs.set('warehouse_id',warehouse);if(period)qs.set('period',period);setData(await api(`/api/dashboard/analysis?${qs.toString()}`));}catch(e){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{run()},[]);
 const renderRows=(items,kind)=>items.map(x=>[x.code,x.description,x.family,x.units,Number(x.value||0).toLocaleString('es-PE',{minimumFractionDigits:2}),kind]);
 const money=value=>Number(value||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
 const total=items=>(items||[]).reduce((sum,x)=>sum+Number(x.value||0),0);
 const shortTotal=total(data?.top_shortages), overTotal=total(data?.top_surpluses);
 return <section className="panel reports-panel"><PanelTitle title="Diferencias valorizadas" subtitle="Faltantes y sobrantes de las auditorías, por almacén y periodo." icon={FileSpreadsheet}/>
  <div className="form-grid report-filter"><label className="field"><span>Almacén</span><select value={warehouse} onChange={e=>setWarehouse(e.target.value)}><option value="">Todos</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label><Field label="Periodo (YYYY-MM)" value={period} onChange={setPeriod} placeholder="2026-11"/><button className="primary" disabled={busy} onClick={run}><RefreshCw size={16} className={busy?'spin':''}/>{busy?'Consultando…':'Actualizar reporte'}</button></div>
  {data&&<><div className="valuation-kpis report-kpis">
   <div className="value-card"><i className="kpi-icon"><ClipboardList size={18}/></i><span>Líneas contadas</span><strong>{Number(data.counted_lines||0).toLocaleString('es-PE')}</strong><small>En las auditorías del filtro</small></div>
   <div className="value-card" data-tone="bad"><i className="kpi-icon"><TrendingDown size={18}/></i><span>Faltantes valorizados</span><strong>{money(shortTotal)}</strong><small>{data.top_shortages?.length||0} productos con mayor faltante</small></div>
   <div className="value-card" data-tone="good"><i className="kpi-icon"><TrendingUp size={18}/></i><span>Sobrantes valorizados</span><strong>{money(overTotal)}</strong><small>{data.top_surpluses?.length||0} productos con mayor sobrante</small></div>
  </div>
  <div className="report-columns">
   <div className="report-block" data-tone="bad"><h3><TrendingDown size={16}/> Faltantes valorizados</h3><DataTable headers={['Código','Descripción','Familia','Unidades','Valor']} rows={renderRows(data.top_shortages||[],'Faltante').map(r=>r.slice(0,5))}/></div>
   <div className="report-block" data-tone="good"><h3><TrendingUp size={16}/> Sobrantes valorizados</h3><DataTable headers={['Código','Descripción','Familia','Unidades','Valor']} rows={renderRows(data.top_surpluses||[],'Sobrante').map(r=>r.slice(0,5))}/></div>
  </div>
  <div className="report-block"><h3><Layers size={16}/> Resumen por familia</h3><DataTable headers={['Familia','Faltante unidades','Faltante valor','Sobrante unidades','Sobrante valor']} rows={(data.family_summary||[]).map(x=>[x.family,x.shortage_units,money(x.shortage_value),x.surplus_units,money(x.surplus_value)])}/></div></>}
 </section>
}

function isConnectionError(error) {
  return !error?.status || error.status >= 502 || /failed to fetch|networkerror|load failed/i.test(error?.message || '');
}
function PanelTitle({title,subtitle,icon:Icon}) { return <div className="panel-title">{Icon && <span className="panel-title-icon"><Icon size={18}/></span>}<div><h2>{title}</h2><p>{subtitle}</p></div></div> }
function Field({label,value,onChange,placeholder,type='text'}) { return <label className="field"><span>{label}</span><input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} required/></label> }
function DataTable({headers,rows}) { return <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>):<tr><td colSpan={headers.length} className="muted">Sin registros para mostrar</td></tr>}</tbody></table></div> }
export default App;
