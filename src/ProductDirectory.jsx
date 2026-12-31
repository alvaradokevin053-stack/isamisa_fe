import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { api, apiUpload } from './api';
import { LIST_PAGE_SIZE, PaginationControls } from './AuditControls';
import ProductPhotoGallery from './ProductPhotoGallery';
import ProductPhotoPreview from './ProductPhotoPreview';
import AuditEvidenceForm from './AuditEvidenceForm';
import { notifyProductPhotos } from './productPhotos';

export default function ProductDirectory({refresh, uploadFile, setError, onNotice}) {
  const [gallery, setGallery] = useState(null);
  const [photoProduct, setPhotoProduct] = useState(null);

  async function saveCatalogPhoto(_, file, photo, note) {
    const body = new FormData();
    body.append('file', photo, 'catalogo.jpg');
    body.append('observation', note);
    await apiUpload(`/api/products/${photoProduct.id}/photos`, body);
    notifyProductPhotos(photoProduct.id);
    setGallery(photoProduct);
    setPhotoProduct(null);
  }
  const empty={code:'',description:'',brand:'',model:'',serial:'',family:'',category:'',unit:'UND',unit_cost:0,currency:'PEN',alternate_code:'',observations:''};
  const [form,setForm]=useState(empty),[editing,setEditing]=useState(null),[showForm,setShowForm]=useState(false),[query,setQuery]=useState(''),[showInactive,setShowInactive]=useState(false),[saving,setSaving]=useState(false);
  // El catálogo se consulta por páginas al servidor: la búsqueda recorre el maestro completo.
  const [page,setPage]=useState(1),[data,setData]=useState({total:0,rows:null}),[families,setFamilies]=useState([]),[revision,setRevision]=useState(0);
  const catalogPath=useCallback((number,size)=>`/api/products/page?${new URLSearchParams({q:query.trim(),include_inactive:showInactive,page:number,page_size:size})}`,[query,showInactive]);
  useEffect(()=>{let active=true;const timer=setTimeout(()=>api(catalogPath(page,LIST_PAGE_SIZE)).then(result=>{if(active)setData(result)}).catch(e=>{if(active)setError(e.message)}),250);return()=>{active=false;clearTimeout(timer)}},[catalogPath,page,revision]);
  useEffect(()=>{api('/api/families').then(result=>setFamilies(result.families.map(row=>row.family).filter(name=>name!=='Sin línea'))).catch(()=>setFamilies([]))},[revision]);
  const reload=async()=>{setRevision(value=>value+1);await refresh()};
  const filtered=data.rows||[];
  const startEdit=p=>{setEditing(p.id);setForm({...empty,...p});setShowForm(true);};
  const startNew=()=>{setEditing(null);setForm(empty);setShowForm(true)};
  const cancel=()=>{setEditing(null);setForm(empty);setShowForm(false)};
  async function save(e){e.preventDefault();setSaving(true);setError('');try{await api(editing?`/api/products/${editing}`:'/api/products',{method:editing?'PUT':'POST',body:JSON.stringify(form)});cancel();await reload();}catch(err){setError(err.message)}finally{setSaving(false)}}
  async function toggle(p){try{await api(`/api/products/${p.id}/status?active=${p.active===0?1:0}`,{method:'PATCH'});await reload()}catch(e){setError(e.message)}}
  function downloadCSV(rows,name){const csv=rows.map(r=>r.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
  async function exportCSV(){try{const {rows}=await api(catalogPath(1,0));const cols=['Código','Descripción','Marca','Modelo','Serie','Línea','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Activo','Observaciones'];const keys=['code','description','brand','model','serial','family','category','unit','unit_cost','currency','alternate_code','active','observations'];downloadCSV([cols,...rows.map(p=>keys.map(k=>p[k]??''))],'Maestro_Productos_ISAMISA.csv')}catch(error){setError(`No se pudo exportar el archivo CSV: ${error.message}`)}}
  async function exportXLSX(){try{const {rows}=await api(catalogPath(1,0));const XLSX=await import('xlsx');const cols=['Código','Descripción','Marca','Modelo','Serie','Línea','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Activo','Observaciones'];const keys=['code','description','brand','model','serial','family','category','unit','unit_cost','currency','alternate_code','active','observations'];const ws=XLSX.utils.aoa_to_sheet([cols,...rows.map(p=>keys.map(k=>p[k]??''))]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Productos');XLSX.writeFile(wb,'Maestro_Productos_ISAMISA.xlsx')}catch(error){setError(`No se pudo exportar el archivo Excel: ${error.message}`)}}
  function templateCSV(){downloadCSV([['Código','Descripción','Marca','Modelo','Serie','Línea','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Observaciones']],'Plantilla_Maestro_Productos.csv')}
  async function templateXLSX(){try{const XLSX=await import('xlsx');const ws=XLSX.utils.aoa_to_sheet([['Código','Descripción','Marca','Modelo','Serie','Línea','Categoría','Unidad','Costo unitario','Moneda','Código alternativo','Observaciones']]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Productos');XLSX.writeFile(wb,'Plantilla_Maestro_Productos.xlsx')}catch(error){setError(`No se pudo descargar la plantilla Excel: ${error.message}`)}}
  const set=(k,v)=>setForm(prev=>({...prev,[k]:v}));
  return <>
    <div className="product-master-toolbar">
      <div className="product-search"><Search size={17}/><input value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="Buscar por código o descripción"/></div>
      <label className="inactive-toggle"><input type="checkbox" checked={showInactive} onChange={e=>{setShowInactive(e.target.checked);setPage(1)}}/> Inactivos</label>
      <button className="tool-button" onClick={exportXLSX} title="Exportar Excel"><Download size={16}/> Excel</button>
      <button className="tool-button" onClick={exportCSV} title="Exportar CSV"><Download size={16}/> CSV</button>
      <button className="tool-button" onClick={templateXLSX} title="Descargar plantilla Excel">Plantilla</button>
      <button className="primary" onClick={startNew}><Plus size={17}/> Nuevo producto</button>
    </div>
    {showForm&&<div className="stock-detail-overlay"><form className="form-grid product-form stock-detail-modal" onSubmit={save}><div className="product-list-heading"><h3 className="form-heading">{editing?'Editar producto':'Registro de producto'}</h3><button type="button" className="secondary" onClick={cancel}>Cerrar</button></div>
      <Field label="Código *" value={form.code} onChange={v=>set('code',v)} placeholder="Código único"/><Field label="Descripción *" value={form.description} onChange={v=>set('description',v)} placeholder="Descripción del producto"/>
      <Field label="Marca" value={form.brand} onChange={v=>set('brand',v)} placeholder="Marca"/><Field label="Modelo" value={form.model} onChange={v=>set('model',v)} placeholder="Modelo"/><Field label="Serie" value={form.serial} onChange={v=>set('serial',v)} placeholder="Serie o referencia"/>
      <label className="field"><span>Línea</span><input list="product-family-options" value={form.family||''} maxLength={100} disabled={Boolean(editing)} onChange={e=>set('family',e.target.value)} placeholder={editing?'Sin línea':'Elige o escribe la línea'}/><datalist id="product-family-options">{families.map(name=><option key={name} value={name}/>)}</datalist>{editing&&<small className="field-hint">Se cambia en la pestaña Líneas.</small>}</label><Field label="Categoría" value={form.category} onChange={v=>set('category',v)} placeholder="Categoría"/><Field label="Unidad de medida" value={form.unit} onChange={v=>set('unit',v)} placeholder="UND"/>
      <Field label="Costo unitario" type="number" value={form.unit_cost} onChange={v=>set('unit_cost',Number(v))} placeholder="0.00"/><label className="field"><span>Moneda</span><select value={form.currency} onChange={e=>set('currency',e.target.value)}><option value="PEN">PEN · Soles</option><option value="USD">USD · Dólares</option><option value="EUR">EUR · Euros</option></select></label><Field label="Código alternativo" value={form.alternate_code} onChange={v=>set('alternate_code',v)} placeholder="SKU / referencia"/>
      <label className="field field-wide"><span>Observaciones</span><textarea rows="2" value={form.observations||''} onChange={e=>set('observations',e.target.value)} placeholder="Información adicional"/></label><div className="form-actions"><button className="primary" disabled={saving}>{saving?'Guardando...':editing?'Actualizar producto':'Registrar producto'}</button>{editing&&<button type="button" className="secondary" onClick={cancel}>Cancelar edición</button>}</div>
    </form></div>}
    <div className="catalog-section">
      <div className="catalog-heading">
        <div><h3>Catálogo</h3><span>{data.total.toLocaleString('es-PE')} registros</span></div>
        <label className="compact-import">
          <input type="file" accept=".xlsx" onChange={async e=>{const f=e.target.files?.[0];if(f)try{const r=await uploadFile('/api/products/import',f);const text=`Importación completada: ${r.added} nuevos, ${r.updated} actualizados, ${r.unchanged} sin cambios`;if(r.errors?.length)setError(`${text}; ${r.errors.length} filas con error: ${r.errors.slice(0,3).join(' · ')}`);else{setError('');onNotice(`${text}.`)}await reload()}catch(err){setError(err.message)}e.target.value=''}}/>
          <span>Importar Excel</span>
        </label>
      </div>
      <div className="table-wrap catalog-table"><table><thead><tr><th>Producto</th><th>Clasificación</th><th>Unidad</th><th>Costo</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{filtered.length?filtered.map(p=><tr key={p.id}>
        <td><div className="product-cell"><span className="product-avatar">{String(p.code).slice(0,2).toUpperCase()}</span><ProductPhotoPreview productId={p.id} code={p.code} name={p.description}/></div></td>
        <td><div className="product-classification"><b>{p.family||'Sin línea'}</b><small>{p.category||'Sin categoría'} · {p.brand||'Sin marca'} {p.model?`· ${p.model}`:''}</small></div></td>
        <td>{p.unit}</td><td><b>{p.currency||'PEN'} {Number(p.unit_cost||0).toFixed(2)}</b></td>
        <td><span className={`product-status ${p.active===0?'inactive':'active'}`}>{p.active===0?'Inactivo':'Activo'}</span></td>
        <td><div className="row-actions"><button className="secondary" onClick={()=>startEdit(p)}>Editar</button><button className="secondary" onClick={()=>toggle(p)}>{p.active===0?'Activar':'Inactivar'}</button><button type="button" className="secondary" onClick={() => setGallery(p)}>Ver fotos</button></div></td>
      </tr>):<tr><td colSpan="6" className="muted">{data.rows?'No hay productos para mostrar':'Consultando productos…'}</td></tr>}</tbody></table></div>
      <PaginationControls page={page} pageSize={LIST_PAGE_SIZE} totalItems={data.total} onPageChange={setPage} hideWhenSingle numbered/>
    </div>
    {gallery && !photoProduct && <ProductPhotoGallery product={gallery} editable onClose={() => setGallery(null)} onTakePhoto={() => setPhotoProduct(gallery)}/>}
    {photoProduct && <AuditEvidenceForm catalogOnly line={{ snapshot_code: photoProduct.code, snapshot_description: photoProduct.description }}
      onUpload={saveCatalogPhoto} onClose={() => setPhotoProduct(null)}/>}
  </>;
}

function Field({label,value,onChange,placeholder,type='text'}) { return <label className="field"><span>{label}</span><input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} required={label.endsWith('*')}/></label> }
