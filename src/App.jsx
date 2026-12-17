import React, { lazy, Suspense, useEffect, useState } from 'react';
import { AlertCircle, Boxes, ClipboardCheck, Database, Download, FileChartColumn, LayoutDashboard, LogOut, Menu, PackageCheck, PanelLeftClose, PanelLeftOpen, Plus, QrCode, RefreshCw, Search, Settings, Warehouse } from 'lucide-react';
import { api, apiUpload } from './api';
import { ChangePasswordScreen, LoginScreen } from './AuthScreens';
import UserManagement from './UserManagement';
import MasterData from './MasterData';
import WarehouseStockList from './WarehouseStockList';
const ManagementDashboard = lazy(() => import('./ManagementDashboard'));

const AuditModule = lazy(() => import('./AuditModule'));
const LabelModule = lazy(() => import('./LabelModule'));

const nav = [
  ['Dashboard 360°', LayoutDashboard, 'dashboard'], ['Data maestras', Database, 'master_data'], ['Almacenes', Warehouse, 'warehouses'],
  ['Toma de inventario', ClipboardCheck, 'audits'], ['Recepciones', PackageCheck, 'receipts'], ['Etiquetas QR', QrCode, 'labels'],
  ['Reportes e históricos', FileChartColumn, 'reports'], ['Configuración', Settings, 'settings']
];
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
  const [welcome, setWelcome] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [dashboardRefresh, setDashboardRefresh] = useState(0);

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
    } catch(e) { setError(`No se pudo conectar con la API: ${e.message}. Verifica que el backend esté ejecutándose.`); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    api('/api/auth/me')
      .then(user => { if (active) setCurrentUser(user); })
      .catch(error => { if (active && error.status !== 401) setError(`No se pudo verificar el acceso: ${error.message}`); })
      .finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (currentUser && !currentUser.must_change_password) refresh();
  }, [currentUser?.id, currentUser?.must_change_password, section]);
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

  async function signOut() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      setCurrentUser(null);
      setWelcome(false);
      setSection('Dashboard 360°');
      setWarehouses([]);
      setProducts([]);
      setAudits([]);
      setError('');
    } catch (logoutError) {
      setError(`No se pudo cerrar la sesión: ${logoutError.message}`);
    }
  }

  if (authLoading) return <main className="auth-page"><div className="auth-loading">Verificando acceso…</div></main>;
  if (!currentUser) return <LoginScreen onLogin={user => { setCurrentUser(user); setWelcome(true); setError(''); }}/>;
  if (currentUser.must_change_password) return <ChangePasswordScreen user={currentUser} onComplete={user => { setCurrentUser(user); setWelcome(true); }}/>;

  const visibleNav = nav.filter(([, , module]) => module === 'settings' || hasAccess(module));
  const pageTitle = section;
  const apiStatus = error ? 'offline' : loading ? 'checking' : 'online';
  return <div className={`shell ${sidebarCollapsed?'sidebar-collapsed':''}`}>
    <aside className={`sidebar ${menuOpen?'open':''}`}>
      <div className="brand"><img className="brand-logo" src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/></div>
      <nav className="sidebar-nav" aria-label="Menú principal">
        {visibleNav.map(([label,Icon])=><button key={label} className={`nav-item ${section===label?'selected':''}`} aria-label={label} title={sidebarCollapsed?label:undefined} aria-current={section===label?'page':undefined} onClick={()=>{setSection(label);if(label==='Toma de inventario')setAuditTab('inicio');setMenuOpen(false)}}><Icon size={18} aria-hidden="true"/><span>{label}</span></button>)}
      </nav>
      <div className="sidebar-bottom"><button className="sidebar-toggle" type="button" aria-label={sidebarCollapsed?'Expandir menú':'Contraer menú'} aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(value=>!value)}>{sidebarCollapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>Contraer menú</span></button></div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="topbar-heading">
          <button className="icon-button mobile-menu" aria-label="Menú principal" aria-expanded={menuOpen} onClick={()=>setMenuOpen(!menuOpen)}><Menu size={20}/></button>
          <div><div className="eyebrow">Sistema de control logístico</div><h1>{pageTitle}</h1></div>
        </div>
        <div className="top-actions">
          {welcome && <span className="welcome-user">Bienvenido, {currentUser.display_name}</span>}
          <span className="status" data-status={apiStatus}><i aria-hidden="true"/> API {error?'desconectada':loading?'verificando':'conectada'}</span>
          <button className="icon-button" onClick={()=>section==='Dashboard 360°'?setDashboardRefresh(value=>value+1):refresh()} title="Actualizar" aria-label="Actualizar"><RefreshCw size={18}/></button>
          <button className="icon-button" onClick={signOut} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18}/></button>
        </div>
      </header>
      <div className="content">
        {error && <div className="alert"><AlertCircle size={18}/>{error}</div>}
        {section==='Dashboard 360°' && hasAccess('dashboard') && <Suspense fallback={<div className="module-loading" role="status">Cargando dashboard…</div>}><ManagementDashboard refreshToken={dashboardRefresh} openAudit={hasAccess('audits')?openDashboardAudit:null} canViewPhotos={hasAccess('master_data')||hasAccess('audits')}/></Suspense>}
        {section==='Almacenes' && hasAccess('warehouses') && <WarehouseModule warehouses={warehouses} refresh={refresh} setError={setError}/>}
        {section==='Data maestras' && hasAccess('master_data') && <MasterData products={products} warehouses={warehouses} refresh={refresh} uploadFile={uploadFile} setError={setError}/>}
        {section==='Toma de inventario' && hasAccess('audits') && <Suspense fallback={<div className="module-loading" role="status">Cargando tomas de inventario…</div>}><AuditModule tab={auditTab} setTab={setAuditTab} warehouses={warehouses} audits={audits} products={products} refresh={refresh} uploadFile={uploadFile} setError={setError} selectedAudit={selectedAudit} auditLines={auditLines} auditSummary={auditSummary} openAudit={openAudit} countLine={countLine} submit={submit} auditForm={auditForm} setAuditForm={setAuditForm}/></Suspense>}
        {section==='Reportes e históricos' && hasAccess('reports') && <ReportsModule warehouses={warehouses} setError={setError}/>}
        {section==='Recepciones' && <section className="panel module-compact"><PanelTitle title="Recepciones" subtitle="Registro de ingreso de mercancía"/><div className="module-status"><PackageCheck size={28}/><div><b>Registro de recepciones pendiente de integración</b><small>Este módulo aún no registra operaciones en la base de datos.</small></div></div></section>}
        {section==='Etiquetas QR' && hasAccess('labels') && <Suspense fallback={<div className="module-loading" role="status">Cargando etiquetas…</div>}><LabelModule warehouses={warehouses} products={products} setError={setError}/></Suspense>}
        {section==='Configuración' && <><UserManagement currentUser={currentUser} setCurrentUser={setCurrentUser}/><section className="panel module-compact"><PanelTitle title="Configuración" subtitle="Estado del sistema"/><div className="module-status"><Settings size={28}/><div><b>Entorno en red local</b><small>Aplicación y API disponibles mediante el proxy del servidor.</small></div></div><button className="secondary" onClick={refresh}><RefreshCw size={16}/> Verificar conexión</button></section></>}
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
    <div className='valuation-kpis warehouse-kpis'><div className='value-card'><span>Almacenes principales</span><strong>{warehouses.length}</strong></div><div className='value-card'><span>Principales activos</span><strong>{activeCentrals}</strong></div><div className='value-card'><span>Subalmacenes</span><strong>{subs.length}</strong></div><div className='value-card'><span>Subalmacenes activos</span><strong>{activeSubs}</strong></div></div>
    <div className='warehouse-actions'><button className='primary' onClick={openNew}><Plus size={17}/> Registrar almacén</button><button className='secondary' onClick={()=>setViewList(true)}><Boxes size={17}/> Ver lista de almacenes</button><button className='secondary' onClick={()=>exportDM('xlsx')}><Download size={17}/> Descargar DM Excel</button><button className='secondary' onClick={()=>exportDM('csv')}><Download size={17}/> Descargar DM CSV</button></div></section>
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
 return <section className="panel"><PanelTitle title="Reportes e históricos" subtitle="Diferencias valorizadas por auditoría"/><div className="form-grid report-filter"><label className="field"><span>Almacén</span><select value={warehouse} onChange={e=>setWarehouse(e.target.value)}><option value="">Todos</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label><Field label="Periodo (YYYY-MM)" value={period} onChange={setPeriod} placeholder="2026-11"/><button className="primary" disabled={busy} onClick={run}><RefreshCw size={16}/>{busy?'Consultando...':'Actualizar reporte'}</button></div>{data&&<><div className="valuation-kpis"><div className="value-card"><span>Líneas contadas</span><strong>{data.counted_lines||0}</strong></div><div className="value-card"><span>Faltantes (top 10)</span><strong>{data.top_shortages?.length||0}</strong></div><div className="value-card"><span>Sobrantes (top 10)</span><strong>{data.top_surpluses?.length||0}</strong></div></div><h3>Faltantes valorizados</h3><DataTable headers={['Código','Descripción','Familia','Unidades','Valor']} rows={renderRows(data.top_shortages||[],'Faltante').map(r=>r.slice(0,5))}/><h3>Sobrantes valorizados</h3><DataTable headers={['Código','Descripción','Familia','Unidades','Valor']} rows={renderRows(data.top_surpluses||[],'Sobrante').map(r=>r.slice(0,5))}/><h3>Resumen por familia</h3><DataTable headers={['Familia','Faltante unidades','Faltante valor','Sobrante unidades','Sobrante valor']} rows={(data.family_summary||[]).map(x=>[x.family,x.shortage_units,Number(x.shortage_value||0).toLocaleString('es-PE',{minimumFractionDigits:2}),x.surplus_units,Number(x.surplus_value||0).toLocaleString('es-PE',{minimumFractionDigits:2})])}/></>}</section>
}

function PanelTitle({title,subtitle}) { return <div className="panel-title"><div><h2>{title}</h2><p>{subtitle}</p></div><Search size={18}/></div> }
function Field({label,value,onChange,placeholder,type='text'}) { return <label className="field"><span>{label}</span><input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} required/></label> }
function DataTable({headers,rows}) { return <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>):<tr><td colSpan={headers.length} className="muted">Sin registros para mostrar</td></tr>}</tbody></table></div> }
export default App;
