import React, { lazy, Suspense, useEffect, useState } from 'react';
import { LayoutDashboard, Database, Warehouse, ClipboardCheck, PackageCheck, QrCode, FileChartColumn, Settings, Menu, Search, Plus, RefreshCw, AlertCircle, CheckCircle2, Download, Boxes, LogOut } from 'lucide-react';
import { api, apiUpload } from './api';
import { ChangePasswordScreen, LoginScreen } from './AuthScreens';
import UserManagement from './UserManagement';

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

  function hasAccess(module) {
    return currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes(module);
  }

  async function refresh() {
    if (!currentUser || currentUser.must_change_password) return;
    setLoading(true); setError('');
    try {
      const sectionModule = nav.find(([label])=>label===section)?.[2];
      const canLoadSection = sectionModule && hasAccess(sectionModule);
      const needsWarehouses = canLoadSection && ['dashboard','master_data','warehouses','audits','labels','reports'].includes(sectionModule);
      const needsProducts = canLoadSection && ['master_data','audits','labels'].includes(sectionModule);
      const needsAudits = canLoadSection && ['dashboard','audits'].includes(sectionModule);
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
  async function openAudit(a) { try { const [l,s]=await Promise.all([api(`/api/audits/${a.id}/lines`),api(`/api/audits/${a.id}/summary`)]);setSelectedAudit({...a,closed_at:a.closed_at||s.closed_at});setAuditLines(l);setAuditSummary(s);return true;}catch(e){setError(e.message);return false} }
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
  return <div className="shell">
    <aside className={`sidebar ${menuOpen?'open':''}`}>
      <div className="brand"><img className="brand-logo" src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/><div className="brand-text"><b>GRUPO ISAMISA</b><small>GESTIÓN INTEGRAL</small></div></div>
      <div className="nav-caption">MENÚ PRINCIPAL</div>
      {visibleNav.map(([label,Icon])=><button key={label} className={`nav-item ${section===label?'selected':''}`} onClick={()=>{setSection(label);if(label==='Toma de inventario')setAuditTab('inicio');setMenuOpen(false)}}><Icon size={18}/><span>{label}</span></button>)}
      <div className="sidebar-bottom"><span className="online-dot"/> Plataforma de gestión<br/><small>Versión inicial 0.1.0</small></div>
    </aside>
    <main className="main">
      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={()=>setMenuOpen(!menuOpen)}><Menu/></button>
        <div><div className="eyebrow">SISTEMA INTEGRAL DE CONTROL LOGÍSTICO</div><h1>{pageTitle}</h1></div>
        <div className="top-actions">{welcome && <span className="welcome-user">Bienvenido, {currentUser.display_name}</span>}<span className="status"><i style={{background:error?'#d94848':'#36bf86'}}/> API {error?'desconectada':loading?'verificando':'conectada'}</span><button className="icon-button" onClick={refresh} title="Actualizar"><RefreshCw size={18}/></button><button className="icon-button" onClick={signOut} title="Cerrar sesión"><LogOut size={18}/></button></div>
      </header>
      <div className="content">
        {error && <div className="alert"><AlertCircle size={18}/>{error}</div>}
        {section==='Dashboard 360°' && hasAccess('dashboard') && <Dashboard warehouses={warehouses} audits={audits} loading={loading} setError={setError}/>}
        {section==='Almacenes' && hasAccess('warehouses') && <WarehouseModule warehouses={warehouses} refresh={refresh} setError={setError}/>}
        {section==='Data maestras' && hasAccess('master_data') && <ProductMaster products={products} warehouses={warehouses} refresh={refresh} uploadFile={uploadFile} setError={setError}/>}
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

function ProductMaster({products,warehouses,refresh,uploadFile,setError}) {
  const empty={code:'',description:'',brand:'',model:'',serial:'',family:'',category:'',unit:'UND',unit_cost:0,currency:'PEN',alternate_code:'',observations:''};
  const [form,setForm]=useState(empty),[editing,setEditing]=useState(null),[showForm,setShowForm]=useState(false),[query,setQuery]=useState(''),[showInactive,setShowInactive]=useState(false),[saving,setSaving]=useState(false);
  const [allProducts,setAllProducts]=useState(products);
  useEffect(()=>setAllProducts(products),[products]);
  useEffect(()=>{if(showInactive)api('/api/products?include_inactive=true').then(setAllProducts).catch(e=>setError(e.message));else setAllProducts(products)},[showInactive,products]);
  const filtered=allProducts.filter(p=>(showInactive||p.active!==0)&&(!query||[p.code,p.description,p.brand,p.model,p.family,p.category,p.alternate_code].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase()))));
  const startEdit=p=>{setEditing(p.id);setForm({...empty,...p});setShowForm(true);};
  const startNew=()=>{setEditing(null);setForm(empty);setShowForm(true)};
  const cancel=()=>{setEditing(null);setForm(empty);setShowForm(false)};
  async function save(e){e.preventDefault();setSaving(true);setError('');try{await api(editing?`/api/products/${editing}`:'/api/products',{method:editing?'PUT':'POST',body:JSON.stringify(form)});cancel();await refresh();}catch(err){setError(err.message)}finally{setSaving(false)}}
  async function toggle(p){try{await api(`/api/products/${p.id}/status?active=${p.active===0?1:0}`,{method:'PATCH'});await refresh()}catch(e){setError(e.message)}}
  function downloadCSV(rows,name){const csv=rows.map(r=>r.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
  function exportCSV(){const cols=['Código','Descripción','Marca','Modelo','Serie','Familia','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Activo','Observaciones'];const keys=['code','description','brand','model','serial','family','category','unit','unit_cost','currency','alternate_code','active','observations'];downloadCSV([cols,...filtered.map(p=>keys.map(k=>p[k]??''))],'Maestro_Productos_ISAMISA.csv')}
  async function exportXLSX(){try{const XLSX=await import('xlsx');const cols=['Código','Descripción','Marca','Modelo','Serie','Familia','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Activo','Observaciones'];const keys=['code','description','brand','model','serial','family','category','unit','unit_cost','currency','alternate_code','active','observations'];const ws=XLSX.utils.aoa_to_sheet([cols,...filtered.map(p=>keys.map(k=>p[k]??''))]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Productos');XLSX.writeFile(wb,'Maestro_Productos_ISAMISA.xlsx')}catch(error){setError(`No se pudo exportar el archivo Excel: ${error.message}`)}}
  function templateCSV(){downloadCSV([['Código','Descripción','Marca','Modelo','Serie','Familia','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Observaciones']],'Plantilla_Maestro_Productos.csv')}
  async function templateXLSX(){try{const XLSX=await import('xlsx');const ws=XLSX.utils.aoa_to_sheet([['Código','Descripción','Marca','Modelo','Serie','Familia','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Observaciones']]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Productos');XLSX.writeFile(wb,'Plantilla_Maestro_Productos.xlsx')}catch(error){setError(`No se pudo descargar la plantilla Excel: ${error.message}`)}}
  const set=(k,v)=>setForm(prev=>({...prev,[k]:v}));
  const [stockSubs,setStockSubs]=useState([]);useEffect(()=>{api('/api/subwarehouses').then(setStockSubs).catch(e=>setError(e.message))},[warehouses]);
  const [stockWarehouse,setStockWarehouse]=useState(''),[stockHistory,setStockHistory]=useState([]),[stockDetail,setStockDetail]=useState(null),[stockDetailLines,setStockDetailLines]=useState([]),[stockDetailLoading,setStockDetailLoading]=useState(false);
  const [currentStock,setCurrentStock]=useState(null),[stockBaseVisible,setStockBaseVisible]=useState(false),[stockBaseLoading,setStockBaseLoading]=useState(false),[stockSuccess,setStockSuccess]=useState('');
  const [masterTab,setMasterTab]=useState('catalogo');
  async function openStockDetail(h){setStockDetail(h);setStockDetailLoading(true);try{setStockDetailLines(await api(`/api/stock-imports/${h.id}/lines`))}catch(err){setError(err.message);setStockDetailLines([])}finally{setStockDetailLoading(false)}}
  useEffect(()=>{api('/api/stock-imports').then(setStockHistory).catch(e=>setError(e.message))},[]);
  useEffect(()=>{
    if(!stockWarehouse){setCurrentStock(null);setStockBaseLoading(false);return}
    let active=true;
    const [kind,id]=stockWarehouse.split(':');
    const sub=kind==='s'?stockSubs.find(x=>String(x.id)===id):null;
    const params=new URLSearchParams({warehouse_id:String(sub?sub.warehouse_id:id)});
    if(sub)params.set('subwarehouse_id',id);
    setStockBaseLoading(true);
    api(`/api/stock-imports/current?${params.toString()}`).then(data=>{
      if(active)setCurrentStock(data.exists?data:null);
    }).catch(err=>{
      if(active){setCurrentStock(null);setError(err.message)}
    }).finally(()=>{if(active)setStockBaseLoading(false)});
    return()=>{active=false};
  },[stockWarehouse,stockSubs,stockHistory]);
  async function downloadCurrentStock(){
    if(!currentStock?.lines?.length)return;
    try{
      const XLSX=await import('xlsx');
      const rows=[['CODIGO','FAMILIA','DESCRIPCIÓN','U.M','CANTIDAD','MONEDA','COSTO','UBICACION','LOTE'],
        ...currentStock.lines.map(line=>[line.code,line.family,line.description,line.unit,line.quantity,line.currency,line.unit_cost,line.location||'',line.lot||''])];
      const sheet=XLSX.utils.aoa_to_sheet(rows),book=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book,sheet,'Stock');
      const location=(currentStock.warehouse_label||'ubicacion').replace(/[^\w-]+/g,'_');
      XLSX.writeFile(book,`DM_Stock_${location}.xlsx`);
    }catch(error){setError(`No se pudo exportar la base de stock: ${error.message}`)}
  }
  async function downloadStockTemplate(){
    try{
      const XLSX=await import('xlsx');
      const sheet=XLSX.utils.aoa_to_sheet([['CODIGO','FAMILIA','DESCRIPCIÓN','U.M','CANTIDAD','MONEDA','COSTO','UBICACION','LOTE']]);
      const book=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book,sheet,'Stock');
      XLSX.writeFile(book,'Plantilla_DM_Stock.xlsx');
    }catch(error){setError(`No se pudo descargar la plantilla de stock: ${error.message}`)}
  }
  async function loadStock(e){const file=e.target.files?.[0];if(!file||!stockWarehouse)return;setStockSuccess('');try{const fd=new FormData();fd.append('file',file);const [kind,id]=stockWarehouse.split(':');const parentId=kind==='s'?stockSubs.find(x=>String(x.id)===id)?.warehouse_id:id;const params=new URLSearchParams({warehouse_id:String(parentId),import_name:file.name});if(kind==='s')params.set('subwarehouse_id',id);const data=await apiUpload(`/api/stock-imports?${params.toString()}`,fd);if(!data.import_id||!data.added)throw new Error('La base no se registró: no se importaron líneas válidas.');setStockHistory(await api('/api/stock-imports'));await refresh();setStockSuccess(`Carga Exitosa: ${data.added} líneas registradas para ${data.warehouse}.`)}catch(err){setStockSuccess('');setError(err.message)}finally{e.target.value=''}}
  const activeCount=allProducts.filter(p=>p.active!==0).length;
  const inactiveCount=allProducts.filter(p=>p.active===0).length;
  return <section className="panel product-master">
    <div className="master-header">
      <PanelTitle title="Data maestras" subtitle="Catálogo, productos y cargas de stock"/>
      <div className="master-tabs" role="tablist" aria-label="Secciones de data maestras">
        <button className={masterTab==='catalogo'?'active':''} onClick={()=>setMasterTab('catalogo')}>Catálogo</button>
        <button className={masterTab==='carga'?'active':''} onClick={()=>setMasterTab('carga')}>Cargar stock</button>
        <button className={masterTab==='historial'?'active':''} onClick={()=>setMasterTab('historial')}>Historial</button>
      </div>
    </div>
    {masterTab==='catalogo'&&<>
    <div className="master-kpis">
      <div><span>Productos activos</span><strong>{activeCount}</strong></div>
      <div><span>Inactivos</span><strong>{inactiveCount}</strong></div>
      <div><span>Cargas registradas</span><strong>{stockHistory.length}</strong></div>
    </div>
    <div className="product-master-toolbar">
      <div className="product-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por código o descripción"/></div>
      <label className="inactive-toggle"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/> Inactivos</label>
      <button className="tool-button" onClick={exportXLSX} title="Exportar Excel"><Download size={16}/> Excel</button>
      <button className="tool-button" onClick={exportCSV} title="Exportar CSV"><Download size={16}/> CSV</button>
      <button className="tool-button" onClick={templateXLSX} title="Descargar plantilla Excel">Plantilla</button>
      <button className="primary" onClick={startNew}><Plus size={17}/> Nuevo producto</button>
    </div>
    {showForm&&<div className="stock-detail-overlay"><form className="form-grid product-form stock-detail-modal" onSubmit={save}><div className="product-list-heading"><h3 className="form-heading">{editing?'Editar producto':'Registro de producto'}</h3><button type="button" className="secondary" onClick={cancel}>Cerrar</button></div>
      <Field label="Código *" value={form.code} onChange={v=>set('code',v)} placeholder="Código único"/><Field label="Descripción *" value={form.description} onChange={v=>set('description',v)} placeholder="Descripción del producto"/>
      <Field label="Marca" value={form.brand} onChange={v=>set('brand',v)} placeholder="Marca"/><Field label="Modelo" value={form.model} onChange={v=>set('model',v)} placeholder="Modelo"/><Field label="Serie" value={form.serial} onChange={v=>set('serial',v)} placeholder="Serie o referencia"/>
      <Field label="Familia" value={form.family} onChange={v=>set('family',v)} placeholder="Familia"/><Field label="Categoría" value={form.category} onChange={v=>set('category',v)} placeholder="Categoría"/><Field label="Unidad de medida" value={form.unit} onChange={v=>set('unit',v)} placeholder="UND"/>
      <Field label="Costo unitario" type="number" value={form.unit_cost} onChange={v=>set('unit_cost',Number(v))} placeholder="0.00"/><label className="field"><span>Moneda</span><select value={form.currency} onChange={e=>set('currency',e.target.value)}><option value="PEN">PEN · Soles</option><option value="USD">USD · Dólares</option><option value="EUR">EUR · Euros</option></select></label><Field label="Código alternativo" value={form.alternate_code} onChange={v=>set('alternate_code',v)} placeholder="SKU / referencia"/>
      <label className="field field-wide"><span>Observaciones</span><textarea rows="2" value={form.observations||''} onChange={e=>set('observations',e.target.value)} placeholder="Información adicional"/></label><div className="form-actions"><button className="primary" disabled={saving}>{saving?'Guardando...':editing?'Actualizar producto':'Registrar producto'}</button>{editing&&<button type="button" className="secondary" onClick={cancel}>Cancelar edición</button>}</div>
    </form></div>}
    <div className="catalog-section">
      <div className="catalog-heading">
        <div><h3>Catálogo</h3><span>{filtered.length} registros</span></div>
        <label className="compact-import">
          <input type="file" accept=".xlsx" onChange={async e=>{const f=e.target.files?.[0];if(f)try{const r=await uploadFile('/api/products/import',f);setError(`Importación completada: ${r.added} nuevos, ${r.updated} actualizados${r.errors?.length?`; ${r.errors.length} errores`:''}.`);await refresh()}catch(err){setError(err.message)}e.target.value=''}}/>
          <span>Importar Excel</span>
        </label>
      </div>
      <div className="table-wrap catalog-table"><table><thead><tr><th>Producto</th><th>Clasificación</th><th>Unidad</th><th>Costo</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{filtered.length?filtered.map(p=><tr key={p.id}>
        <td><div className="product-cell"><span className="product-avatar">{String(p.code).slice(0,2).toUpperCase()}</span><div><b>{p.code}</b><small>{p.description}</small></div></div></td>
        <td><div className="product-classification"><b>{p.family||'Sin familia'}</b><small>{p.category||'Sin categoría'} · {p.brand||'Sin marca'} {p.model?`· ${p.model}`:''}</small></div></td>
        <td>{p.unit}</td><td><b>{p.currency||'PEN'} {Number(p.unit_cost||0).toFixed(2)}</b></td>
        <td><span className={`product-status ${p.active===0?'inactive':'active'}`}>{p.active===0?'Inactivo':'Activo'}</span></td>
        <td><div className="row-actions"><button className="secondary" onClick={()=>startEdit(p)}>Editar</button><button className="secondary" onClick={()=>toggle(p)}>{p.active===0?'Activar':'Inactivar'}</button></div></td>
      </tr>):<tr><td colSpan="6" className="muted">No hay productos para mostrar</td></tr>}</tbody></table></div>
    </div>
    </>}
    {masterTab==='carga'&&<section className="stock-load-workspace">
      <div className="stock-load-heading"><div><h3>Cargar stock</h3><p>Administra una base vigente por almacén o subalmacén.</p></div></div>
      <div className="stock-load-grid">
        <label className="field"><span>Ubicación</span><select required value={stockWarehouse} onChange={e=>{setStockWarehouse(e.target.value);setStockBaseVisible(false);setStockSuccess('')}}><option value="">Seleccionar almacén</option>{warehouses.filter(w=>w.active).map(w=><optgroup key={w.id} label={`${w.code} · ${w.name}`}><option value={`w:${w.id}`}>{w.name} · Principal</option>{stockSubs.filter(x=>x.warehouse_id===w.id&&x.active).map(x=><option key={x.id} value={`s:${x.id}`}>{x.name}</option>)}</optgroup>)}</select></label>
        <label className={`stock-file-drop ${!stockWarehouse?'disabled':''}`}><input type="file" accept=".xlsx" disabled={!stockWarehouse} onChange={loadStock}/><strong>Seleccionar archivo</strong><span>Excel (.xlsx)</span></label>
      </div>
      <div className="stock-import-guide"><p>Usa estas columnas en la primera fila: <b>CODIGO · FAMILIA · DESCRIPCIÓN · U.M · CANTIDAD · MONEDA · COSTO · UBICACION · LOTE</b>. Ubicación y lote son opcionales.</p></div>
      {stockSuccess&&<div className="stock-load-success" role="status"><CheckCircle2 size={17}/><span>{stockSuccess}</span></div>}
      <button className="secondary" onClick={downloadStockTemplate}>Descargar plantilla Excel</button>
      {stockWarehouse&&<div className="stock-current-base">
        <div><strong>Base de esta ubicación</strong><span>{stockBaseLoading?'Consultando...':currentStock?`Versión ${currentStock.version} · ${currentStock.lines_count} líneas · ${new Date(currentStock.imported_at).toLocaleString()}`:'Aún no hay una base cargada.'}</span></div>
        <div className="stock-current-actions">
          <button className="secondary" disabled={!currentStock||stockBaseLoading} onClick={()=>{if(stockBaseVisible){setStockBaseVisible(false);setStockDetail(null)}else{setStockBaseVisible(true);openStockDetail({...currentStock,is_current:true})}}}>{stockBaseVisible?'Ocultar base':'Ver base actual'}</button>
          <button className="tool-button" disabled={!currentStock||stockBaseLoading} onClick={downloadCurrentStock}><Download size={16}/> Descargar Excel</button>
        </div>
      </div>}
    </section>}
    {masterTab==='historial'&&<section className="stock-history-workspace">
      <div className="stock-load-heading"><div><h3>Historial de cargas</h3><p>{stockHistory.length} cargas registradas</p></div></div>
      <div className="table-wrap catalog-table"><table><thead><tr><th>Versión</th><th>Fecha</th><th>Ubicación</th><th>Archivo</th><th>Productos</th><th>Líneas</th><th></th></tr></thead><tbody>{stockHistory.length?stockHistory.map(h=><tr key={h.id}><td>v{h.version}</td><td>{new Date(h.imported_at).toLocaleString()}</td><td>{h.warehouse_label||h.warehouse_name}</td><td><b>{h.import_name}</b></td><td>{h.products}</td><td>{h.lines}</td><td><button className="secondary" onClick={()=>openStockDetail(h)}>Ver detalle</button></td></tr>):<tr><td colSpan="7" className="muted">No hay cargas registradas</td></tr>}</tbody></table></div>
    </section>}
    {stockDetail&&<div className="stock-detail-overlay"><section className="panel stock-detail-modal"><div className="product-list-heading"><h3>{stockDetail.is_current?'Base actual':'Detalle de carga'} · {stockDetail.import_name}</h3><button className="secondary" onClick={()=>{setStockDetail(null);setStockBaseVisible(false)}}>Cerrar</button></div><p><b>Destino:</b> {stockDetail.warehouse_label||stockDetail.warehouse_name}</p><div className="valuation-kpis"><div className="value-card"><span>Versión</span><strong>v{stockDetail.version||'—'}</strong></div><div className="value-card"><span>Productos</span><strong>{stockDetail.products}</strong></div><div className="value-card"><span>Líneas</span><strong>{stockDetail.lines_count||stockDetail.lines}</strong></div>{Object.entries(stockDetailLines.reduce((acc,l)=>{const c=l.currency||'PEN';acc[c]=(acc[c]||0)+Number(l.total||0);return acc},{})).map(([c,v])=><div className="value-card" key={c}><span>Valorización · {c}</span><strong>{v.toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>)}</div><div className="table-wrap stock-detail-table"><table><thead><tr><th>Código</th><th>Familia</th><th>Descripción</th><th>U.M</th><th>Cantidad</th><th>Ubicación</th><th>Lote</th><th>Moneda</th><th>Costo</th><th>Total</th></tr></thead><tbody>{stockDetailLoading?<tr><td colSpan="10">Cargando...</td></tr>:stockDetailLines.map((l,i)=><tr key={i}><td><b>{l.code}</b></td><td>{l.family}</td><td>{l.description}</td><td>{l.unit}</td><td>{Number(l.quantity).toLocaleString('es-PE')}</td><td>{l.location||'—'}</td><td>{l.lot||'—'}</td><td>{l.currency}</td><td>{Number(l.unit_cost||0).toLocaleString('es-PE',{minimumFractionDigits:2})}</td><td>{Number(l.total||0).toLocaleString('es-PE',{minimumFractionDigits:2})}</td></tr>)}</tbody></table></div></section></div>}
  </section>;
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
  const q=query.trim().toLocaleLowerCase();const filtered=warehouses.filter(w=>!q||`${w.code||''} ${w.name||''} ${subs.filter(x=>x.warehouse_id===w.id).map(x=>`${x.code||''} ${x.name||''}`).join(' ')}`.toLocaleLowerCase().includes(q));
  const activeCentrals=warehouses.filter(w=>w.active).length, activeSubs=subs.filter(x=>x.active).length;
  return <section className='warehouse-module'><section className='panel'><div className='warehouse-searchbar'><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder='Buscar por código, nombre o palabra clave'/></div>
    <div className='valuation-kpis warehouse-kpis'><div className='value-card'><span>Almacenes principales</span><strong>{warehouses.length}</strong></div><div className='value-card'><span>Principales activos</span><strong>{activeCentrals}</strong></div><div className='value-card'><span>Subalmacenes</span><strong>{subs.length}</strong></div><div className='value-card'><span>Subalmacenes activos</span><strong>{activeSubs}</strong></div></div>
    <div className='warehouse-actions'><button className='primary' onClick={openNew}><Plus size={17}/> Registrar almacén</button><button className='secondary' onClick={()=>setViewList(true)}><Boxes size={17}/> Ver lista de almacenes</button><button className='secondary' onClick={()=>exportDM('xlsx')}><Download size={17}/> Descargar DM Excel</button><button className='secondary' onClick={()=>exportDM('csv')}><Download size={17}/> Descargar DM CSV</button></div></section>
    {viewList&&<div className='warehouse-modal-backdrop' onClick={e=>{if(e.target===e.currentTarget)setViewList(false)}}><section className='warehouse-modal warehouse-list-modal compact-warehouse-list'><div className='warehouse-modal-header'><h2>Lista de almacenes</h2><button className='icon-button' type='button' onClick={()=>setViewList(false)}>×</button></div><div className='warehouse-searchbar'><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder='Buscar código o nombre'/></div>{filtered.map(w=><section className='warehouse-central-card compact-central-card' key={w.id}><div className='warehouse-central-heading'><div><span className='warehouse-code'>{w.code}</span><h3>{w.name}</h3></div><div className='warehouse-row-actions'><span className={`product-status ${w.active?'active':'inactive'}`}>{w.active?'Activo':'Inactivo'}</span><button className='secondary compact-btn' onClick={()=>openEditCentral(w)}>Editar</button><button className='secondary compact-btn' onClick={()=>statusCentral(w)}>{w.active?'Desactivar':'Activar'}</button></div></div><div className='table-wrap'><table><thead><tr><th>Código</th><th>Nombre</th><th>Estado</th><th>Gestión</th></tr></thead><tbody><tr className='central-row'><td><b>{w.code}</b></td><td>{w.name}</td><td><span className={`product-status ${w.active?'active':'inactive'}`}>{w.active?'Activo':'Inactivo'}</span></td><td><button className='secondary compact-btn' onClick={()=>openEditCentral(w)}>Editar</button></td></tr>{subs.filter(x=>x.warehouse_id===w.id&&(!q||`${x.code||''} ${x.name||''}`.toLocaleLowerCase().includes(q)||`${w.code||''} ${w.name||''}`.toLocaleLowerCase().includes(q))).map(x=><tr key={x.id}><td><b>{x.code}</b></td><td>{x.name}</td><td><span className={`product-status ${x.active&&w.active?'active':'inactive'}`}>{x.active&&w.active?'Activo':'Inactivo'}</span></td><td><button className='secondary compact-btn' disabled={!w.active} onClick={()=>statusSub(x)}>{x.active?'Desactivar':'Activar'}</button><button className='secondary compact-btn' onClick={()=>openEditSub(x)}>Editar</button></td></tr>)}</tbody></table></div></section>)}{!filtered.length&&<div className='muted'>Sin almacenes registrados.</div>}</section></div>}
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

function Dashboard({warehouses,audits,loading,setError}) {
  const [selectedWarehouse,setSelectedWarehouse]=useState('all');
  const [selectedPeriod,setSelectedPeriod]=useState('all');
  const [summaries,setSummaries]=useState([]);
  const [analysis,setAnalysis]=useState({top_shortages:[],top_surpluses:[],family_summary:[],factory_failures:[],valuation_by_currency:[],eri_by_quantity:[],eri_by_location:[],eri_by_lot:[]});
  useEffect(()=>{let live=true;api('/api/audits/summaries').then(rows=>{if(!live)return;const byAudit=new Map(rows.map(row=>[row.audit_id,row]));setSummaries(audits.map(a=>({audit:a,...(byAudit.get(a.id)||{lines:0,counted:0,perfect_lines:0,pending:0,shortage_lines:0,surplus_lines:0,factory_failure_lines:0})}))) }).catch(e=>{if(live)setError(`No se pudieron cargar los resúmenes de auditoría: ${e.message}`)});return()=>{live=false}},[audits,setError]);
  useEffect(()=>{let live=true;const params=new URLSearchParams();if(selectedWarehouse!=='all')params.set('warehouse_id',selectedWarehouse);if(selectedPeriod!=='all')params.set('period',selectedPeriod);const url='/api/dashboard/analysis'+(params.size?'?'+params.toString():'');api(url).then(v=>{if(live)setAnalysis(v)}).catch(e=>{if(live)setError(`No se pudo cargar el análisis valorizado: ${e.message}`)});return()=>{live=false}},[selectedWarehouse,selectedPeriod,setError]);
  const periods=[...new Set(audits.map(a=>a.period).filter(Boolean))].sort().reverse();
  const filtered=summaries.filter(x=>(selectedWarehouse==='all'||String(x.audit.warehouse_id)===String(selectedWarehouse))&&(selectedPeriod==='all'||String(x.audit.period)===String(selectedPeriod)));
  const counted=filtered.reduce((a,x)=>a+(x.counted||0),0),perfect=filtered.reduce((a,x)=>a+(x.perfect_lines||0),0),pending=filtered.reduce((a,x)=>a+(x.pending||0),0);
  const eri=counted?perfect/counted*100:0;
  const historyByPeriod={};summaries.filter(x=>selectedWarehouse==='all'||String(x.audit.warehouse_id)===String(selectedWarehouse)).forEach(x=>{const p=x.audit.period||'Sin periodo';historyByPeriod[p]??={counted:0,perfect:0};historyByPeriod[p].counted+=x.counted||0;historyByPeriod[p].perfect+=x.perfect_lines||0});
  const eriHistory=Object.entries(historyByPeriod).sort((a,b)=>a[0].localeCompare(b[0])).slice(-8).map(([period,v])=>({period,eri:v.counted?v.perfect/v.counted*100:0}));
  const shortageLines=filtered.reduce((a,x)=>a+(x.shortage_lines||0),0),surplusLines=filtered.reduce((a,x)=>a+(x.surplus_lines||0),0),factoryLines=filtered.reduce((a,x)=>a+(x.factory_failure_lines||0),0);
  const shortagePct=counted?shortageLines/counted*100:0,surplusPct=counted?surplusLines/counted*100:0,factoryPct=counted?factoryLines/counted*100:0;
  const valuationByCurrency=analysis.valuation_by_currency||[];
  const money=(v,currency='PEN')=>`${({PEN:'S/',USD:'US$',EUR:'€'})[currency]||currency} ${Number(v||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const valuationValues=field=>{const rows=valuationByCurrency.filter(x=>x.lines>0);return rows.length?rows.map(x=>money(x[field],x.currency)):[money(0)]};
  const netValues=()=>{const rows=valuationByCurrency.filter(x=>x.lines>0);return rows.length?rows.map(x=>money(Number(x.shortage_value||0)-Number(x.surplus_value||0),x.currency)):[money(0)]};
  const familyData=(analysis.family_summary||[]).slice().sort((a,b)=>(Number(b.shortage_value||0)+Number(b.surplus_value||0))-(Number(a.shortage_value||0)+Number(a.surplus_value||0))).slice(0,5);
  const maxFamily=Math.max(1,...familyData.flatMap(x=>[Number(x.shortage_value||0),Number(x.surplus_value||0)]));
  const pie=[{label:'Líneas perfectas',value:perfect,color:'#16815d'},{label:'Con diferencia',value:Math.max(0,counted-perfect),color:'#f2b400'},{label:'Pendientes',value:pending,color:'#94a3b8'}];const pieTotal=pie.reduce((a,x)=>a+x.value,0)||1;
  const top=[...(analysis.top_shortages||[]).map(x=>({...x,kind:'Faltante',signedValue:-Math.abs(Number(x.value||0))})),...(analysis.top_surpluses||[]).map(x=>({...x,kind:'Excedente',signedValue:Math.abs(Number(x.value||0))}))].sort((a,b)=>Math.abs(b.signedValue)-Math.abs(a.signedValue)).slice(0,5);
  return <>
    <div className="dash-intro compact-intro"><div><h2>Control de inventarios</h2></div><div className="dashboard-filters"><div className="warehouse-filter"><label htmlFor="warehouse-filter">Almacén</label><select id="warehouse-filter" value={selectedWarehouse} onChange={e=>setSelectedWarehouse(e.target.value)}><option value="all">Todos los almacenes</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></div><div className="warehouse-filter"><label htmlFor="period-filter">Periodo</label><select id="period-filter" value={selectedPeriod} onChange={e=>setSelectedPeriod(e.target.value)}><option value="all">Todos los periodos</option>{periods.map(p=><option key={p} value={p}>{p}</option>)}</select></div></div></div>
    <div className="valuation-kpis compact-valuation-kpis">
      <div className="value-card eri-card"><span>ERI · Exactitud del inventario</span><strong>{loading?'—':`${eri.toFixed(2)}%`}</strong><div className="eri-progress"><div style={{width:`${Math.max(0,Math.min(100,eri))}%`}}/></div><small>{perfect} líneas exactas de {counted} contadas</small></div>
      {[{label:'Valor sistema',values:valuationValues('system_value'),cls:'value-blue'},{label:'Valor inventariado',values:valuationValues('physical_value'),cls:'value-blue'},{label:'Faltantes',values:valuationValues('shortage_value'),pct:`${shortagePct.toFixed(2)}%`,cls:'value-red'},{label:'Excedentes',values:valuationValues('surplus_value'),pct:`${surplusPct.toFixed(2)}%`,cls:'value-green'},{label:'Desviación neta',values:netValues(),pct:`${counted?((shortageLines-surplusLines)/counted*100).toFixed(2):'0.00'}%`,cls:'value-neutral'}].map(c=><div className={`value-card ${c.cls}`} key={c.label}><span>{c.label}</span><strong>{loading?'—':c.values.map((value,index)=><span className="value-amount" key={`${c.label}-${index}`}>{value}</span>)}</strong>{c.pct&&<small>{c.pct} del inventario contado</small>}</div>)}
    </div>
    <div className="compact-analysis-grid">
      <section className="panel compact-chart-panel"><PanelTitle title="Faltantes y excedentes por familia"/><div className="family-bars">{familyData.length?familyData.map((f,i)=><div className="family-bar-row" key={i}><label>{f.family||'Sin familia'} · {f.currency||'PEN'}</label><div className="family-bar-stack"><div className="family-bar shortage-bar" style={{width:`${Number(f.shortage_value||0)/maxFamily*100}%`}} title={money(f.shortage_value,f.currency)}></div><div className="family-bar surplus-bar" style={{width:`${Number(f.surplus_value||0)/maxFamily*100}%`}} title={money(f.surplus_value,f.currency)}></div></div><div className="family-bar-values"><span className="short-text">{money(f.shortage_value,f.currency)}</span><span className="surplus-text">{money(f.surplus_value,f.currency)}</span></div></div>):<div className="chart-empty">Sin diferencias valorizadas para el filtro.</div>}<div className="chart-legend"><span><i className="legend-red"/>Faltantes</span><span><i className="legend-green"/>Excedentes</span></div></div></section>
      <section className="panel compact-chart-panel"><PanelTitle title="Exactitud del conteo"/><div className="donut-area compact-donut-area"><div className="donut compact-donut" style={{background:`conic-gradient(#16815d 0 ${perfect/pieTotal*100}%, #f2b400 ${perfect/pieTotal*100}% ${(perfect+Math.max(0,counted-perfect))/pieTotal*100}%, #94a3b8 ${(perfect+Math.max(0,counted-perfect))/pieTotal*100}% 100%)`}}><div><strong>{counted+pending}</strong><span>Líneas</span></div></div><div className="donut-legend compact-legend">{pie.map(p=><div key={p.label}><i style={{background:p.color}}/><span>{p.label}</span><b>{p.value}</b></div>)}</div></div><div className="factory-mini"><span>Fallas de fábrica</span><strong>{factoryLines} líneas · {factoryPct.toFixed(2)}%</strong><small>{(analysis.factory_failures||[]).length} productos identificados</small></div></section>
    </div>
    <section className="panel eri-history-panel"><PanelTitle title="Evolución histórica del ERI"/><div className="eri-history">{eriHistory.length?eriHistory.map((h,i)=><div className="eri-history-item" key={h.period}><div className="eri-history-value">{h.eri.toFixed(1)}%</div><div className="eri-history-bar-wrap"><div className="eri-history-bar" style={{height:`${Math.max(4,h.eri)}%`}}/></div><small>{h.period}</small></div>):<div className="chart-empty">Sin periodos históricos registrados.</div>}</div></section>
    <div className="compact-analysis-grid">
      <section className="panel compact-chart-panel"><PanelTitle title="ERI por cantidad"/><DataTable headers={['Cantidad','Contados','Exactos','ERI']} rows={(analysis.eri_by_quantity||[]).map(x=>[x.bucket,x.counted,x.exact,`${Number(x.eri||0).toFixed(2)}%`])}/></section>
      <section className="panel compact-chart-panel"><PanelTitle title="ERI por ubicación y lote"/><DataTable headers={['Dimensión','Valor','Contados','ERI']} rows={[
        ...(analysis.eri_by_location||[]).map(x=>['Ubicación',x.location,x.counted,`${Number(x.eri||0).toFixed(2)}%`]),
        ...(analysis.eri_by_lot||[]).map(x=>['Lote',x.lot,x.counted,`${Number(x.eri||0).toFixed(2)}%`])
      ]}/></section>
    </div>
    <section className="panel compact-top-panel"><PanelTitle title="Top 5 · Desviaciones valorizadas"/><DataTable headers={['Código','Producto','Tipo','Unidades','Impacto']} rows={top.map(x=>[x.code,x.description,x.kind,Number(x.units||0).toLocaleString('es-PE'),<span className={x.kind==='Faltante'?'short-text':'surplus-text'}>{money(x.value,x.currency)}</span>])}/></section>
  </>;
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
