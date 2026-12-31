import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowLeftRight, ArrowRight, Ban, CalendarDays, Check, ChevronDown,
  CircleCheck, ClipboardCheck, ClipboardList, Clock, Download, FileSpreadsheet, FileText, Gauge, History,
  Layers, ListChecks, Lock, MapPin, PackagePlus, PackageX, Pencil, Plus, RefreshCw, Save, Scale, ScanLine, Search,
  ShieldCheck, Tag, TrendingDown, TrendingUp, Upload, UserRound, Warehouse, X, Zap
} from 'lucide-react';
import { api } from './api';
import AuditHistory from './AuditHistory';
import { auditEventDetails, createAuditPdf, isAnnulledAudit, isClosedAudit, reconciliationReasonLabel } from './auditReport';
import AuditCancelDialog from './AuditCancelDialog';
import { downloadAuditReconciliation } from './auditExcel';
import InventoryScanner from './InventoryScanner';
import AuditProductForm from './AuditProductForm';
import AuditFamilyChange from './AuditFamilyChange';
import { matchInventoryLabel } from './inventoryLabels';
import AuditAddProduct from './AuditAddProduct';
import AuditQuickCount from './AuditQuickCount';
import AuditPlans from './AuditPlans';
import { PlanLineBanner } from './PlanLineProgress';
import { AuditLabelDialog, AuditLabelPrintDialog, AuditLabelPrintJob, AuditLabelTray, LABEL_REASONS, MAX_LOCATION, labelLocationFor, labelReasonText } from './AuditLabels';
import { isCountedQuantity } from './auditInputs';
import { AnimatedNumber, ProgressMeter } from './AuditProgress';
import { useExpandedCount } from './useExpandedCount';
import { AuditKpi, ExpandButton, FilterChips, LIST_PAGE_SIZE, PaginationControls } from './AuditControls';
import AuditSecondCount, { SecondCountPanel, SecondCountPrompt } from './AuditSecondCount';

const AUDIT_LINES_PER_PAGE = 100;
// La evaluación del almacén no es un paso de la toma: se hace después, con el inventario cerrado, en su propio submódulo.
const workflowSteps = ['Toma de inventario', 'Conciliación', 'Cierre'];
const planWorkflowSteps = ['Conteo de la línea', 'Conciliación', 'Cierre'];
const stepIcons = [ClipboardList, Scale, Lock];
const auditTypeLabels = { GENERAL: 'General', PARCIAL: 'Parcial', SELECTIVA: 'Selectiva' };
const reasons = [
  'FALTANTE', 'SOBRANTE', 'CRUCE DE STOCK', 'INCORRECTO ALMACENAJE',
  'ERROR DE RECEPCIÓN', 'ERROR DE DESPACHO', 'ERROR DE TRANSFERENCIA',
  'ERROR DE REGISTRO', 'PRODUCTO DETERIORADO', 'FALLA DE FABRICA',
  'VENCIDO', 'ERROR SISTEMA', 'OTROS'
];

// Los filtros usan lo guardado, no los borradores: así una fila no desaparece mientras se escribe.
const countFilters = [
  ['TODOS', 'Todos', () => true],
  ['PENDIENTES', 'Pendientes', line => !isCountedQuantity(line.physical_qty)],
  ['DIFERENCIAS', 'Con diferencia', line => isCountedQuantity(line.physical_qty) && Number(line.physical_qty) !== Number(line.system_qty)],
  ['CONFORMES', 'Conformes', line => isCountedQuantity(line.physical_qty) && Number(line.physical_qty) === Number(line.system_qty)],
  ['ETIQUETADOS', 'Etiquetados', line => Number(line.labels_printed || 0) > 0]
];
const reconciliationFilters = [
  ['TODAS', 'Todas', () => true],
  ['DIFERENCIAS', 'Con diferencia', line => Number(line.difference || 0) !== 0],
  ['SIN_CLASIFICAR', 'Sin clasificar', line => Number(line.difference || 0) !== 0 && !String(line.reason || '').trim()]
];


function stepForStatus(status) {
  if (status === 'CONCILIACION') return 1;
  if (status === 'CIERRE') return 2;
  if (status === 'CERRADO' || status === 'CERRADA') return 3;
  return 0;
}

function statusLabel(status) {
  return ({
    EN_PROCESO: 'Conteo en proceso',
    CONCILIACION: 'Conciliación',
    CIERRE: 'Pendiente de cierre',
    CERRADO: 'Cerrado',
    CERRADA: 'Cerrado',
    ANULADO: 'Anulada'
  })[status] || status;
}

// Con un segundo conteo en curso, la toma espera su resultado antes de seguir con la etapa siguiente.
function auditStateLabel(audit) {
  const waiting = audit.second_count_status === 'ABIERTO' && audit.status === 'CONCILIACION';
  return waiting ? 'Segundo conteo' : statusLabel(audit.status);
}

