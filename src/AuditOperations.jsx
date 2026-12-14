import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Camera, Check, ClipboardList, Download, Plus, Search, ScanLine } from 'lucide-react';
import { api, apiUpload, apiUrl } from './api';
import { warehouseAuditCriteria } from './auditCriteria';
import AuditHistory from './AuditHistory';
import { createAuditPdf, isClosedAudit, reconciliationReasonLabel } from './auditReport';
import { downloadAuditReconciliation } from './auditExcel';
import InventoryScanner from './InventoryScanner';
import AuditProductForm from './AuditProductForm';
import AuditEvidenceForm from './AuditEvidenceForm';
import ProductPhotoGallery from './ProductPhotoGallery';
import ProductPhotoPreview from './ProductPhotoPreview';
import { notifyProductPhotos, useProductPhotos } from './productPhotos';
import { matchInventoryLabel } from './inventoryLabels';

const AUDIT_LINES_PER_PAGE = 100;
const workflowSteps = ['Toma de inventario', 'Evaluación de almacenes', 'Conciliación', 'Cierre'];
const reasons = [
  'FALTANTE', 'SOBRANTE', 'CRUCE DE STOCK', 'INCORRECTO ALMACENAJE',
  'ERROR DE RECEPCIÓN', 'ERROR DE DESPACHO', 'ERROR DE TRANSFERENCIA',
  'ERROR DE REGISTRO', 'PRODUCTO DETERIORADO', 'FALLA DE FABRICA',
  'VENCIDO', 'ERROR SISTEMA', 'OTROS'
];

const initialScores = () => warehouseAuditCriteria.flatMap((group, groupIndex) =>
  group.items.map((item, itemIndex) => ({
    criterion: group.name,
    item,
    score: 3,
    max: 5,
    key: `${groupIndex}-${itemIndex}`
  }))
);

function stepForStatus(status) {
  if (status === 'EVALUACION') return 1;
  if (status === 'CONCILIACION') return 2;
  if (status === 'CIERRE') return 3;
  if (status === 'CERRADO' || status === 'CERRADA') return 4;
  return 0;
}

function statusLabel(status) {
  return ({
    EN_PROCESO: 'Conteo en proceso',
    EVALUACION: 'Evaluación de almacenes',
    CONCILIACION: 'Conciliación',
    CIERRE: 'Pendiente de cierre',
    CERRADO: 'Cerrado',
    CERRADA: 'Cerrado'
  })[status] || status;
}

function currency(value, code) {
  return `${code} ${Number(value || 0).toLocaleString('es-PE', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
}

function isCountedQuantity(value) {
  return value != null && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
}

function varianceStatus(physicalQty, systemQty) {
  if (!isCountedQuantity(physicalQty)) return 'Pendiente';
  const difference = Number(physicalQty) - Number(systemQty);
  return difference < 0 ? 'Faltante' : difference > 0 ? 'Excedente' : 'Conforme';
}

function countSummary(lines, drafts) {
  const result = { counted: 0, pending: 0, exact: 0, shortage: 0, surplus: 0, failed: 0 };
  for (const line of lines) {
    const draft = drafts.get(line.id);
    const variance = varianceStatus(draft?.physical_qty ?? line.physical_qty, line.system_qty);
    if (variance === 'Pendiente') continue;
    result.counted += 1;
    if (variance === 'Conforme') result.exact += 1;
    if (variance === 'Faltante') result.shortage += 1;
    if (variance === 'Excedente') result.surplus += 1;
    const condition = draft?.condition ?? line.condition;
    const reason = (draft?.reason ?? line.reason ?? '').trim().toUpperCase();
    if (condition === 'FALLADO' || ['FALLA DE FABRICA', 'FALLA DE FÁBRICA'].includes(reason)) result.failed += 1;
  }
  return { ...result, pending: lines.length - result.counted, eri: result.counted ? result.exact / result.counted * 100 : 0 };
}

export default function AuditOperations({
  tab, setTab, audits, warehouses, auditSubwarehouses, products, refresh, setError,
  selectedAudit, auditLines, auditSummary, openAudit, countLine, auditForm, setAuditForm,
  evaluations, refreshEvaluations, uploadFile
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [lineSearch, setLineSearch] = useState('');
  const [linePage, setLinePage] = useState(1);
  const [openingAuditId, setOpeningAuditId] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [evidenceLine, setEvidenceLine] = useState(null);
  const [evidenceNotice, setEvidenceNotice] = useState('');
  const [gallery, setGallery] = useState(null);
  const [selectedLine, setSelectedLine] = useState(null);
  const [scanTarget, setScanTarget] = useState(null);
  const { photos: referencePhotos } = useProductPhotos(scanTarget?.productId);
  const referencePhoto = referencePhotos?.[0];
  const [exportingExcel, setExportingExcel] = useState(false);
  const [addingProduct, setAddingProduct] = useState('');
  const [adding, setAdding] = useState(false);
  const [completingCount, setCompletingCount] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [editingReconciliationLine, setEditingReconciliationLine] = useState(null);
  const [events, setEvents] = useState([]);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [evaluationScores, setEvaluationScores] = useState(initialScores);
  const [evaluationNotes, setEvaluationNotes] = useState('');
  const [countDrafts, setCountDrafts] = useState(() => new Map());

  const activeEvaluation = evaluations.find(item => Number(item.audit_id) === Number(selectedAudit?.id));
  const currentStep = selectedAudit ? stepForStatus(selectedAudit.status) : 0;
  const liveCount = useMemo(() => countSummary(auditLines, countDrafts), [auditLines, countDrafts]);

  function updateCountDraft(line, patch) {
    setCountDrafts(current => {
      const previous = current.get(line.id) || {
        physical_qty:line.physical_qty ?? '', reason:line.reason || '', condition:line.condition || 'NORMAL',
        notes:line.notes || '', location_code:line.location_code || '', lot:line.lot || '',
        count_confirmed:Boolean(line.count_confirmed)
      };
      return new Map(current).set(line.id, { ...previous, ...patch });
    });
  }
  const productById = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);
  const focusCountLine = useCallback((line, lines) => {
    const index = lines.findIndex(candidate => candidate.id === line.id);
    if (index === -1) return;
    setLineSearch('');
    setLinePage(Math.floor(index / AUDIT_LINES_PER_PAGE) + 1);
    setSelectedLine(line.id);
    setScanTarget({ id: line.id, productId: line.product_id, code: line.snapshot_code, description: line.snapshot_description });
  }, []);
  const selectScannedProduct = useCallback(value => {
    const { line, error } = matchInventoryLabel(value, auditLines, productById);
    if (error) return error;
    focusCountLine(line, auditLines);
    setCameraOpen(false);
    return '';
  }, [auditLines, productById, focusCountLine]);
  const selectedSubwarehouses = auditSubwarehouses.filter(item =>
    Number(item.warehouse_id) === Number(auditForm.warehouse_id) && item.active
  );
  const alreadyAdded = useMemo(() => new Set(auditLines.map(line => line.product_id)), [auditLines]);
  const filteredLines = useMemo(() => {
    const term = lineSearch.trim().toLocaleLowerCase();
    return auditLines.filter(line => {
      if (!term) return true;
      const product = productById.get(line.product_id);
      return [
        line.snapshot_code, line.snapshot_description, line.snapshot_family,
        product?.alternate_code, product?.brand, product?.model, product?.serial
      ].some(value => String(value || '').toLocaleLowerCase().includes(term));
    });
  }, [auditLines, lineSearch, productById]);
  const pageCount = Math.max(1, Math.ceil(filteredLines.length / AUDIT_LINES_PER_PAGE));
  const currentLinePage = Math.min(linePage, pageCount);
  const visibleLines = filteredLines.slice(
    (currentLinePage - 1) * AUDIT_LINES_PER_PAGE,
    currentLinePage * AUDIT_LINES_PER_PAGE
  );
  const auditPageCount = Math.max(1, Math.ceil(auditLines.length / AUDIT_LINES_PER_PAGE));
  const currentAuditPage = Math.min(linePage, auditPageCount);
  const visibleAuditLines = auditLines.slice(
    (currentAuditPage - 1) * AUDIT_LINES_PER_PAGE,
    currentAuditPage * AUDIT_LINES_PER_PAGE
  );
  const filteredProducts = useMemo(() => {
    const term = addingProduct.trim().toLocaleLowerCase();
    if (!term) return [];
    return products.filter(product => !alreadyAdded.has(product.id) &&
      [product.code, product.description, product.family, product.alternate_code, product.brand, product.model, product.serial]
        .some(value => String(value || '').toLocaleLowerCase().includes(term))).slice(0, 10);
  }, [addingProduct, alreadyAdded, products]);

  useEffect(() => {
    setCountDrafts(new Map());
    setLineSearch('');
    setLinePage(1);
    setScanTarget(null);
    setSelectedLine(null);
    setCameraOpen(false);
    setRegisterOpen(false);
    setEvidenceLine(null);
    setEvidenceNotice('');
    setGallery(null);
    setEditingReconciliationLine(null);
  }, [selectedAudit?.id]);

  useEffect(() => {
    if (!scanTarget) return;
    const frame = requestAnimationFrame(() => {
      const quantity = document.getElementById(`physical-${scanTarget.id}`);
      const field = quantity?.disabled ? document.getElementById(`confirm-${scanTarget.id}`) : quantity;
      field?.scrollIntoView({ block: 'nearest', inline: 'center' });
      field?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [scanTarget]);


  useEffect(() => {
    if (!activeEvaluation) {
      setEvaluationScores(initialScores());
      setEvaluationNotes('');
      return;
    }
    const savedByKey = new Map((activeEvaluation.scores || []).map(item => [item.key, item]));
    setEvaluationScores(initialScores().map(item => ({
      ...item,
      score: Number(savedByKey.get(item.key)?.score ?? item.score)
    })));
    setEvaluationNotes(activeEvaluation.observations || '');
  }, [activeEvaluation?.id, selectedAudit?.id]);

  useEffect(() => {
    if (tab !== 'flujo' || !selectedAudit) {
      setEvents([]);
      return undefined;
    }
    let active = true;
    api(`/api/audits/${selectedAudit.id}/history`)
      .then(rows => { if (active) setEvents(rows); })
      .catch(error => setError(error.message));
    return () => { active = false; };
  }, [tab, selectedAudit?.id, selectedAudit?.status, auditSummary?.counted, auditSummary?.lines, historyVersion, setError]);

  const visibleAudits = audits.filter(audit => {
    const location = `${warehouses.find(item => item.id === audit.warehouse_id)?.name || ''} ${auditSubwarehouses.find(item => item.id === audit.subwarehouse_id)?.name || ''}`;
    const matchesStatus = statusFilter === 'TODOS' ||
      (statusFilter === 'ABIERTAS' && !['CERRADO','CERRADA'].includes(audit.status)) ||
      (statusFilter === 'CERRADO' && ['CERRADO','CERRADA'].includes(audit.status));
    return matchesStatus && `${audit.number} ${audit.responsible} ${audit.period} ${location}`
      .toLocaleLowerCase().includes(auditSearch.trim().toLocaleLowerCase());
  });

  async function createAudit(event) {
    event.preventDefault();
    try {
      const created = await api('/api/audits', {
        method:'POST',
        body:JSON.stringify({
          warehouse_id:Number(auditForm.warehouse_id),
          subwarehouse_id:auditForm.subwarehouse_id ? Number(auditForm.subwarehouse_id) : null,
          period:auditForm.period,
          responsible:auditForm.responsible,
          audit_type:'GENERAL',
          observations:auditForm.observations || ''
        })
      });
      setAuditForm({number:'',warehouse_id:'',subwarehouse_id:'',period:new Date().toISOString().slice(0,7),responsible:'',audit_type:'GENERAL',observations:''});
      setShowCreate(false);
      await refresh();
      if (await openAudit(created)) setTab('flujo');
      setError(`Auditoría ${created.number} creada. Inicia el conteo.`);
    } catch (error) {
      setError(error.message);
    }
  }

  async function chooseAudit(audit) {
    if (openingAuditId !== null) return;
    setOpeningAuditId(audit.id);
    try {
      if (await openAudit(audit)) setTab('flujo');
    } finally {
      setOpeningAuditId(null);
    }
  }

  async function completeCount() {
    if (!selectedAudit) return;
    setCompletingCount(true);
    try {
      const lines = auditLines.flatMap(line => {
        const draft = countDrafts.get(line.id);
        const physicalValue = draft ? draft.physical_qty : line.physical_qty;
        if (physicalValue === '' || physicalValue == null) {
          if (draft && line.physical_qty != null) {
            return [{
              line_id:line.id,
              physical_qty:null,
              reason:'',
              condition:draft.condition || line.condition || 'NORMAL',
              notes:draft.notes ?? line.notes ?? '',
              location_code:draft.location_code ?? line.location_code ?? '',
              lot:draft.lot ?? line.lot ?? '',
              count_confirmed:draft.count_confirmed ?? line.count_confirmed ?? false
            }];
          }
          return [];
        }
        const physicalQty = Number(physicalValue);
        if (!Number.isFinite(physicalQty) || physicalQty < 0) {
          throw new Error(`Revisa la cantidad física de ${line.snapshot_code}.`);
        }
        const difference = physicalQty - Number(line.system_qty);
        const automaticReason = difference < 0 ? 'FALTANTE' : difference > 0 ? 'SOBRANTE' : '';
        const selectedReason = draft?.reason ?? line.reason ?? '';
        if (selectedReason === 'OTROS' && !draft?.other_reason?.trim()) {
          throw new Error(`Especifica el motivo seleccionado como OTROS para ${line.snapshot_code}.`);
        }
        return [{
          line_id:line.id,
          physical_qty:physicalQty,
          reason:selectedReason === 'OTROS'
            ? (draft?.other_reason?.trim() ? `OTROS: ${draft.other_reason.trim()}` : '')
            : selectedReason || automaticReason,
          condition:draft?.condition || line.condition || 'NORMAL',
          notes:draft?.notes ?? line.notes ?? '',
          location_code:draft?.location_code ?? line.location_code ?? '',
          lot:draft?.lot ?? line.lot ?? '',
          count_confirmed:draft?.count_confirmed ?? line.count_confirmed ?? false
        }];
      });
      const result = await api(`/api/audits/${selectedAudit.id}/complete-count`, {
        method:'POST', body:JSON.stringify({lines})
      });
      if (!result.complete) {
        await openAudit(selectedAudit);
        const firstPending = auditLines.find(line => {
          const draft = countDrafts.get(line.id);
          const physicalValue = draft?.physical_qty ?? line.physical_qty;
          return physicalValue === '' || physicalValue == null;
        });
        if (firstPending) {
          setLineSearch('');
          setSelectedLine(firstPending.id);
          setTimeout(() => document.getElementById(`physical-${firstPending.id}`)?.focus(), 0);
        }
        setError(`${lines.length?'Conteos guardados. ':'Aún no se registraron cantidades. '}Faltan ${result.pending} productos por contar.`);
        return;
      }
      await refresh();
      await openAudit({...selectedAudit,status:'EVALUACION'});
      setError('Conteo completo. Continúa con la evaluación de almacenes.');
    } catch (error) {
      setError(error.message);
    } finally {
      setCompletingCount(false);
    }
  }

  async function addSelectedProduct(productId) {
    if (!selectedAudit) return;
    setAdding(true);
    try {
      await api(`/api/audits/${selectedAudit.id}/lines`, {
        method:'POST', body:JSON.stringify({product_id:productId})
      });
      setAddingProduct('');
      await openAudit(selectedAudit);
      setHistoryVersion(version=>version+1);
      setError('Producto agregado a la auditoría.');
    } catch (error) {
      setError(error.message);
    } finally {
      setAdding(false);
    }
  }

  async function registerProduct(product) {
    const line = await api(`/api/audits/${selectedAudit.id}/products`, {
      method: 'POST', body: JSON.stringify(product)
    });
    const updatedLines = await openAudit(selectedAudit);
    setRegisterOpen(false);
    setHistoryVersion(version => version + 1);
    if (updatedLines) {
      focusCountLine(line, updatedLines);
      await refresh();
    } else {
      setError(`El producto ${line.snapshot_code} se registró. Actualiza la toma para continuar con su conteo.`);
    }
  }

  async function uploadLineEvidence(line, file, catalogPhoto, note) {
    const body = new FormData();
    if (file) body.append('file', file);
    if (catalogPhoto) body.append('catalog_photo', catalogPhoto, 'catalogo.jpg');
    body.append('observation', note);
    const params = new URLSearchParams({
      warehouse_id:String(selectedAudit.warehouse_id),
      audit_id:String(selectedAudit.id),
      audit_line_id:String(line.id)
    });
    await apiUpload(`/api/audit-evidence?${params}`, body);
    if (catalogPhoto) notifyProductPhotos(line.product_id);
    setEvidenceLine(null);
    setEvidenceNotice(`${file && catalogPhoto ? 'Evidencia y foto de catálogo guardadas' : catalogPhoto ? 'Foto de catálogo guardada' : 'Evidencia guardada'} para ${line.snapshot_code}.`);
    setHistoryVersion(version => version + 1);
  }

  async function saveEvaluation(event) {
    event.preventDefault();
    if (!selectedAudit) return;
    try {
      await api('/api/warehouse-evaluations', {
        method:'POST',
        body:JSON.stringify({
          audit_id:selectedAudit.id,
          warehouse_id:selectedAudit.warehouse_id,
          subwarehouse_id:selectedAudit.subwarehouse_id,
          period:selectedAudit.period,
          auditor:selectedAudit.responsible,
          observations:evaluationNotes,
          scores:evaluationScores
        })
      });
      await refreshEvaluations();
      await openAudit(selectedAudit);
      setHistoryVersion(version=>version+1);
      setError('Evaluación de almacenes guardada y vinculada a esta auditoría.');
    } catch (error) {
      setError(error.message);
    }
  }

  async function continueToReconciliation() {
    if (!selectedAudit) return;
    try {
      await api(`/api/audits/${selectedAudit.id}/reconcile`, {method:'POST'});
      await refresh();
      setLinePage(1);
      await openAudit({...selectedAudit,status:'CONCILIACION'});
      setError('Evaluación completada. Continúa con la conciliación.');
    } catch (error) {
      setError(error.message);
    }
  }

  async function saveReconciliation(lineId, payload) {
    try {
      const line = await api(`/api/audit-lines/${lineId}/reconciliation`, {
        method:'PUT',
        body:JSON.stringify(payload)
      });
      if (!await openAudit({...selectedAudit,status:'CONCILIACION'})) return false;
      setHistoryVersion(version=>version+1);
      setError(`Resultado de conciliación guardado para ${line.snapshot_code}.`);
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    }
  }

  async function prepareClose() {
    if (!selectedAudit) return;
    if (editingReconciliationLine !== null) {
      setError('Guarda o cancela la decisión que estás editando antes de completar la conciliación.');
      return;
    }
    try {
      await api(`/api/audits/${selectedAudit.id}/prepare-close`, {method:'POST'});
      await refresh();
      await openAudit({...selectedAudit,status:'CIERRE'});
      setError('Conciliación completada. Revisa el valorizado antes del cierre.');
    } catch (error) {
      setError(error.message);
    }
  }

  async function completeClose() {
    if (!selectedAudit) return;
    try {
      const result = await api(`/api/audits/${selectedAudit.id}/close`, {method:'POST'});
      await refresh();
      await openAudit({...selectedAudit,status:'CERRADO'});
      setError(`Auditoría cerrada. Valorizado registrado en ${result.valuation.by_currency.length} moneda(s).`);
    } catch (error) {
      setError(error.message);
    }
  }

  async function importMissingCosts(event) {
    const file = event.target.files?.[0];
    if (!file || !selectedAudit) return;
    try {
      const result = await uploadFile(`/api/audits/${selectedAudit.id}/import-costs`, file);
      await openAudit(selectedAudit);
      setHistoryVersion(version=>version+1);
      setError(`Costos completados: ${result.updated}; códigos sin coincidencia: ${result.not_found}.`);
    } catch (error) {
      setError(error.message);
    } finally {
      event.target.value = '';
    }
  }

  async function exportAuditPdf() {
    if (!isClosedAudit(selectedAudit) || generatingPdf) return;
    setGeneratingPdf(true);
    try {
      const warehouse = warehouses.find(item => item.id === selectedAudit.warehouse_id);
      const subwarehouse = auditSubwarehouses.find(item => item.id === selectedAudit.subwarehouse_id);
      const document = await createAuditPdf(selectedAudit, warehouse, subwarehouse);
      document.save(`${selectedAudit.number}_informe.pdf`);
    } catch (error) {
      setError(`No se pudo generar el informe PDF: ${error.message}`);
    } finally {
      setGeneratingPdf(false);
    }
  }

  async function exportReconciliationExcel() {
    if (!isClosedAudit(selectedAudit) || exportingExcel) return;
    setExportingExcel(true);
    try {
      const warehouse = warehouses.find(item => item.id === selectedAudit.warehouse_id);
      const subwarehouse = auditSubwarehouses.find(item => item.id === selectedAudit.subwarehouse_id);
      await downloadAuditReconciliation(selectedAudit, auditLines, warehouse, subwarehouse);
    } catch (error) {
      setError(`No se pudo generar el Excel conciliado: ${error.message}`);
    } finally {
      setExportingExcel(false);
    }
  }

  if (tab === 'inventariado') return <AuditHistory audits={audits} warehouses={warehouses}
    subwarehouses={auditSubwarehouses} onBack={() => setTab('inicio')}/>;

  if (tab === 'inicio') return <section className="audit-operation">
    <div className="audit-page-heading">
      <div><h2>Tomas de inventario</h2><p>Una sola secuencia para contar, evaluar, conciliar y cerrar.</p></div>
      <div className="audit-toolbar-actions"><button className="secondary" onClick={()=>setTab('inventariado')}>Inventariado</button><button className="primary" onClick={()=>setShowCreate(value=>!value)}>{showCreate?'Cancelar':'Nueva toma'}</button></div>
    </div>
    {showCreate&&<form className="audit-create-form" onSubmit={createAudit}>
      <label className="field"><span>Almacén</span><select required value={auditForm.warehouse_id} onChange={event=>setAuditForm({...auditForm,warehouse_id:event.target.value,subwarehouse_id:''})}><option value="">Seleccionar</option>{warehouses.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      <label className="field"><span>Subalmacén</span><select value={auditForm.subwarehouse_id} onChange={event=>setAuditForm({...auditForm,subwarehouse_id:event.target.value})}><option value="">Almacén principal</option>{selectedSubwarehouses.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      <label className="field"><span>Periodo</span><input type="month" required value={auditForm.period} onChange={event=>setAuditForm({...auditForm,period:event.target.value})}/></label>
      <label className="field"><span>Responsable</span><input required value={auditForm.responsible} onChange={event=>setAuditForm({...auditForm,responsible:event.target.value})} placeholder="Responsable del conteo"/></label>
      <label className="field"><span>Tipo de toma</span><select value={auditForm.audit_type||'GENERAL'} onChange={event=>setAuditForm({...auditForm,audit_type:event.target.value})}><option value="GENERAL">General</option><option value="PARCIAL">Parcial</option><option value="SELECTIVA">Selectiva</option></select></label>
      <label className="field audit-field-wide"><span>Observaciones</span><textarea rows="2" value={auditForm.observations||''} onChange={event=>setAuditForm({...auditForm,observations:event.target.value})}/></label>
      <div className="audit-create-note audit-field-wide"><ClipboardList size={17}/><span>El número se genera automáticamente y todos los productos de la última carga de stock de la ubicación se incorporan al conteo.</span></div>
      <button className="primary audit-field-wide">Crear y comenzar</button>
    </form>}
    <div className="audit-history-filters">
      <div className="product-search"><Search size={16}/><input value={auditSearch} onChange={event=>setAuditSearch(event.target.value)} placeholder="Buscar número, almacén o responsable"/></div>
      <select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="TODOS">Todos los estados</option><option value="ABIERTAS">En curso</option><option value="CERRADO">Cerradas</option></select>
    </div>
    <div className="table-wrap audit-table"><table><thead><tr><th>Auditoría</th><th>Ubicación</th><th>Responsable</th><th>Periodo</th><th>Progreso</th><th>Estado</th><th></th></tr></thead><tbody>
      {visibleAudits.map(audit=>{
        const location=warehouses.find(item=>item.id===audit.warehouse_id);
        const sub=auditSubwarehouses.find(item=>item.id===audit.subwarehouse_id);
        const summary=auditSummary?.id===audit.id?auditSummary:null;
        return <tr key={audit.id}><td><b>{audit.number}</b><small>{audit.audit_type||'GENERAL'}</small></td><td>{location?.name||'—'}{sub&&<small>{sub.name}</small>}</td><td>{audit.responsible}</td><td>{audit.period}</td><td>{summary?`${summary.counted}/${summary.lines} conteos`:statusLabel(audit.status)}</td><td><span className={`audit-state state-${audit.status.toLowerCase()}`}>{statusLabel(audit.status)}</span></td><td><button className="secondary" disabled={openingAuditId!==null} onClick={()=>chooseAudit(audit)}>{openingAuditId===audit.id?'Abriendo...':'Abrir flujo'}</button></td></tr>;
      })}
      {!visibleAudits.length&&<tr><td colSpan="7" className="muted">No hay auditorías para mostrar.</td></tr>}
    </tbody></table></div>
  </section>;

  if (tab !== 'flujo' || !selectedAudit) return null;

  const isClosed = isClosedAudit(selectedAudit);
  const evaluationPct = evaluationScores.length
    ? evaluationScores.reduce((total,item)=>total+Number(item.score||0),0) /
      evaluationScores.reduce((total,item)=>total+Number(item.max||5),0) * 100
    : 0;
  const valuation = auditSummary?.valuation || {complete:false,unvalued_lines:[],by_currency:[]};
  const location = warehouses.find(item=>item.id===selectedAudit.warehouse_id);
  const sub = auditSubwarehouses.find(item=>item.id===selectedAudit.subwarehouse_id);
  const countProgress = currentStep===0 && auditLines.length
    ? liveCount.counted / auditLines.length
    : 0;
  const progress = isClosed ? 100 : (currentStep + countProgress) / workflowSteps.length * 100;

  return <section className="audit-operation">
    <div className="audit-page-heading audit-workspace-heading">
      <div><button className="audit-back-link" onClick={()=>setTab('inicio')}><ArrowLeft size={15}/> Todas las auditorías</button><h2>{selectedAudit.number}</h2><p>{location?.name||'Almacén'}{sub?` · ${sub.name}`:''} · {selectedAudit.period} · {selectedAudit.responsible}</p></div>
      <div className="audit-toolbar-actions"><span className={`audit-state state-${selectedAudit.status.toLowerCase()}`}>{statusLabel(selectedAudit.status)}</span><button className="secondary" onClick={()=>openAudit(selectedAudit)}>Actualizar</button></div>
    </div>
    <div className="audit-stepper-wrap">
      <div className="audit-stepper-progress"><span style={{width:`${progress}%`}}/></div>
      <ol className="audit-stepper">{workflowSteps.map((label,index)=>{
        const completed=isClosed||index<currentStep;
        const active=!isClosed&&index===currentStep;
        return <li key={label} className={`${completed?'completed':''} ${active?'active':''}`}><b>{label}</b><span className="audit-step-number">{completed?<Check size={14}/>:index+1}</span></li>;
      })}</ol>
    </div>

    {currentStep===0&&<section className="audit-stage">
      <div className="audit-stage-heading"><div><h3>1. Conteo físico</h3><p>Registra cantidades, condición y evidencia de cada producto.</p></div><div className="audit-toolbar-actions">
        <button type="button" className="secondary" onClick={() => setCameraOpen(true)} disabled={completingCount}><ScanLine size={16}/> Escanear</button>
        <button type="button" className="secondary" onClick={() => setRegisterOpen(true)} disabled={completingCount}><Plus size={16}/> Registrar producto</button>
      </div></div>
      <div className="audit-kpis"><AuditKpi label="ERI" value={`${liveCount.eri.toFixed(2)}%`}/><AuditKpi label="Contados" value={`${liveCount.counted} / ${auditLines.length}`} announce/><AuditKpi label="Pendientes" value={liveCount.pending} tone="warn"/><AuditKpi label="Faltantes" value={liveCount.shortage} tone="bad"/><AuditKpi label="Excedentes" value={liveCount.surplus}/><AuditKpi label="Fallados" value={liveCount.failed}/></div>
      <div className="audit-count-tools"><div className="product-search"><Search size={17}/><input value={lineSearch} onChange={event=>{setLineSearch(event.target.value);setLinePage(1);setScanTarget(null)}} placeholder="Buscar código, descripción, familia, marca o serie"/></div><span>{filteredLines.length} productos</span></div>
      {scanTarget && <div className="audit-scan-match" role="status"><Check size={16}/><div><strong>{scanTarget.code} · {scanTarget.description}</strong><span>Registra el conteo físico en la fila seleccionada.</span></div>
        {referencePhoto && <button type="button" className="catalog-reference" onClick={() => setGallery({ ...scanTarget, id: scanTarget.productId })} aria-label={`Ver fotos de ${scanTarget.code}`}><img src={apiUrl(referencePhoto.url)} alt={`Foto principal de ${scanTarget.code}`}/></button>}
      </div>}
      {evidenceNotice && <div className="audit-scan-match" role="status"><Check size={16}/><strong>{evidenceNotice}</strong></div>}
      <p className="audit-count-scroll-hint">Desliza la tabla para completar todos los campos.</p>
      {selectedAudit.audit_type!=='GENERAL'&&selectedAudit.status==='EN_PROCESO'&&<div className="audit-add-product"><Search size={16}/><input value={addingProduct} onChange={event=>setAddingProduct(event.target.value)} placeholder="Añadir producto por código o descripción"/>{filteredProducts.length>0&&<div className="audit-product-suggestions">{filteredProducts.map(product=><button type="button" key={product.id} disabled={adding} onClick={()=>addSelectedProduct(product.id)}><b>{product.code}</b><span>{product.description}</span></button>)}</div>}</div>}
      <div className="audit-stock-source">Los productos y saldos se toman automáticamente de la última base de data maestra de esta ubicación.</div>
      <PaginationControls page={currentLinePage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={filteredLines.length} onPageChange={setLinePage}/>
      <div className="table-wrap audit-table audit-count-table"><table><thead><tr><th>Producto</th><th>Ubicación</th><th>Lote</th><th>Sistema</th><th>Físico</th><th>Diferencia</th><th>Condición</th><th>Estado físico</th><th>Motivo</th><th>Notas</th><th>Evidencia</th><th></th></tr></thead><tbody>{visibleLines.map(line=>
        <AuditCountRow key={line.id} line={line} disabled={selectedAudit.status!=='EN_PROCESO'} selected={selectedLine===line.id}
          draft={countDrafts.get(line.id)} onDraftChange={updateCountDraft} setError={setError} countLine={countLine} onAttachEvidence={setEvidenceLine}
          onViewPhotos={item => setGallery({ id: item.product_id, code: item.snapshot_code, description: item.snapshot_description })}/>
      )}{!filteredLines.length&&<tr><td colSpan="12" className="muted">No hay productos para mostrar.</td></tr>}</tbody></table></div>
      <PaginationControls page={currentLinePage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={filteredLines.length} onPageChange={setLinePage}/>
      {cameraOpen && selectedAudit.status === 'EN_PROCESO' &&
        <InventoryScanner onScan={selectScannedProduct} onClose={() => setCameraOpen(false)}/>}
      {registerOpen && selectedAudit.status === 'EN_PROCESO' &&
        <AuditProductForm onRegister={registerProduct} onClose={() => setRegisterOpen(false)}/>}
      {evidenceLine && selectedAudit.status === 'EN_PROCESO' &&
        <AuditEvidenceForm line={evidenceLine} onUpload={uploadLineEvidence} onClose={() => setEvidenceLine(null)}/>}
      {gallery && <ProductPhotoGallery product={gallery} onClose={() => setGallery(null)}/>}
      <div className="audit-action-footer"><span>{liveCount.pending?`${liveCount.pending} productos pendientes. Al continuar se guardarán las cantidades ingresadas.`:auditLines.length?'Conteo completo. Al continuar se guardarán las cantidades ingresadas.':'No hay productos en esta auditoría'}</span><button className="primary" disabled={!auditLines.length||selectedAudit.status!=='EN_PROCESO'||completingCount} onClick={completeCount}>{completingCount?'Guardando conteo...':'Completar conteo y continuar'}</button></div>
    </section>}

    {currentStep===1&&<section className="audit-stage">
      <div className="audit-stage-heading"><div><h3>2. Evaluación de almacenes</h3><p>Completa la evaluación para la misma ubicación y periodo de esta auditoría.</p></div>{activeEvaluation&&<span className="audit-evaluation-score">{Number(activeEvaluation.score_percent).toFixed(1)}%</span>}</div>
      <form className="audit-evaluation-form" onSubmit={saveEvaluation}>
        <div className="audit-evaluation-meta"><span>Almacén: <b>{location?.name||'—'}{sub?` / ${sub.name}`:''}</b></span><span>Auditor: <b>{selectedAudit.responsible}</b></span><span>Periodo: <b>{selectedAudit.period}</b></span></div>
        <div className="audit-evaluation-result"><span>Resultado de la evaluación</span><strong>{evaluationPct.toFixed(1)}%</strong></div>
        {warehouseAuditCriteria.map((group,groupIndex)=><section className="audit-criterion-card" key={group.name}><h4>{groupIndex+1}. {group.name}</h4>{group.items.map((item,itemIndex)=>{
          const key=`${groupIndex}-${itemIndex}`;
          const rowIndex=evaluationScores.findIndex(score=>score.key===key);
          return <label className="audit-score-row" key={key}><span>{item}</span><select value={evaluationScores[rowIndex]?.score??3} onChange={event=>setEvaluationScores(scores=>scores.map(score=>score.key===key?{...score,score:Number(event.target.value)}:score))}>{[1,2,3,4,5].map(score=><option key={score} value={score}>{score} · {['','Malo','Deficiente','Regular','Bueno','Excelente'][score]}</option>)}</select></label>;
        })}</section>)}
        <label className="field audit-evaluation-notes"><span>Observaciones de la evaluación</span><textarea rows="3" value={evaluationNotes} onChange={event=>setEvaluationNotes(event.target.value)}/></label>
        <div className="audit-action-footer"><span>{activeEvaluation?'Evaluación guardada; puedes ajustar los puntajes antes de continuar.':'Guarda la evaluación para habilitar la conciliación.'}</span><div><button className="secondary" type="submit">Guardar evaluación</button><button className="primary" type="button" disabled={!activeEvaluation} onClick={continueToReconciliation}>Continuar a conciliación</button></div></div>
      </form>
    </section>}

    {currentStep===2&&<section className="audit-stage">
      <div className="audit-stage-heading"><div><h3>3. Conciliación</h3><p>Verifica diferencias y evidencia antes de preparar el cierre.</p></div><span className="audit-evaluation-score">{auditSummary?.evaluation?`${Number(auditSummary.evaluation.score_percent).toFixed(1)}% evaluación`:'Evaluación anterior'}</span></div>
      <div className="audit-kpis"><AuditKpi label="ERI" value={`${Number(auditSummary?.eri||0).toFixed(2)}%`}/><AuditKpi label="Exactos" value={auditSummary?.perfect_lines||0}/><AuditKpi label="Faltantes" value={auditSummary?.shortage_lines||0} tone="bad"/><AuditKpi label="Excedentes" value={auditSummary?.surplus_lines||0}/><AuditKpi label="Fallados" value={auditSummary?.factory_failure_lines||0}/></div>
      <div className="audit-reconciliation-guidance"><b>Decisión del auditor por producto</b><span>Selecciona “Editar decisión” para clasificar cruces de stock, faltantes, fallas de fábrica u otros resultados y dejar una observación. El conteo físico y el inventario maestro no se modifican.</span></div>
      <h4 className="audit-subheading">Valorizado de diferencias</h4><ValuationTable valuation={valuation}/>
      <PaginationControls page={currentAuditPage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={auditLines.length} onPageChange={setLinePage}/>
      <div className="table-wrap audit-table audit-reconciliation-table"><table><thead><tr><th>Producto</th><th>Sistema</th><th>Físico</th><th>Diferencia</th><th>Lote</th><th>Resultado</th><th>Condición</th><th>Observación</th><th>Acción</th></tr></thead><tbody>{visibleAuditLines.map(line=><AuditReconciliationRow key={line.id} line={line} onSave={saveReconciliation} onEditingChange={setEditingReconciliationLine} editingDisabled={editingReconciliationLine!==null&&editingReconciliationLine!==line.id}/>)}</tbody></table></div>
      <PaginationControls page={currentAuditPage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={auditLines.length} onPageChange={setLinePage}/>
      <div className="audit-action-footer"><span>{editingReconciliationLine!==null?'Guarda o cancela la edición activa para continuar.':'Las decisiones de cada producto quedarán registradas en la trazabilidad.'}</span><button className="primary" disabled={editingReconciliationLine!==null} onClick={prepareClose}>Completar conciliación</button></div>
    </section>}

    {currentStep>=3&&<section className="audit-stage">
      <div className="audit-stage-heading">
        <div><h3>{isClosed ? '4. Cierre completado' : '4. Cierre y valorizado'}</h3><p>{isClosed ? 'La auditoría y su valorizado quedaron registrados.' : 'Revisa el valorizado por moneda antes de cerrar definitivamente.'}</p></div>
        {isClosed && <div className="audit-toolbar-actions">
          <button type="button" className="secondary" onClick={exportReconciliationExcel} disabled={exportingExcel}><Download size={16}/>{exportingExcel ? 'Generando Excel…' : 'Descargar Excel conciliado'}</button>
          <button type="button" className="primary" onClick={exportAuditPdf} disabled={generatingPdf}><Download size={16}/>{generatingPdf ? 'Generando informe…' : 'Descargar informe PDF'}</button>
        </div>}
      </div>
      {!valuation.complete&&<div className="audit-valuation-warning"><AlertCircle size={17}/><div><b>Valorizado incompleto</b><span>Completa los costos unitarios faltantes para cerrar la auditoría.</span></div></div>}
      <div className="audit-kpis audit-closure-kpis"><AuditKpi label="ERI final" value={`${Number(auditSummary?.eri||0).toFixed(2)}%`}/><AuditKpi label="Evaluación de almacén" value={auditSummary?.evaluation?`${Number(auditSummary.evaluation.score_percent).toFixed(1)}%`:'Sin evaluación'}/><AuditKpi label="Productos conciliados" value={`${auditSummary?.counted||0} / ${auditSummary?.lines||0}`}/></div>
      <ValuationTable valuation={valuation}/>
      {!valuation.complete&&selectedAudit.status==='CIERRE'&&<div className="audit-missing-costs"><p>Productos sin costo: {valuation.unvalued_lines?.map(item=>item.code).join(', ')}</p><label className="secondary">Importar costos (.xlsx)<input type="file" accept=".xlsx" onChange={importMissingCosts}/></label></div>}
      {valuation.complete&&<div className="audit-closure-stamp"><b>{isClosed?'AUDITORÍA CERRADA':'Lista para cierre'}</b><span>{isClosed&&selectedAudit.closed_at?new Date(selectedAudit.closed_at).toLocaleString():'El cierre bloqueará los conteos de esta auditoría.'}</span></div>}
      {!isClosed&&<div className="audit-action-footer"><span>El resumen monetario se conserva separado por moneda, sin conversión.</span><button className="primary" disabled={!valuation.complete} onClick={completeClose}>Confirmar cierre</button></div>}
    </section>}
    <details className="audit-traceability"><summary>Trazabilidad de la operación · {events.length} eventos</summary><EventList events={events} responsible={selectedAudit.responsible}/></details>
  </section>;
}

function AuditReconciliationRow({line, onSave, onEditingChange, editingDisabled}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState(line.reason || '');
  const [condition, setCondition] = useState(line.condition || 'NORMAL');
  const [notes, setNotes] = useState(line.notes || '');
  const [difference, setDifference] = useState(line.difference ?? 0);
  const [lot, setLot] = useState(line.lot || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) {
      setReason(line.reason || '');
      setCondition(line.condition || 'NORMAL');
      setNotes(line.notes || '');
      setDifference(line.difference ?? 0);
      setLot(line.lot || '');
    }
  }, [line, editing]);

  async function saveDecision() {
    setSaving(true);
    try {
      const physicalQty = Number(line.system_qty) + Number(difference || 0);
      if (!Number.isFinite(physicalQty) || physicalQty < 0) {
        setSaving(false);
        return;
      }
      if (await onSave(line.id, {reason, condition, notes, physical_qty:physicalQty, lot})) {
        setEditing(false);
        onEditingChange(null);
      }
    } finally {
      setSaving(false);
    }
  }

  function cancelEdit() {
    setEditing(false);
    onEditingChange(null);
  }

  return <tr>
    <td><b>{line.snapshot_code}</b><small>{line.snapshot_description}</small></td>
    <td>{line.system_qty}</td>
    <td>{line.physical_qty}</td>
    <td>{editing
      ? <input type="number" step="any" aria-label={`Diferencia de ${line.snapshot_code}`} value={difference} onChange={event=>setDifference(event.target.value)} disabled={saving}/>
      : <>{line.difference>0?'+':''}{line.difference}</>}</td>
    <td>{editing
      ? <input aria-label={`Lote de ${line.snapshot_code}`} value={lot} maxLength={80} onChange={event=>setLot(event.target.value)} disabled={saving}/>
      : line.lot||'—'}</td>
    <td>{editing
      ? <select aria-label={`Resultado de ${line.snapshot_code}`} value={reason} onChange={event=>{
        setReason(event.target.value);
        if (event.target.value === 'FALLA DE FABRICA') setCondition('FALLADO');
      }}>
        <option value="">Sin clasificación</option>
        {line.reason&&!reasons.includes(line.reason)&&<option value={line.reason}>{reconciliationReasonLabel(line.reason)}</option>}
        {reasons.map(option=><option key={option} value={option}>{reconciliationReasonLabel(option)}</option>)}
      </select>
      : reconciliationReasonLabel(line.reason)}
    </td>
    <td>{editing
      ? <select aria-label={`Condición de ${line.snapshot_code}`} value={condition} onChange={event=>setCondition(event.target.value)}>
        <option value="NORMAL">Normal</option>
        <option value="FALLADO">Fallado</option>
      </select>
      : line.condition==='FALLADO'?'Fallado':'Normal'}
    </td>
    <td>{editing
      ? <input aria-label={`Observación de ${line.snapshot_code}`} value={notes} maxLength={2000} onChange={event=>setNotes(event.target.value)}/>
      : line.notes||'—'}
    </td>
    <td><div className="audit-reconciliation-actions">{editing
      ? <>
        <button className="primary compact-btn" disabled={saving||(line.difference!==0&&!reason)} onClick={saveDecision}>{saving?'Guardando...':'Guardar'}</button>
        <button className="secondary compact-btn" disabled={saving} onClick={cancelEdit}>Cancelar</button>
      </>
      : <button className="secondary compact-btn" disabled={editingDisabled} onClick={()=>{setEditing(true);onEditingChange(line.id)}}>Editar decisión</button>}
    </div></td>
  </tr>;
}

function AuditCountRow({line, disabled, selected, draft, onDraftChange, setError, countLine, onAttachEvidence, onViewPhotos}) {
  const savedDraft = draft || {};
  const initialQty = savedDraft.physical_qty ?? line.physical_qty ?? '';
  const [locationCode, setLocationCode] = useState(savedDraft.location_code ?? line.location_code ?? '');
  const [lot, setLot] = useState(savedDraft.lot ?? line.lot ?? '');
  const savedReason = savedDraft.reason ?? line.reason ?? '';
  const isOtherReason = savedReason.startsWith('OTROS:');
  const [physicalQty, setPhysicalQty] = useState(initialQty);
  const [condition, setCondition] = useState(savedDraft.condition ?? line.condition ?? 'NORMAL');
  const [reason, setReason] = useState(isOtherReason ? 'OTROS' : savedReason || (initialQty === '' ? '' : varianceStatus(initialQty, line.system_qty) === 'Faltante' ? 'FALTANTE' : varianceStatus(initialQty, line.system_qty) === 'Excedente' ? 'SOBRANTE' : ''));
  const [otherReason, setOtherReason] = useState(savedDraft.other_reason ?? (isOtherReason ? savedReason.slice(6).trim() : ''));
  const [notes, setNotes] = useState(savedDraft.notes ?? line.notes ?? '');
  const [countConfirmed, setCountConfirmed] = useState(
    Boolean(savedDraft.count_confirmed ?? line.count_confirmed)
  );

  function updateDraft(patch) {
    onDraftChange(line, patch);
  }

  function changePhysicalQty(event) {
    const value = event.target.value;
    const status = varianceStatus(value, line.system_qty);
    const automaticReason = status === 'Faltante' ? 'FALTANTE' : status === 'Excedente' ? 'SOBRANTE' : '';
    setPhysicalQty(value);
    setCountConfirmed(false);
    setReason(automaticReason);
    setOtherReason('');
    updateDraft({physical_qty:value,reason:automaticReason,other_reason:'',count_confirmed:false});
  }

  function toggleCountConfirmation(event) {
    const confirmed = event.target.checked;
    setCountConfirmed(confirmed);
    if (confirmed) {
      const systemQty = String(line.system_qty);
      setPhysicalQty(systemQty);
      setReason('');
      setOtherReason('');
      updateDraft({
        physical_qty:systemQty,
        reason:'',
        other_reason:'',
        count_confirmed:true,
        beforeConfirmation:{ physical_qty:physicalQty, reason, other_reason:otherReason }
      });
      return;
    }
    const previous = savedDraft.beforeConfirmation;
    if (previous) {
      setPhysicalQty(previous.physical_qty);
      setReason(previous.reason);
      setOtherReason(previous.other_reason);
    }
    updateDraft({ ...previous, beforeConfirmation:null, count_confirmed:false });
  }

  async function saveCount() {
    if (reason === 'OTROS' && !otherReason.trim()) {
      setError('Especifica el motivo seleccionado como OTROS.');
      return;
    }
    const variance = varianceStatus(physicalQty, line.system_qty);
    const automaticReason = variance === 'Faltante' ? 'FALTANTE' : variance === 'Excedente' ? 'SOBRANTE' : '';
    const savedReason = reason === 'OTROS' ? `OTROS: ${otherReason.trim()}` : reason || automaticReason;
    updateDraft({
      physical_qty:physicalQty,reason:savedReason,other_reason:otherReason,condition,notes,
      location_code:locationCode,lot,count_confirmed:countConfirmed
    });
    const saved = await countLine(line, physicalQty, savedReason, notes, condition, locationCode, '', '', countConfirmed, lot);
    if (saved && countConfirmed) updateDraft({beforeConfirmation:null});
  }

  const variance = varianceStatus(physicalQty, line.system_qty);
  const difference = variance === 'Pendiente' ? null : Number(physicalQty) - Number(line.system_qty);
  const varianceClass = variance === 'Faltante' ? 'shortage' :
    variance === 'Excedente' ? 'surplus' : variance === 'Conforme' ? 'exact' : 'pending';

  return <tr className={selected?'audit-row-selected':''}>
    <td><div className="product-cell"><label className="audit-count-confirmation"><input id={`confirm-${line.id}`} type="checkbox" aria-label={`Marcar conforme para ${line.snapshot_code}`} checked={countConfirmed} disabled={disabled} onChange={toggleCountConfirmation}/><span>Conforme</span></label><span className="product-avatar">{String(line.snapshot_code).slice(0,2).toUpperCase()}</span><ProductPhotoPreview productId={line.product_id} code={line.snapshot_code} name={line.snapshot_description}><small>{line.snapshot_family||'Sin familia'} · {line.snapshot_unit}</small></ProductPhotoPreview></div></td>
    <td><input aria-label={`Ubicación de ${line.snapshot_code}`} value={locationCode} maxLength="80" onChange={event=>{setLocationCode(event.target.value);updateDraft({location_code:event.target.value})}} placeholder="Ubicación" disabled={disabled||countConfirmed}/></td>
    <td><input aria-label={`Lote de ${line.snapshot_code}`} value={lot} maxLength="80" onChange={event=>{setLot(event.target.value);updateDraft({lot:event.target.value})}} placeholder="Lote" disabled={disabled||countConfirmed}/></td>
    <td>{line.system_qty}</td>
    <td><input id={`physical-${line.id}`} aria-label={`Conteo físico de ${line.snapshot_code}`} type="number" inputMode="decimal" min="0" step="any" value={physicalQty} onChange={changePhysicalQty} disabled={disabled||countConfirmed}/></td>
    <td>{difference==null?<span className="audit-variance pending">Pendiente</span>:<b className={`stock-difference ${difference<0?'negative':difference>0?'positive':'exact'}`}>{difference>0?'+':''}{difference}</b>}</td>
    <td><span className={`audit-variance ${varianceClass}`}>{variance}</span></td>
    <td><select value={condition} onChange={event=>{setCondition(event.target.value);updateDraft({condition:event.target.value})}} disabled={disabled||countConfirmed}><option value="NORMAL">Normal</option><option value="FALLADO">Fallado</option></select></td>
    <td><select value={reason} onChange={event=>{setReason(event.target.value);updateDraft({reason:event.target.value})}} disabled={disabled||countConfirmed}><option value="">Sin diferencia</option>{reasons.map(option=><option key={option} value={option}>{reconciliationReasonLabel(option)}</option>)}</select>{reason==='OTROS'&&<input className="audit-other-reason" value={otherReason} onChange={event=>{setOtherReason(event.target.value);updateDraft({other_reason:event.target.value})}} placeholder="Especifica el motivo" disabled={disabled||countConfirmed}/>}</td>
    <td><input value={notes} onChange={event=>{setNotes(event.target.value);updateDraft({notes:event.target.value})}} placeholder="Observación" disabled={disabled||countConfirmed}/></td>
    <td><div className="row-actions"><button type="button" className="secondary compact-btn" disabled={disabled} onClick={() => onAttachEvidence(line)}><Camera size={15}/> Adjuntar</button>
      <button type="button" className="secondary compact-btn" onClick={() => onViewPhotos(line)}>Ver fotos</button></div></td>
    <td><button className="secondary" disabled={disabled} onClick={saveCount}>{countConfirmed?'Guardar conformidad':'Guardar'}</button></td>
  </tr>;
}

function PaginationControls({page, pageSize, totalItems, onPageChange}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const firstItem = totalItems ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, totalItems);
  return <div className="audit-pagination">
    <span>Mostrando {firstItem}-{lastItem} de {totalItems}</span>
    <div>
      <button className="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Anterior</button>
      <span>Página {page} de {totalPages}</span>
      <button className="secondary" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Siguiente</button>
    </div>
  </div>;
}

function AuditKpi({label,value,tone='',announce=false}) {
  return <div className={`audit-kpi ${tone}`} aria-live={announce ? 'polite' : undefined} aria-atomic={announce || undefined}><span>{label}</span><strong>{value}</strong></div>;
}

function ValuationTable({valuation}) {
  const rows=valuation?.by_currency||[];
  return <div className="table-wrap audit-valuation-table"><table><thead><tr><th>Moneda</th><th>Valor sistema</th><th>Valor físico</th><th>Diferencia neta</th><th>Faltantes</th><th>Sobrantes</th></tr></thead><tbody>{rows.map(row=><tr key={row.currency}><td><b>{row.currency}</b></td><td>{currency(row.system_value,row.currency)}</td><td>{currency(row.physical_value,row.currency)}</td><td>{currency(row.difference_value,row.currency)}</td><td>{currency(row.shortage_value,row.currency)}</td><td>{currency(row.surplus_value,row.currency)}</td></tr>)}{!rows.length&&<tr><td colSpan="6" className="muted">No hay valores disponibles para mostrar.</td></tr>}</tbody></table>{valuation?.unvalued_lines?.length>0&&<small className="audit-unvalued-count">{valuation.unvalued_lines.length} producto(s) sin costo unitario.</small>}</div>;
}

function EventList({events,responsible}) {
  return <div className="audit-event-list">{events.map(event=><div key={event.id}><span className="audit-event-dot"/><div><b>{event.action}</b><p>{event.details}</p><small>{event.actor||responsible} · {new Date(event.created_at).toLocaleString()}</small></div></div>)}</div>;
}