function currency(value, code) {
  return `${code} ${Number(value || 0).toLocaleString('es-PE', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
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

const TRANSFER_POLL_MS = 10000;

function withDraft(line, draft) {
  if (!draft) return line;
  const other = draft.other_reason?.trim();
  const reason = draft.reason === 'OTROS' ? (other ? `OTROS: ${other}` : '') : draft.reason ?? line.reason;
  return { ...line, reason, physical_qty: isCountedQuantity(draft.physical_qty) ? Number(draft.physical_qty) : null,
    condition: draft.condition ?? line.condition, notes: draft.notes ?? line.notes,
    location_code: draft.location_code ?? line.location_code, lot: draft.lot ?? line.lot };
}

export default function AuditOperations({
  tab, setTab, audits, warehouses, auditSubwarehouses, products, refresh, setError,
  selectedAudit, auditLines, auditSummary, openAudit, countLine, auditForm, setAuditForm,
  initialPlanId = null, onEvaluate, uploadFile, isAdmin = false, canSupervise = false, currentUserId = null
}) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [auditPage, setAuditPage] = useState(1);  // página de la lista; se conserva al abrir una toma y volver
  const [planView, setPlanView] = useState({ filter: 'ABIERTOS', page: 1 });  // ídem para la lista de planes
  const auditListRef = useRef(null);
  const [lineSearch, setLineSearch] = useState('');
  const [linePage, setLinePage] = useState(1);
  const [openingAuditId, setOpeningAuditId] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [selectedLine, setSelectedLine] = useState(null);
  const [scanTarget, setScanTarget] = useState(null);
  // Producto cuyo cambio de línea se está confirmando.
  const [familyLine, setFamilyLine] = useState(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [addProduct, setAddProduct] = useState(null);
  const [registerCode, setRegisterCode] = useState('');
  const [quickLineId, setQuickLineId] = useState(null);
  const [lineFilter, setLineFilter] = useState('TODOS');
  const [reconFilter, setReconFilter] = useState('TODAS');
  const [completingCount, setCompletingCount] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [editingReconciliationLine, setEditingReconciliationLine] = useState(null);
  const [events, setEvents] = useState([]);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [countDrafts, setCountDrafts] = useState(() => new Map());
  const [planId, setPlanId] = useState(initialPlanId);
  const [planDraft, setPlanDraft] = useState(null);
  // Etiquetado durante la toma: diálogo del producto, cola de la toma y trabajo de impresión en curso.
  const [labelLine, setLabelLine] = useState(null);
  const [labelQueue, setLabelQueue] = useState([]);
  const [printForm, setPrintForm] = useState(null);
  const [printItems, setPrintItems] = useState(null);

  const currentStep = selectedAudit ? stepForStatus(selectedAudit.status) : 0;
  const { section: countSection, expanded, toggle: toggleExpanded, view: countView, changeView: changeCountView, rememberField } =
    useExpandedCount(tab === 'flujo' && Boolean(selectedAudit) && currentStep === 0);
  const recon = useExpandedCount(tab === 'flujo' && currentStep === 1 && auditSummary?.second_count?.status !== 'ABIERTO');
  // Pregunta del segundo conteo al completar el primero; `secondExpanded` conserva la pantalla ampliada al pasar a él.
  const [secondPrompt, setSecondPrompt] = useState(null);
  const [secondExpanded, setSecondExpanded] = useState(false);
  const [startingSecond, setStartingSecond] = useState(false);
  const secondRequest = useRef(false);
  const secondStatus = auditSummary?.second_count?.status;
  // La ampliación heredada vale solo para la primera vista del segundo conteo, no al reabrir una toma.
  useEffect(() => { if (secondStatus === 'ABIERTO') setSecondExpanded(false); }, [secondStatus]);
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
    // La ubicación queda vinculada a la etiqueta: si el producto ya está en la cola, su etiqueta se actualiza al escribir.
    if ('location_code' in patch) {
      setLabelQueue(current => current.some(item => item.key === line.id)
        ? current.map(item => item.key === line.id ? { ...item, location: labelLocationFor(line, patch, fallbackLocationCode()) } : item)
        : current);
    }
  }
  const productById = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);
  const focusCountLine = useCallback((line, lines) => {
    const index = lines.findIndex(candidate => candidate.id === line.id);
    if (index === -1) return;
    setLineSearch('');
    setLineFilter('TODOS');
    setLinePage(Math.floor(index / AUDIT_LINES_PER_PAGE) + 1);
    setSelectedLine(line.id);
    setScanTarget({ id: line.id, productId: line.product_id, code: line.snapshot_code, description: line.snapshot_description });
    // Con el conteo rápido abierto, el producto escaneado pasa a ser la ficha actual.
    setQuickLineId(current => current == null ? null : line.id);
  }, []);
  const auditStatus = selectedAudit?.status;
  const selectScannedProduct = useCallback(value => {
    const { line, error, missingCode } = matchInventoryLabel(value, auditLines, productById);
    if (missingCode && auditStatus === 'EN_PROCESO') {
      setCameraOpen(false);
      setAddProduct({ term: missingCode, scanned: true });
      return '';
    }
    if (error) return error;
    focusCountLine(line, auditLines);
    setCameraOpen(false);
    return '';
  }, [auditLines, productById, focusCountLine, auditStatus]);
  const selectedSubwarehouses = auditSubwarehouses.filter(item =>
    Number(item.warehouse_id) === Number(auditForm.warehouse_id) && item.active
  );
  const lineFilterCounts = useMemo(() => Object.fromEntries(countFilters.map(([key, , test]) =>
    [key, auditLines.filter(test).length])), [auditLines]);
  const reconFilterCounts = useMemo(() => Object.fromEntries(reconciliationFilters.map(([key, , test]) =>
    [key, auditLines.filter(test).length])), [auditLines]);
  const filteredLines = useMemo(() => {
    const term = lineSearch.trim().toLocaleLowerCase();
    const matchesFilter = countFilters.find(([key]) => key === lineFilter)?.[2] || (() => true);
    return auditLines.filter(line => {
      if (!matchesFilter(line)) return false;
      if (!term) return true;
      const product = productById.get(line.product_id);
      return [
        line.snapshot_code, line.snapshot_description, line.snapshot_family,
        product?.alternate_code, product?.brand, product?.model, product?.serial
      ].some(value => String(value || '').toLocaleLowerCase().includes(term));
    });
  }, [auditLines, lineSearch, lineFilter, productById]);
  const pageCount = Math.max(1, Math.ceil(filteredLines.length / AUDIT_LINES_PER_PAGE));
  const currentLinePage = Math.min(linePage, pageCount);
  const visibleLines = filteredLines.slice(
    (currentLinePage - 1) * AUDIT_LINES_PER_PAGE,
    currentLinePage * AUDIT_LINES_PER_PAGE
  );
  // Otra página, filtro o búsqueda es otra lista: se muestra desde el primer producto.
  useLayoutEffect(() => {
    const table = countSection.current?.querySelector('.audit-count-table');
    if (table) table.scrollTop = 0;
  }, [currentLinePage, lineFilter, lineSearch, countSection]);
  const reconLines = useMemo(() => {
    const matchesFilter = reconciliationFilters.find(([key]) => key === reconFilter)?.[2] || (() => true);
    return auditLines.filter(matchesFilter);
  }, [auditLines, reconFilter]);
  const auditPageCount = Math.max(1, Math.ceil(reconLines.length / AUDIT_LINES_PER_PAGE));
  const currentAuditPage = Math.min(linePage, auditPageCount);
  const visibleAuditLines = reconLines.slice(
    (currentAuditPage - 1) * AUDIT_LINES_PER_PAGE,
    currentAuditPage * AUDIT_LINES_PER_PAGE
  );

  useEffect(() => {
    setCountDrafts(new Map());
    setLineSearch('');
    setLinePage(1);
    setScanTarget(null);
    setSelectedLine(null);
    setCameraOpen(false);
    setRegisterOpen(false);
    setAddProduct(null);
    setQuickLineId(null);
    setLineFilter('TODOS');
    setReconFilter('TODAS');
    setFamilyLine(null);
    setEditingReconciliationLine(null);
    setLabelLine(null);
    setLabelQueue([]);
    setPrintForm(null);
    setPrintItems(null);
  }, [selectedAudit?.id]);

  useEffect(() => {
    if (!scanTarget) return;
    const frame = requestAnimationFrame(() => {
      const quantity = document.getElementById(`physical-${scanTarget.id}`);
      const field = quantity?.disabled ? document.getElementById(`confirm-${scanTarget.id}`) : quantity;
      // Al centro, para que la barra fija inferior no tape la fila.
      field?.scrollIntoView({ block: 'center', inline: 'center' });
      field?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [scanTarget]);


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

  // Otra línea del plan puede enviar un SKU a esta toma o llevárselo: se revisa cada pocos segundos y la toma se actualiza
  // sola. Los conteos escritos sin guardar se conservan.
  const syncRef = useRef(null);
  const watchedId = tab === 'flujo' && selectedAudit?.plan_id && auditStatus === 'EN_PROCESO' ? selectedAudit.id : null;
  const changesCursor = useRef(null);
  const watchedRef = useRef(null);
  syncRef.current = async () => {
    const audit = selectedAudit;
    const cursor = changesCursor.current;
    const result = await api(`/api/audits/${audit.id}/changes${cursor == null ? '' : `?after=${cursor}`}`).catch(() => null);
    // La respuesta se descarta si mientras tanto se abrió otra toma u otra revisión ya la aplicó.
    if (!result || watchedRef.current !== audit.id || changesCursor.current !== cursor) return false;
    changesCursor.current = result.last;
    if (!result.events.length) return false;
    const annulled = result.status === 'ANULADO';
    if (annulled) await refresh();
    await openAudit({ ...audit, status: result.status });
    setHistoryVersion(version => version + 1);
    const codes = action => [...new Set(result.events.filter(event => event.action === action).map(event => event.counted_qty == null ? event.code : `${event.code} (contado: ${event.counted_qty})`))].join(', ');
    const received = codes('RECIBIR_SKU');
    const taken = codes('SKU_EXTRAIDO');
    setError([received && `Llegó de otra línea: ${received}.`, taken && `Pasó a otra línea: ${taken}.`,
      annulled && 'La toma quedó sin SKU y se anuló.'].filter(Boolean).join(' '));
    return true;
  };
  useEffect(() => {
    changesCursor.current = null;
    watchedRef.current = watchedId;
    if (watchedId == null) return undefined;
    syncRef.current();
    const timer = setInterval(() => { if (!document.hidden) syncRef.current?.(); }, TRANSFER_POLL_MS);
    return () => clearInterval(timer);
  }, [watchedId]);

  const visibleAudits = audits.filter(audit => {
    const location = `${warehouses.find(item => item.id === audit.warehouse_id)?.name || ''} ${auditSubwarehouses.find(item => item.id === audit.subwarehouse_id)?.name || ''}`;
    // «Todas» muestra las tomas vigentes; las anuladas tienen su propio filtro.
    const annulled = isAnnulledAudit(audit);
    const matchesStatus = statusFilter === 'ANULADAS' ? annulled : !annulled && (statusFilter === 'TODOS' ||
      (statusFilter === 'ABIERTAS' && !isClosedAudit(audit)) ||
      (statusFilter === 'CERRADO' && isClosedAudit(audit)));
    return matchesStatus && `${audit.number} ${audit.responsible} ${audit.period} ${location}`
      .toLocaleLowerCase().includes(auditSearch.trim().toLocaleLowerCase());
  });

  // La toma parcial se gestiona en el módulo de inventarios parciales: al elegirla se abre ese módulo
  // con el formulario de nuevo plan y los datos ya escritos en la toma.
  function changeAuditType(auditType) {
    if (auditType !== 'PARCIAL') {
      setAuditForm({...auditForm,audit_type:auditType});
      return;
    }
    setPlanDraft({warehouse_id:auditForm.warehouse_id,subwarehouse_id:auditForm.subwarehouse_id,
      responsible:auditForm.responsible,observations:auditForm.observations||''});
    setAuditForm({...auditForm,audit_type:'GENERAL'});
    setShowCreate(false);
    setTab('planes');
  }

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
          audit_type:auditForm.audit_type === 'SELECTIVA' ? 'SELECTIVA' : 'GENERAL',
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

  async function auditCancelled(updated) {
    setCancelOpen(false);
    setCountDrafts(new Map());
    await refresh();
    await openAudit(updated);
    setHistoryVersion(value => value + 1);
    setError(`Toma ${updated.number} anulada. La ubicación quedó libre para crear una nueva toma.`);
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
    const wasExpanded = expanded;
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
          throw new Error(`Especifica el motivo seleccionado como «Otros» para ${line.snapshot_code}.`);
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
      await openAudit({...selectedAudit,status:result.status});
      if (result.differences) {
        setSecondExpanded(wasExpanded);
        setSecondPrompt(selectedAudit.id);
        return;
      }
      setError(`${selectedAudit.plan_id ? 'Conteo de la línea completo' : 'Conteo completo'}. Continúa con la conciliación.`);
    } catch (error) {
      // Un SKU que pasó a otra línea mientras se contaba impide guardar: se actualiza la toma y se avisa cuál fue.
      if (!(watchedId != null && await syncRef.current())) setError(error.message);
    } finally {
      setCompletingCount(false);
    }
  }

  // Los errores vuelven al diálogo para que la persona no pierda lo que escribió.
  async function addProductToCount(product, extras) {
    const line = await api(`/api/audits/${selectedAudit.id}/lines`, {
      method: 'POST', body: JSON.stringify({ product_id: product.id, ...extras })
    });
    setAddProduct(null);
    const updatedLines = await openAudit(selectedAudit);
    setHistoryVersion(version => version + 1);
    if (updatedLines) focusCountLine(line, updatedLines);
    setError(extras.physical_qty == null
      ? `Producto ${line.snapshot_code} agregado a la toma. Registra su conteo físico.`
      : `Producto ${line.snapshot_code} agregado con ${extras.physical_qty} unidades contadas.`);
  }

  // Trae un SKU de otra línea a la que se cuenta; el maestro se recarga porque su línea cambió.
  async function bringProduct(product, payload) {
    const result = await api(`/api/audits/${selectedAudit.id}/bring`, {
      method: 'POST', body: JSON.stringify({ product_id: product.id, ...payload })
    });
    setAddProduct(null);
    const updatedLines = await openAudit(selectedAudit);
    setHistoryVersion(version => version + 1);
    if (updatedLines) focusCountLine(result.line, updatedLines);
    await refresh();
    setError(result.message);
  }

  function openRegisterNew(term) {
    setAddProduct(null);
    setRegisterCode(term);
    setRegisterOpen(true);
  }

  function openQuickCount() {
    const first = filteredLines.find(line => !isCountedQuantity(countDrafts.get(line.id)?.physical_qty ?? line.physical_qty)) || filteredLines[0];
    if (!first) return;
    setScanTarget(null);
    setQuickLineId(first.id);
  }

  async function registerProduct(product) {
    const line = await api(`/api/audits/${selectedAudit.id}/products`, {
      method: 'POST', body: JSON.stringify(product)
    });
    const updatedLines = await openAudit(selectedAudit);
    setRegisterOpen(false);
    setRegisterCode('');
    setHistoryVersion(version => version + 1);
    if (updatedLines) {
      focusCountLine(line, updatedLines);
      // Un producto que no estaba en el maestro casi nunca tiene etiqueta: se ofrece imprimirla en el momento.
      setLabelLine({ line, isNew: true });
      await refresh();
    } else {
      setError(`El producto ${line.snapshot_code} se registró. Actualiza la toma para continuar con su conteo.`);
    }
  }

  // La etiqueta lleva la ubicación escrita para el producto; sin ella, el código del almacén de la toma.
  function fallbackLocationCode() {
    if (!selectedAudit) return '';
    const warehouse = warehouses.find(item => item.id === selectedAudit.warehouse_id);
    const subwarehouse = auditSubwarehouses.find(item => item.id === selectedAudit.subwarehouse_id);
    return subwarehouse?.code || warehouse?.code || '';
  }

  // Tras el cambio de línea el SKU puede haber salido de esta toma: se quitan su borrador y su etiqueta en cola.
  async function familyChanged(result) {
    const line = familyLine;
    setFamilyLine(null);
    if (result.effect !== 'RECLASIFICAR') {
      setCountDrafts(current => { const next = new Map(current); next.delete(line.id); return next; });
      setLabelQueue(current => current.filter(item => item.key !== line.id));
      setScanTarget(current => current?.id === line.id ? null : current);
      setSelectedLine(current => current === line.id ? null : current);
    }
    if (result.audit_annulled) {
      // La toma se quedó sin SKU y se anuló: se recarga con su nuevo estado.
      await refresh();
      const updated = (await api('/api/audits').catch(() => [])).find(item => item.id === selectedAudit.id);
      await openAudit(updated || selectedAudit);
    } else {
      await openAudit(selectedAudit);
      await refresh();  // la línea del SKU cambió en el maestro
    }
    setHistoryVersion(version => version + 1);
    setError(result.message);
  }

  function queueLabel(item) {
    setLabelQueue(current => current.some(entry => entry.key === item.key)
      ? current.map(entry => entry.key === item.key ? item : entry)
      : [...current, item]);
    setLabelLine(null);
    setError(`Etiqueta de ${item.product.code} en la cola (${item.quantity} ${item.quantity === 1 ? 'copia' : 'copias'}). Imprime la cola cuando termines la zona.`);
  }

  // Antes de imprimir se confirma la medida de la etiqueta en el formulario de impresión.
  function printLabels(items) {
    if (printItems || !items.length) return;
    setLabelLine(null);
    // Se imprime con la ubicación vigente de cada producto, aunque haya cambiado después de ponerlo en la cola.
    setPrintForm(items.map(item => ({ ...item, location: labelLocationFor(item.line, countDrafts.get(item.key), fallbackLocationCode()) })));
  }

  function sendToPrinter(settings) {
    setPrintItems({ items: printForm, settings });
    setPrintForm(null);
  }

  // Al cerrar la impresión se registra en la toma qué se etiquetó, cuántas copias y por qué.
  async function labelsPrinted(items) {
    setPrintItems(null);
    const copies = items.reduce((total, item) => total + item.quantity, 0);
    try {
      await api(`/api/audits/${selectedAudit.id}/labels`, {
        method: 'POST',
        body: JSON.stringify({ items: items.map(item => ({
          line_id: item.line.id, copies: item.quantity, reason: item.reason,
          ...(item.location.fromLine ? { location_code: item.location.code.slice(0, MAX_LOCATION) } : {})
        })) })
      });
      const printed = new Set(items.map(item => item.key));
      setLabelQueue(current => current.filter(item => !printed.has(item.key)));
      await openAudit(selectedAudit);
      setHistoryVersion(version => version + 1);
      setError(`${copies} ${copies === 1 ? 'etiqueta enviada' : 'etiquetas enviadas'} a impresión (${items.length} ${items.length === 1 ? 'producto' : 'productos'}). Quedó registrado en la toma.`);
    } catch (error) {
      setError(`Las etiquetas se enviaron a la impresora, pero no se registraron en la toma: ${error.message}`);
    }
  }

  // El segundo conteo cambia cantidades, valorizado y estado: se recarga la toma completa.
  async function reloadSecondCount() {
    setLinePage(1);
    await refresh();
    await openAudit(selectedAudit);
    setHistoryVersion(version => version + 1);
  }

  // Una etapa nueva se muestra desde el inicio; si ofrece el segundo conteo, con ese botón a la vista.
  function showStageStart() {
    setTimeout(() => {
      const offer = document.querySelector('.second-offer');
      if (offer) offer.scrollIntoView({ block: 'center' });
      else window.scrollTo({ top: 0 });
    }, 60);
  }

  async function startSecondCount() {
    if (secondRequest.current) return;  // un doble clic envía una sola petición
    secondRequest.current = true;
    setStartingSecond(true);
    try {
      await api(`/api/audits/${selectedAudit.id}/second-count`, { method: 'POST' });
      await reloadSecondCount();
      window.scrollTo({ top: 0 });
    } catch (error) {
      // Otra persona pudo iniciarlo antes: se muestra cómo está la toma ahora.
      await openAudit(selectedAudit);
      setError(error.message);
    } finally {
      secondRequest.current = false;
      setSecondPrompt(null);
      setStartingSecond(false);
    }
  }

  function declineSecondCount() {
    setSecondPrompt(null);
    showStageStart();
    setError('Conteo completo. Continúa con la conciliación: allí podrás realizar el segundo conteo antes de tu primera decisión.');
  }

  async function secondCountCompleted(result) {
    await reloadSecondCount();
    setError(`Segundo conteo guardado: ${result.matched} de ${result.lines} ${result.lines === 1 ? 'producto cuadra' : 'productos cuadran'} con el sistema. Continúa con la conciliación.`);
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
      setError(selectedAudit.plan_id
        ? 'Línea cerrada. Continúa el plan desde el avance de líneas.'
        : `Auditoría cerrada. Valorizado registrado en ${result.valuation.by_currency.length} moneda(s).`);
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

  if (tab === 'planes' || tab === 'plan') return <AuditPlans tab={tab} onEvaluate={onEvaluate} setTab={setTab} planId={planId} setPlanId={setPlanId}
    view={planView} setView={setPlanView} draft={planDraft} clearDraft={() => setPlanDraft(null)} warehouses={warehouses} subwarehouses={auditSubwarehouses}
    audits={audits} refresh={refresh} openAudit={openAudit} setError={setError} isAdmin={isAdmin} canSupervise={canSupervise} currentUserId={currentUserId}/>;

  if (tab === 'inventariado') return <AuditHistory audits={audits} warehouses={warehouses}
    subwarehouses={auditSubwarehouses} onBack={() => setTab('inicio')}/>;

  if (tab === 'inicio') {
    const listPage = Math.min(auditPage, Math.max(1, Math.ceil(visibleAudits.length / LIST_PAGE_SIZE)));
    const current = audits.filter(audit => !isAnnulledAudit(audit));
    const annulledCount = audits.length - current.length;
    const openAudits = current.filter(audit => !isClosedAudit(audit)).length;
    const stageCounts = workflowSteps.map((_, index) => current.filter(audit => !isClosedAudit(audit) && stepForStatus(audit.status) === index).length);
    const statusOptions = [
      ['TODOS', 'Todas', current.length],
      ['ABIERTAS', 'En curso', openAudits],
      ['CERRADO', 'Cerradas', current.length - openAudits],
      ...(annulledCount || statusFilter === 'ANULADAS' ? [['ANULADAS', 'Anuladas', annulledCount]] : [])
    ];
    return <section className="audit-operation audit-home">
    <div className="audit-page-heading">
      <div className="audit-heading-main"><span className="audit-heading-icon"><ClipboardList size={20}/></span><div><h2>Tomas de inventario</h2></div></div>
      <div className="audit-toolbar-actions"><button className="secondary" onClick={()=>{setPlanDraft(null);setTab('planes')}}><Layers size={16}/> Planes parciales</button><button className="secondary" onClick={()=>setTab('inventariado')}><History size={16}/> Inventariado</button><button className="primary" onClick={()=>setShowCreate(value=>!value)}>{showCreate?<><X size={16}/> Cancelar</>:<><Plus size={16}/> Nueva toma</>}</button></div>
    </div>
    <div className="audit-overview" aria-label="Tomas por etapa">
      {workflowSteps.map((label, index) => {
        const Icon = stepIcons[index];
        return <div key={label} className="audit-overview-item" data-step={index}><span className="audit-overview-icon"><Icon size={17}/></span><div><strong>{stageCounts[index]}</strong><small>{['En conteo', 'En conciliación', 'Por cerrar'][index]}</small></div></div>;
      })}
      <div className="audit-overview-item" data-step="done"><span className="audit-overview-icon"><CircleCheck size={17}/></span><div><strong>{current.length - openAudits}</strong><small>Cerradas</small></div></div>
    </div>
    {showCreate&&<form className="audit-create-form" onSubmit={createAudit}>
      <div className="audit-create-heading audit-field-wide"><span className="audit-heading-icon"><Plus size={18}/></span><div><h3>Nueva toma de inventario</h3></div></div>
      <label className="field"><span>Almacén</span><select required value={auditForm.warehouse_id} onChange={event=>setAuditForm({...auditForm,warehouse_id:event.target.value,subwarehouse_id:''})}><option value="">Seleccionar</option>{warehouses.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      <label className="field"><span>Subalmacén</span><select value={auditForm.subwarehouse_id} onChange={event=>setAuditForm({...auditForm,subwarehouse_id:event.target.value})}><option value="">Almacén principal</option>{selectedSubwarehouses.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      <label className="field"><span>Periodo</span><input type="month" required value={auditForm.period} onChange={event=>setAuditForm({...auditForm,period:event.target.value})}/></label>
      <label className="field"><span>Responsable</span><input required value={auditForm.responsible} onChange={event=>setAuditForm({...auditForm,responsible:event.target.value})} placeholder="Responsable del conteo"/></label>
      <label className="field"><span>Tipo de toma</span><select value={auditForm.audit_type||'GENERAL'} onChange={event=>changeAuditType(event.target.value)}><option value="GENERAL">General</option><option value="PARCIAL">Parcial</option><option value="SELECTIVA">Selectiva</option></select></label>
      <label className="field audit-field-wide"><span>Observaciones</span><textarea rows="2" value={auditForm.observations||''} onChange={event=>setAuditForm({...auditForm,observations:event.target.value})}/></label>
      <div className="audit-create-note audit-field-wide"><ClipboardList size={17}/><span>Se incluyen los productos del stock vigente de la ubicación.</span></div>
      <button className="primary audit-field-wide audit-create-submit">Crear y comenzar <ArrowRight size={16}/></button>
    </form>}
    <div className="audit-history-filters" ref={auditListRef}>
      <div className="product-search"><Search size={16}/><input value={auditSearch} onChange={event=>{setAuditSearch(event.target.value);setAuditPage(1)}} placeholder="Buscar número, almacén o responsable"/></div>
      <div className="audit-segmented" role="radiogroup" aria-label="Filtrar por estado">
        {statusOptions.map(([value, label, count]) => <button key={value} type="button" role="radio" aria-checked={statusFilter===value}
          className={statusFilter===value?'selected':''} onClick={()=>{setStatusFilter(value);setAuditPage(1)}}>{label}<span>{count}</span></button>)}
      </div>
    </div>
    <div className="table-wrap audit-table audit-list-table"><table><thead><tr><th>Auditoría</th><th>Ubicación</th><th>Responsable</th><th>Periodo</th><th>Progreso</th><th>Estado</th><th></th></tr></thead><tbody>
      {visibleAudits.slice((listPage-1)*LIST_PAGE_SIZE,listPage*LIST_PAGE_SIZE).map(audit=>{
        const location=warehouses.find(item=>item.id===audit.warehouse_id);
        const sub=auditSubwarehouses.find(item=>item.id===audit.subwarehouse_id);
        const summary=auditSummary?.id===audit.id?auditSummary:null;
        const step=stepForStatus(audit.status);
        const annulled=isAnnulledAudit(audit);
        return <tr key={audit.id} data-step={annulled?'annulled':step} className={annulled?'audit-row-annulled':undefined}>
          <td data-label="Auditoría"><div className="audit-id-cell"><span className="audit-id-icon">{React.createElement(annulled?Ban:step>=3?CircleCheck:stepIcons[step],{size:16})}</span><div><b>{audit.number}</b><small>{audit.plan_id?'Parcial · línea de plan':auditTypeLabels[audit.audit_type||'GENERAL']||audit.audit_type}</small></div></div></td>
          <td data-label="Ubicación">{location?.name||'—'}{sub&&<small>{sub.name}</small>}</td>
          <td data-label="Responsable">{audit.responsible}</td>
          <td data-label="Periodo">{audit.period}</td>
          <td data-label="Progreso"><div className="audit-row-progress"><span className="audit-mini-steps" aria-hidden="true">{workflowSteps.map((label,index)=><i key={label} className={index<step?'done':index===step?'now':''}/>)}</span><small>{annulled?`Anulada${audit.cancelled_at?` el ${new Date(audit.cancelled_at).toLocaleDateString('es-PE')}`:''}`:summary?`${summary.counted}/${summary.lines} conteos`:step>=3?'Flujo completo':`Paso ${step+1} de ${workflowSteps.length}`}</small></div></td>
          <td data-label="Estado"><span className={`audit-state state-${audit.status.toLowerCase()}`}>{auditStateLabel(audit)}</span></td>
          <td className="audit-open-cell"><button className="secondary" disabled={openingAuditId!==null} onClick={()=>chooseAudit(audit)}>{openingAuditId===audit.id?'Abriendo...':<>{annulled?'Ver detalle':'Abrir flujo'} <ArrowRight size={15}/></>}</button></td>
        </tr>;
      })}
      {!visibleAudits.length&&<tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state"><Search size={22}/><b>No hay auditorías para mostrar.</b></div></td></tr>}
    </tbody></table></div>
    <PaginationControls page={listPage} pageSize={LIST_PAGE_SIZE} totalItems={visibleAudits.length} hideWhenSingle numbered
      onPageChange={value=>{setAuditPage(value);if(auditListRef.current?.getBoundingClientRect().top<0)auditListRef.current.scrollIntoView({block:'start'})}}/>
  </section>;
  }

  if (tab !== 'flujo' || !selectedAudit) return null;

  const isClosed = isClosedAudit(selectedAudit);
  const isAnnulled = isAnnulledAudit(selectedAudit);
  // La toma de una línea de plan asignada a otro gestor solo se consulta (el administrador puede todo).
  const foreignLine = Boolean(selectedAudit.assigned_user_id) && !isAdmin && selectedAudit.assigned_user_id !== currentUserId;
  const canCancel = !isAnnulled && (!isClosed || isAdmin) && !foreignLine;
  const valuation = auditSummary?.valuation || {complete:false,unvalued_lines:[],by_currency:[]};
  const location = warehouses.find(item=>item.id===selectedAudit.warehouse_id);
  const sub = auditSubwarehouses.find(item=>item.id===selectedAudit.subwarehouse_id);
  let countProgress = currentStep===0 && auditLines.length
    ? liveCount.counted / auditLines.length
    : 0;
  const secondCount = auditSummary?.second_count;
  const secondCountOpen = secondCount?.status === 'ABIERTO' && !isAnnulled && !isClosed;
  // En el recorrido, el segundo conteo sigue siendo parte del primer paso.
  const shownStep = secondCountOpen ? 0 : currentStep;
  const shownStatus = isAnnulled || !secondCountOpen ? statusLabel(selectedAudit.status) : 'Segundo conteo';
  if (secondCountOpen) countProgress = secondCount.lines ? 0.9 : 0;
  const progress = isClosed ? 100 : (shownStep + countProgress) / workflowSteps.length * 100;

  const countedPct = auditLines.length ? liveCount.counted / auditLines.length * 100 : 0;
  const labelsEnabled = selectedAudit.status === 'EN_PROCESO' && !foreignLine;
  const openLabel = labelsEnabled ? line => setLabelLine({ line }) : undefined;
  const queuedByLine = new Map(labelQueue.map(item => [item.key, item.quantity]));
  const labelTarget = labelLine && (auditLines.find(line => line.id === labelLine.line.id) || labelLine.line);
  const fallbackLocation = fallbackLocationCode();
  // Cambiar de línea: mismo permiso que contar (toma en conteo y gestor de la toma o administrador).
  const openFamilyChange = labelsEnabled ? line => setFamilyLine(line) : undefined;
  const familyRow = familyLine && auditLines.find(line => line.id === familyLine.id);
  // Con lo escrito en la fila, aunque no se haya guardado: cantidad y observaciones van con el SKU a la otra línea.
  const familyTarget = familyRow && withDraft(familyRow, countDrafts.get(familyRow.id));
  const labeledLines = auditLines.filter(line => Number(line.labels_printed || 0) > 0);
  const CurrentStepIcon = stepIcons[Math.min(currentStep, 2)];

  return <section className="audit-operation audit-workspace" data-step={shownStep}>
    <div className="audit-page-heading audit-workspace-heading">
      <div className="audit-workspace-title">
        {selectedAudit.plan_id
          ? <button className="audit-back-link" onClick={()=>{setPlanId(selectedAudit.plan_id);setTab('plan')}}><ArrowLeft size={15}/> Volver al plan</button>
          : <button className="audit-back-link" onClick={()=>setTab('inicio')}><ArrowLeft size={15}/> Todas las auditorías</button>}
        <div className="audit-title-row"><h2>{selectedAudit.number}</h2><span className={`audit-state state-${selectedAudit.status.toLowerCase()}`}>{shownStatus}</span></div>
        <div className="audit-meta-chips">
          <span><Warehouse size={14}/>{location?.name||'Almacén'}{sub?` · ${sub.name}`:''}</span>
          <span><CalendarDays size={14}/>{selectedAudit.period}</span>
          <span><UserRound size={14}/>{selectedAudit.assigned_user_id ? `Gestor · ${selectedAudit.responsible}` : selectedAudit.responsible}</span>
          <span><Tag size={14}/>{auditTypeLabels[selectedAudit.audit_type||'GENERAL']||selectedAudit.audit_type}</span>
        </div>
      </div>
      <div className="audit-toolbar-actions">
        <button className="secondary" onClick={()=>openAudit(selectedAudit)}><RefreshCw size={16}/> Actualizar</button>
        {canCancel&&<button type="button" className="secondary audit-cancel-button" onClick={()=>setCancelOpen(true)}
          title={isClosed?'Solo administradores: anula una toma cerrada':'Anula esta toma si se creó por error'}><Ban size={16}/> Anular toma</button>}
      </div>
    </div>
    {selectedAudit.plan_id&&!isAnnulled&&<PlanLineBanner audit={selectedAudit} canSupervise={canSupervise} setError={setError}
      onOpenPlan={id=>{setPlanId(id);setTab('plan')}}
      onStarted={async audit=>{await refresh();if(audit.assigned_user_id===currentUserId&&await openAudit(audit))setTab('flujo');}}/>}
    {foreignLine&&!isClosed&&!isAnnulled&&<p className="plan-alert warning audit-gestor-banner" role="status"><Lock size={16}/>Esta toma está asignada a {selectedAudit.responsible}. Puedes consultarla, pero solo su gestor o un administrador puede registrar conteos o cambiarla.</p>}
    {isAnnulled&&<div className="audit-annulled-banner" role="status">
      <span className="audit-annulled-icon"><Ban size={20}/></span>
      <div>
        <b>Toma anulada{selectedAudit.cancelled_at?` el ${new Date(selectedAudit.cancelled_at).toLocaleString('es-PE',{dateStyle:'medium',timeStyle:'short'})}`:''}{selectedAudit.cancelled_by?` por ${selectedAudit.cancelled_by}`:''}</b>
        {selectedAudit.cancel_reason&&<p><span>Motivo:</span> {selectedAudit.cancel_reason}</p>}
        <small>Solo consulta. No se incluye en el Dashboard 360° ni en los reportes.</small>
      </div>
    </div>}
    {cancelOpen&&<AuditCancelDialog audit={selectedAudit} closed={isClosed}
      location={`${location?.name||'Almacén'}${sub?` · ${sub.name}`:''}`}
      stage={shownStatus}
      progress={auditLines.length?`${liveCount.counted} de ${auditLines.length} productos contados`:'Sin productos'}
      onCancelled={auditCancelled} onClose={()=>setCancelOpen(false)}/>}
    <div className={`audit-stepper-wrap${isAnnulled?' annulled':''}`}>
      <ol className="audit-stepper">{(selectedAudit.plan_id?planWorkflowSteps:workflowSteps).map((label,index)=>{
        const completed=!isAnnulled&&(isClosed||index<shownStep);
        const active=!isClosed&&!isAnnulled&&index===shownStep;
        const Icon=stepIcons[index];
        return <li key={label} className={`${completed?'completed':''} ${active?'active':''}`} aria-current={active?'step':undefined}>
          <span className="audit-step-number">{completed?<Check size={16}/>:<Icon size={16}/>}</span>
          <div className="audit-step-text"><small>Paso {index+1}</small><b>{index===0&&secondCountOpen?'Segundo conteo':label}</b></div>
        </li>;
      })}</ol>
      <div className="audit-stepper-meter">
        <ProgressMeter className="audit-stepper-progress" value={progress} markers={[33.3, 66.7]} flow={!isClosed&&!isAnnulled} role="progressbar" aria-label="Avance de la auditoría" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}/>
        <b>{isAnnulled?'Anulada':<><AnimatedNumber value={progress}/>%</>}</b>
      </div>
    </div>

    {currentStep===0&&<section ref={countSection} className={`audit-stage${expanded?` is-expanded view-${countView}`:''}`} onFocus={rememberField}>
      <div className="audit-stage-heading"><div className="audit-heading-main"><span className="audit-heading-icon"><CurrentStepIcon size={19}/></span><div><h3>{expanded?`Conteo físico · ${selectedAudit.number}`:'1. Conteo físico'}</h3>{isAnnulled&&<p>Solo lectura.</p>}
        {expanded&&<div className="audit-expanded-progress"><span><b>{liveCount.counted}</b> de {auditLines.length} contados</span><ProgressMeter className="audit-footer-meter" value={countedPct} aria-hidden="true"/><b>{Math.floor(countedPct)}%</b></div>}
      </div></div><div className="audit-toolbar-actions">
        {expanded&&<div className="audit-segmented audit-view-switch" role="group" aria-label="Columnas visibles">
          {[['esencial','Esencial'],['completa','Completa']].map(([key,text])=><button key={key} type="button" className={countView===key?'selected':''}
            aria-pressed={countView===key} onClick={()=>changeCountView(key)}>{text}</button>)}
        </div>}
        {selectedAudit.status==='EN_PROCESO'&&<>
          <button type="button" className="primary audit-quick-button" onClick={openQuickCount} disabled={completingCount||!filteredLines.length}><Zap size={16}/> Conteo rápido</button>
          <button type="button" className="secondary audit-scan-button" onClick={() => setCameraOpen(true)} disabled={completingCount}><ScanLine size={16}/> Escanear</button>
          <button type="button" className="secondary" onClick={() => setAddProduct({ term: '', scanned: false })} disabled={completingCount}><PackagePlus size={16}/> Agregar producto</button>
        </>}
        <ExpandButton expanded={expanded} onToggle={toggleExpanded}/>
      </div></div>
      <div className="audit-kpis"><AuditKpi icon={Gauge} label="ERI" value={`${liveCount.eri.toFixed(2)}%`} meter={liveCount.eri}/><AuditKpi icon={ListChecks} label="Contados" value={`${liveCount.counted} / ${auditLines.length}`} meter={countedPct} announce/><AuditKpi icon={Clock} label="Pendientes" value={liveCount.pending} tone="warn"/><AuditKpi icon={TrendingDown} label="Faltantes" value={liveCount.shortage} tone="bad"/><AuditKpi icon={TrendingUp} label="Excedentes" value={liveCount.surplus} tone="info"/><AuditKpi icon={PackageX} label="Fallados" value={liveCount.failed}/></div>
      <div className="audit-count-tools"><div className="product-search"><Search size={17}/><input value={lineSearch} onChange={event=>{setLineSearch(event.target.value);setLinePage(1);setScanTarget(null)}} placeholder="Buscar código, descripción, línea, marca o serie"/></div><span className="audit-count-chip">{filteredLines.length} productos</span></div>
      <FilterChips label="Filtrar productos por estado de conteo" filters={countFilters} value={lineFilter} counts={lineFilterCounts}
        onChange={value=>{setLineFilter(value);setLinePage(1);setScanTarget(null)}}/>
      {scanTarget && <div className="audit-scan-match" role="status"><span className="audit-scan-match-icon"><ScanLine size={17}/></span><div><strong>{scanTarget.code} · {scanTarget.description}</strong></div></div>}
      <div className="audit-count-legend" aria-hidden="true"><span className="exact">Conforme</span><span className="shortage">Faltante</span><span className="surplus">Excedente</span><span className="pending">Pendiente</span></div>
      {labelsEnabled && <AuditLabelTray items={labelQueue} busy={Boolean(printItems)} onPrint={printLabels} onClear={() => setLabelQueue([])}
        onRemove={key => setLabelQueue(current => current.filter(item => item.key !== key))}
        onChange={(key, quantity) => setLabelQueue(current => current.map(item => item.key === key ? { ...item, quantity } : item))}/>}
      {quickLineId!=null
        ? <div className="audit-quick-placeholder"><Zap size={20}/><div><b>Conteo rápido en curso</b></div></div>
        : <>
      {/* Ampliado, la paginación va en la barra inferior; una toma anulada no tiene esa barra. */}
      {(!expanded||isAnnulled)&&<PaginationControls page={currentLinePage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={filteredLines.length} onPageChange={setLinePage}/>}
      <div className="table-wrap audit-table audit-count-table"><table><thead><tr><th>Producto</th><th>Sistema</th><th>Físico</th><th>Diferencia</th><th>Condición</th><th>Estado físico</th><th>Motivo</th><th>Ubicación</th><th>Lote</th><th>Notas</th><th>Acciones</th><th><span className="sr-only">Guardar</span></th></tr></thead><tbody>{visibleLines.map(line=>
        <AuditCountRow key={line.id} line={line} disabled={selectedAudit.status!=='EN_PROCESO'} selected={selectedLine===line.id}
          draft={countDrafts.get(line.id)} onDraftChange={updateCountDraft} setError={setError} countLine={countLine}
          onLabel={openLabel} queuedLabels={queuedByLine.get(line.id) || 0} fallbackLocation={fallbackLocation} onChangeFamily={openFamilyChange}/>
      )}{!filteredLines.length&&<tr className="audit-empty-row"><td colSpan="12"><div className="audit-empty-state"><Search size={22}/><b>No hay productos para mostrar.</b></div></td></tr>}</tbody></table></div>
      {!expanded&&<PaginationControls page={currentLinePage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={filteredLines.length} onPageChange={setLinePage} hideWhenSingle/>}
      </>}
      {quickLineId!=null && selectedAudit.status === 'EN_PROCESO' &&
        <AuditQuickCount lines={filteredLines} lineId={quickLineId} onNavigate={setQuickLineId} drafts={countDrafts} onDraftChange={updateCountDraft}
          countLine={countLine} setError={setError} reasons={reasons} reasonLabel={reconciliationReasonLabel}
          counted={liveCount.counted} total={auditLines.length} onScan={() => setCameraOpen(true)} onLabel={openLabel}
          fallbackLocation={fallbackLocation} onChangeFamily={openFamilyChange}
          onClose={() => { setQuickLineId(null); setScanTarget(null); }}/>}
      {addProduct && selectedAudit.status === 'EN_PROCESO' &&
        <AuditAddProduct key={addProduct.term} auditId={selectedAudit.id} onBring={bringProduct} products={products} lines={auditLines} initialTerm={addProduct.term} scanned={addProduct.scanned}
          onAdd={addProductToCount} onRegisterNew={openRegisterNew}
          onGoToLine={line => { setAddProduct(null); focusCountLine(line, auditLines); }} onClose={() => setAddProduct(null)}/>}
      {registerOpen && selectedAudit.status === 'EN_PROCESO' &&
        <AuditProductForm auditId={selectedAudit.id} products={products}
          onUseExisting={code => { setRegisterOpen(false); setRegisterCode(''); setAddProduct({ term: code, scanned: false }); }} initialTerm={registerCode} onRegister={registerProduct} onClose={() => { setRegisterOpen(false); setRegisterCode(''); }}/>}
      {cameraOpen && selectedAudit.status === 'EN_PROCESO' &&
        <InventoryScanner onScan={selectScannedProduct} onClose={() => setCameraOpen(false)}/>}
      {familyTarget && labelsEnabled && <AuditFamilyChange key={familyTarget.id} line={familyTarget} lastSku={auditLines.length === 1}
        onClose={() => setFamilyLine(null)} onChanged={familyChanged}/>}
      {labelTarget && labelsEnabled && <AuditLabelDialog key={labelTarget.id} line={labelTarget} draft={countDrafts.get(labelTarget.id)}
        fallbackLocation={fallbackLocation} isNew={Boolean(labelLine.isNew)} queued={labelQueue.find(item => item.key === labelTarget.id)}
        onLocationChange={value => updateCountDraft(labelTarget, { location_code: value })}
        onClose={() => setLabelLine(null)} onQueue={queueLabel} onPrint={printLabels}/>}
      {printForm && labelsEnabled && <AuditLabelPrintDialog items={printForm} onClose={() => setPrintForm(null)} onPrint={sendToPrinter}/>}
      {printItems && <AuditLabelPrintJob items={printItems.items} settings={printItems.settings} onPrinted={labelsPrinted}
        onFailed={message => { setPrintItems(null); setError(message); }}/>}
      {!isAnnulled&&<div className="audit-action-footer audit-sticky-footer">
        {expanded?<PaginationControls page={currentLinePage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={filteredLines.length} onPageChange={setLinePage}/>
        :<div className="audit-footer-status">
          <div className="audit-footer-figure"><b><AnimatedNumber value={liveCount.counted}/></b><small>de {auditLines.length}</small></div>
          <div className="audit-footer-text"><ProgressMeter className="audit-footer-meter" value={countedPct} flow={selectedAudit.status==='EN_PROCESO'} aria-hidden="true"/><span>{liveCount.pending?`${liveCount.pending} productos pendientes`:auditLines.length?'Conteo completo':'No hay productos en esta auditoría'}</span></div>
        </div>}
        <button className="primary" disabled={!auditLines.length||selectedAudit.status!=='EN_PROCESO'||completingCount} onClick={completeCount}>{completingCount?'Guardando conteo...':<>Completar conteo y continuar <ArrowRight size={16}/></>}</button>
      </div>}
    </section>}

    {secondCountOpen&&<AuditSecondCount key={selectedAudit.id} audit={selectedAudit} info={secondCount} lines={auditLines} productById={productById}
      readOnly={foreignLine} startExpanded={secondExpanded} onReload={reloadSecondCount} onCompleted={secondCountCompleted} setError={setError}/>}
    {!secondCountOpen&&currentStep>=1&&!isAnnulled&&<SecondCountPanel key={selectedAudit.id} info={secondCount} lines={auditLines}
      readOnly={foreignLine} busy={startingSecond}
      onStart={()=>{setSecondExpanded(false);startSecondCount();}}/>}
    {secondPrompt===selectedAudit.id&&secondCount?.status==='DISPONIBLE'&&<SecondCountPrompt info={secondCount} lines={auditLines}
      busy={startingSecond} onAccept={startSecondCount} onDecline={declineSecondCount}/>}

    {!secondCountOpen&&currentStep===1&&<section ref={recon.section} className={`audit-stage recon-stage${recon.expanded?' is-expanded':''}`} onFocus={recon.rememberField}>
      <div className="audit-stage-heading"><div className="audit-heading-main"><span className="audit-heading-icon"><CurrentStepIcon size={19}/></span><div><h3>{recon.expanded?`Conciliación · ${selectedAudit.number}`:'2. Conciliación'}</h3></div></div><div className="audit-toolbar-actions"><ExpandButton expanded={recon.expanded} onToggle={recon.toggle}/></div></div>
      <div className="audit-kpis"><AuditKpi icon={Gauge} label="ERI" value={`${Number(auditSummary?.eri||0).toFixed(2)}%`} meter={Number(auditSummary?.eri||0)}/><AuditKpi icon={CircleCheck} label="Exactos" value={auditSummary?.perfect_lines||0} tone="good"/><AuditKpi icon={TrendingDown} label="Faltantes" value={auditSummary?.shortage_lines||0} tone="bad"/><AuditKpi icon={TrendingUp} label="Excedentes" value={auditSummary?.surplus_lines||0} tone="info"/><AuditKpi icon={PackageX} label="Fallados" value={auditSummary?.factory_failure_lines||0}/></div>
      <h4 className="audit-subheading"><Scale size={16}/> Valorizado de diferencias</h4><ValuationTable valuation={valuation}/>
      <h4 className="audit-subheading"><ListChecks size={16}/> Decisiones por producto</h4>
      <FilterChips label="Filtrar decisiones por producto" filters={reconciliationFilters} value={reconFilter} counts={reconFilterCounts}
        disabled={editingReconciliationLine!==null} onChange={value=>{setReconFilter(value);setLinePage(1)}}/>
      <PaginationControls page={currentAuditPage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={reconLines.length} onPageChange={setLinePage}/>
      <div className="table-wrap audit-table audit-reconciliation-table"><table><thead><tr><th>Producto</th><th>Sistema</th><th>Físico</th><th>Diferencia</th><th>Lote</th><th>Resultado</th><th>Condición</th><th>Observación</th><th>Acción</th></tr></thead><tbody>{visibleAuditLines.map(line=><AuditReconciliationRow key={line.id} line={line} onSave={saveReconciliation} onEditingChange={setEditingReconciliationLine} editingDisabled={editingReconciliationLine!==null&&editingReconciliationLine!==line.id}/>)}{!reconLines.length&&<tr className="audit-empty-row"><td colSpan="9"><div className="audit-empty-state"><CircleCheck size={22}/><b>{reconFilter==='SIN_CLASIFICAR'?'Todas las diferencias están clasificadas.':'No hay productos para mostrar.'}</b></div></td></tr>}</tbody></table></div>
      <PaginationControls page={currentAuditPage} pageSize={AUDIT_LINES_PER_PAGE} totalItems={reconLines.length} onPageChange={setLinePage} hideWhenSingle/>
      <div className="audit-action-footer audit-sticky-footer"><span>{editingReconciliationLine!==null?'Guarda o cancela la edición activa para continuar.':''}</span><button className="primary" disabled={editingReconciliationLine!==null} onClick={prepareClose}>Completar conciliación <ArrowRight size={16}/></button></div>
    </section>}

    {currentStep>=2&&<section className="audit-stage">
      <div className="audit-stage-heading">
        <div className="audit-heading-main"><span className="audit-heading-icon">{isClosed?<ShieldCheck size={19}/>:<Lock size={19}/>}</span><div><h3>{isClosed ? '3. Cierre completado' : '3. Cierre y valorizado'}</h3></div></div>
        {isClosed && <div className="audit-toolbar-actions">
          {!selectedAudit.plan_id&&<button type="button" className="secondary" onClick={()=>onEvaluate({audit_id:selectedAudit.id})}><ClipboardCheck size={16}/>{auditSummary?.evaluation ? 'Ver evaluación' : 'Evaluar almacén'}</button>}
          <button type="button" className="secondary" onClick={exportReconciliationExcel} disabled={exportingExcel}><FileSpreadsheet size={16}/>{exportingExcel ? 'Generando Excel…' : 'Descargar Excel conciliado'}</button>
          <button type="button" className="primary" onClick={exportAuditPdf} disabled={generatingPdf}><FileText size={16}/>{generatingPdf ? 'Generando informe…' : 'Descargar informe PDF'}</button>
        </div>}
      </div>
      {!valuation.complete&&<div className="audit-valuation-warning"><AlertCircle size={17}/><div><b>Valorizado incompleto</b><span>Completa los costos unitarios faltantes para cerrar la auditoría.</span></div></div>}
      <div className="audit-kpis audit-closure-kpis"><AuditKpi icon={Gauge} label="ERI final" value={`${Number(auditSummary?.eri||0).toFixed(2)}%`} meter={Number(auditSummary?.eri||0)}/>{isClosed&&!selectedAudit.plan_id&&<AuditKpi icon={ClipboardCheck} label="Evaluación de almacén" value={auditSummary?.evaluation?`${Number(auditSummary.evaluation.score_percent).toFixed(1)}%`:'Pendiente'} meter={auditSummary?.evaluation?Number(auditSummary.evaluation.score_percent):undefined}/>}<AuditKpi icon={ListChecks} label="Productos conciliados" value={`${auditSummary?.counted||0} / ${auditSummary?.lines||0}`} meter={auditSummary?.lines?auditSummary.counted/auditSummary.lines*100:undefined}/></div>
      <h4 className="audit-subheading"><Scale size={16}/> Valorizado por moneda</h4>
      <ValuationTable valuation={valuation}/>
      {!valuation.complete&&selectedAudit.status==='CIERRE'&&<div className="audit-missing-costs"><p><b>Productos sin costo:</b> {valuation.unvalued_lines?.map(item=>item.code).join(', ')}</p><label className="secondary"><Upload size={16}/> Importar costos (.xlsx)<input type="file" accept=".xlsx" onChange={importMissingCosts}/></label></div>}
      {valuation.complete&&<div className={`audit-closure-stamp ${isClosed?'closed':''}`}><span className="audit-closure-icon">{isClosed?<ShieldCheck size={22}/>:<CircleCheck size={22}/>}</span><div><b>{isClosed?'AUDITORÍA CERRADA':'Lista para cierre'}</b><span>{isClosed&&selectedAudit.closed_at?new Date(selectedAudit.closed_at).toLocaleString():'El cierre es definitivo y bloquea los conteos.'}</span></div></div>}
      {!isClosed&&<div className="audit-action-footer audit-sticky-footer"><span>Montos por moneda, sin conversión.</span><button className="primary" disabled={!valuation.complete} onClick={completeClose}><Lock size={16}/> Confirmar cierre</button></div>}
    </section>}
    <details className="audit-traceability"><summary><History size={16}/><span>Trazabilidad de la operación</span><em>{events.length} eventos</em><ChevronDown size={16} className="audit-traceability-chevron"/></summary><EventList events={events} responsible={selectedAudit.responsible}/></details>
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
  const resultRef = useRef(null);

  useEffect(() => {
    if (editing) resultRef.current?.focus();
  }, [editing]);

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

  const diffClass = Number(line.difference) < 0 ? 'negative' : Number(line.difference) > 0 ? 'positive' : 'exact';
  return <tr className={`audit-line-${diffClass === 'negative' ? 'shortage' : diffClass === 'positive' ? 'surplus' : 'exact'}${editing ? ' is-editing' : ''}`}>
    <td data-label="Producto"><div className="audit-reconciliation-product"><b>{line.snapshot_code}</b><small>{line.snapshot_description}</small></div></td>
    <td data-label="Sistema" className="audit-num">{line.system_qty}</td>
    <td data-label="Físico" className="audit-num">{line.physical_qty}{line.first_count_qty!=null&&<small className="second-previous">1.er conteo: {line.first_count_qty}</small>}</td>
    <td data-label="Diferencia">{editing
      ? <input type="number" step="any" aria-label={`Diferencia de ${line.snapshot_code}`} value={difference} onChange={event=>setDifference(event.target.value)} disabled={saving}/>
      : <b className={`stock-difference ${diffClass}`}>{line.difference>0?'+':''}{line.difference}</b>}</td>
    <td data-label="Lote">{editing
      ? <input aria-label={`Lote de ${line.snapshot_code}`} value={lot} maxLength={80} onChange={event=>setLot(event.target.value)} disabled={saving}/>
      : line.lot||'—'}</td>
    <td data-label="Resultado">{editing
      ? <select ref={resultRef} aria-label={`Resultado de ${line.snapshot_code}`} value={reason} onChange={event=>{
        setReason(event.target.value);
        if (event.target.value === 'FALLA DE FABRICA') setCondition('FALLADO');
      }}>
        <option value="">Sin clasificación</option>
        {line.reason&&!reasons.includes(line.reason)&&<option value={line.reason}>{reconciliationReasonLabel(line.reason)}</option>}
        {reasons.map(option=><option key={option} value={option}>{reconciliationReasonLabel(option)}</option>)}
      </select>
      : line.reason ? <span className="audit-reason-chip">{reconciliationReasonLabel(line.reason)}</span> : <span className="audit-muted-value">{reconciliationReasonLabel(line.reason)}</span>}
    </td>
    <td data-label="Condición">{editing
      ? <select aria-label={`Condición de ${line.snapshot_code}`} value={condition} onChange={event=>setCondition(event.target.value)}>
        <option value="NORMAL">Normal</option>
        <option value="FALLADO">Fallado</option>
      </select>
      : <span className={`audit-condition ${line.condition==='FALLADO'?'failed':''}`}>{line.condition==='FALLADO'?'Fallado':'Normal'}</span>}
    </td>
    <td data-label="Observación" className="audit-notes-cell">{editing
      ? <input aria-label={`Observación de ${line.snapshot_code}`} value={notes} maxLength={2000} onChange={event=>setNotes(event.target.value)}/>
      : line.notes||'—'}
    </td>
    <td data-label="Acción" className="audit-action-cell"><div className="audit-reconciliation-actions">{editing
      ? <>
        <button className="primary compact-btn" disabled={saving||(line.difference!==0&&!reason)} onClick={saveDecision}><Save size={14}/>{saving?'Guardando...':'Guardar'}</button>
        <button className="secondary compact-btn" disabled={saving} onClick={cancelEdit}><X size={14}/> Cancelar</button>
      </>
      : <button className="secondary compact-btn" disabled={editingDisabled} onClick={()=>{setEditing(true);onEditingChange(line.id)}}><Pencil size={14}/> Editar decisión</button>}
    </div></td>
  </tr>;
}

function AuditCountRow({line, disabled, selected, draft, onDraftChange, setError, countLine, onLabel, onChangeFamily, fallbackLocation = '', queuedLabels = 0}) {
  const savedDraft = draft || {};
  const initialQty = savedDraft.physical_qty ?? line.physical_qty ?? '';
  // La ubicación se lee del borrador compartido: así la cambian la fila y el diálogo de etiqueta por igual.
  const locationCode = savedDraft.location_code ?? line.location_code ?? '';
  const labelLocation = labelLocationFor(line, draft, fallbackLocation);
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
      setError('Especifica el motivo seleccionado como «Otros».');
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

  return <tr className={`audit-line-${varianceClass}${selected?' audit-row-selected':''}${countConfirmed?' is-confirmed':''}`}>
    <td data-label="Producto" className="audit-product-col"><div className="product-cell"><label className="audit-count-confirmation" title="Marcar conforme con el stock de sistema"><input id={`confirm-${line.id}`} type="checkbox" aria-label={`Marcar conforme para ${line.snapshot_code}`} checked={countConfirmed} disabled={disabled} onChange={toggleCountConfirmation}/><i aria-hidden="true"><Check size={13}/></i><span>Conforme</span></label><span className="product-avatar">{String(line.snapshot_code).slice(0,2).toUpperCase()}</span><div className="audit-product-text"><b>{line.snapshot_code}</b><small>{line.snapshot_description}</small><small className="audit-product-family"><Layers size={11}/>{line.snapshot_family||'Sin línea'} · {line.snapshot_unit}</small>{Number(line.system_qty)===0&&<em className="audit-zero-badge">Sin stock en sistema</em>}{line.labels_printed>0&&<em className="audit-label-badge" title={`Motivo: ${labelReasonText(line.label_reason)||'—'}`}><Tag size={11}/> Etiquetado ×{line.labels_printed}</em>}</div></div></td>
    <td data-label="Sistema" className="audit-num audit-system-qty">{line.system_qty}</td>
    <td data-label="Físico" className="audit-physical-col"><input id={`physical-${line.id}`} className="audit-physical-input" aria-label={`Conteo físico de ${line.snapshot_code}`} type="number" inputMode="decimal" min="0" step="any" placeholder="—" value={physicalQty} onChange={changePhysicalQty} onKeyDown={jumpToNextPhysical} disabled={disabled||countConfirmed}/></td>
    <td data-label="Diferencia">{difference==null?<span className="audit-variance pending">Pendiente</span>:<b className={`stock-difference ${difference<0?'negative':difference>0?'positive':'exact'}`}>{difference>0?'+':''}{difference}</b>}</td>
    <td data-label="Condición"><span className={`audit-variance ${varianceClass}`}>{variance}</span></td>
    <td data-label="Estado físico"><select aria-label={`Estado físico de ${line.snapshot_code}`} value={condition} onChange={event=>{setCondition(event.target.value);updateDraft({condition:event.target.value})}} disabled={disabled||countConfirmed}><option value="NORMAL">Normal</option><option value="FALLADO">Fallado</option></select></td>
    <td data-label="Motivo" className={!difference&&!reason?'audit-reason-idle':undefined}><select aria-label={`Motivo de ${line.snapshot_code}`} value={reason} onChange={event=>{setReason(event.target.value);updateDraft({reason:event.target.value})}} disabled={disabled||countConfirmed}><option value="">Sin diferencia</option>{reasons.map(option=><option key={option} value={option}>{reconciliationReasonLabel(option)}</option>)}</select>{reason==='OTROS'&&<input className="audit-other-reason" aria-label={`Motivo específico de ${line.snapshot_code}`} value={otherReason} onChange={event=>{setOtherReason(event.target.value);updateDraft({other_reason:event.target.value})}} placeholder="Especifica el motivo" disabled={disabled||countConfirmed}/>}</td>
    <td data-label="Ubicación"><input aria-label={`Ubicación de ${line.snapshot_code}`} value={locationCode} maxLength={MAX_LOCATION}
      onChange={event=>updateDraft({location_code:event.target.value})}
      onKeyDown={event=>{ if (event.key==='Enter' && onLabel) { event.preventDefault(); onLabel(line); } }}
      title={onLabel?'Enter: imprimir la etiqueta con esta ubicación':undefined} placeholder="Ubicación" disabled={disabled}/></td>
    <td data-label="Lote"><input aria-label={`Lote de ${line.snapshot_code}`} value={lot} maxLength="80" onChange={event=>{setLot(event.target.value);updateDraft({lot:event.target.value})}} placeholder="Lote" disabled={disabled||countConfirmed}/></td>
    <td data-label="Notas" className="audit-notes-cell"><input aria-label={`Notas de ${line.snapshot_code}`} value={notes} onChange={event=>{setNotes(event.target.value);updateDraft({notes:event.target.value})}} placeholder="Observación" disabled={disabled||countConfirmed}/></td>
    <td data-label="Acciones" className="audit-actions-cell"><div className="row-actions">
      {onLabel&&<button type="button" className={`secondary compact-btn audit-label-button${queuedLabels?' queued':''}${labelLocation.fromLine?' has-location':''}`} onClick={() => onLabel(line)}
        title={`${queuedLabels?`${queuedLabels} en la cola de impresión · `:''}Imprime con ${labelLocation.fromLine?`la ubicación ${labelLocation.code}`:`el código del almacén${labelLocation.code?` (${labelLocation.code})`:''}`}`}>
        <Tag size={15}/><span className="audit-label-button-text">{queuedLabels?`En cola (${queuedLabels})`:'Etiqueta'}
          <small>{labelLocation.fromLine?<MapPin size={10}/>:null}{labelLocation.code||'Sin ubicación'}</small></span></button>}
      {onChangeFamily&&<button type="button" className="secondary compact-btn audit-family-button" onClick={() => onChangeFamily(line)}
        title={`Pasar ${line.snapshot_code} a otra línea si está mal clasificado`}><ArrowLeftRight size={15}/> Cambiar línea</button>}
      {!onLabel&&!onChangeFamily&&<span className="audit-muted-value">—</span>}</div></td>
    <td className="audit-action-cell audit-save-col"><button className={`secondary audit-save-button${countConfirmed?' confirmed':''}`} disabled={disabled} onClick={saveCount}><Save size={15}/>{countConfirmed?'Guardar conformidad':'Guardar'}</button></td>
  </tr>;
}

// Enter baja al siguiente producto y Shift+Enter sube, como en una hoja de cálculo.
function jumpToNextPhysical(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const fields = [...document.querySelectorAll('.audit-count-table .audit-physical-input:not(:disabled)')];
  const target = fields[fields.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)];
  if (!target) return;
  target.focus({ preventScroll: true });
  target.select();
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
}

function ValuationTable({valuation}) {
  const rows=valuation?.by_currency||[];
  const tone = value => Number(value) < 0 ? 'negative' : Number(value) > 0 ? 'positive' : 'exact';
  return <div className="table-wrap audit-valuation-table"><table><thead><tr><th>Moneda</th><th>Valor sistema</th><th>Valor físico</th><th>Diferencia neta</th><th>Faltantes</th><th>Sobrantes</th></tr></thead><tbody>{rows.map(row=><tr key={row.currency}><td data-label="Moneda"><span className="audit-currency">{row.currency}</span></td><td data-label="Valor sistema" className="audit-num">{currency(row.system_value,row.currency)}</td><td data-label="Valor físico" className="audit-num">{currency(row.physical_value,row.currency)}</td><td data-label="Diferencia neta" className="audit-num"><b className={`stock-difference ${tone(row.difference_value)}`}>{currency(row.difference_value,row.currency)}</b></td><td data-label="Faltantes" className="audit-num audit-money-bad">{currency(row.shortage_value,row.currency)}</td><td data-label="Sobrantes" className="audit-num audit-money-info">{currency(row.surplus_value,row.currency)}</td></tr>)}{!rows.length&&<tr className="audit-empty-row"><td colSpan="6"><div className="audit-empty-state compact"><Scale size={20}/><span>No hay valores disponibles para mostrar.</span></div></td></tr>}</tbody></table>{valuation?.unvalued_lines?.length>0&&<small className="audit-unvalued-count"><AlertCircle size={13}/> {valuation.unvalued_lines.length} producto(s) sin costo unitario.</small>}</div>;
}

function EventList({events,responsible}) {
  if (!events.length) return <div className="audit-event-list"><p className="audit-event-empty">Aún no hay eventos registrados.</p></div>;
  return <div className="audit-event-list">{events.map(event=><div key={event.id}><span className="audit-event-dot"/><div><b>{event.action}</b><p>{auditEventDetails(event.details)}</p><small>{event.actor||responsible} · {new Date(event.created_at).toLocaleString()}</small></div></div>)}</div>;
}
