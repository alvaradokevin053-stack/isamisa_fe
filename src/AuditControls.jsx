import React from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import { ProgressMeter } from './AuditProgress';

// Controles compartidos por el conteo, el segundo conteo y la conciliación.

export function ExpandButton({ expanded, onToggle }) {
  return <button type="button" className="secondary audit-expand-button" onClick={onToggle} aria-pressed={expanded}
    title={expanded ? 'Volver a la vista normal (Esc)' : 'Ver la lista de productos en toda la ventana'}>
    {expanded ? <><Minimize2 size={16}/> Reducir</> : <><Maximize2 size={16}/> Ampliar</>}</button>;
}

export function FilterChips({ label, filters, value, counts, onChange, disabled = false }) {
  return <div className="audit-filter-chips" role="radiogroup" aria-label={label}>
    {filters.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={value === key}
      className={value === key ? 'selected' : ''} disabled={disabled} onClick={() => onChange(key)}>
      {text}<em>{counts[key]}</em></button>)}
  </div>;
}

export const LIST_PAGE_SIZE = 10;  // tomas, planes y evaluaciones por página

// Primera, última y vecinas de la página actual; `null` marca un salto.
function pageNumbers(page, total) {
  const near = [...new Set([1, page - 1, page, page + 1, total])].filter(value => value >= 1 && value <= total);
  if (total <= 7) return Array.from({length: total}, (_, index) => index + 1);
  return near.flatMap((value, index) => index && value - near[index - 1] > 1 ? [null, value] : [value]);
}

export function PaginationControls({page, pageSize, totalItems, onPageChange, hideWhenSingle=false, numbered=false}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const firstItem = totalItems ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, totalItems);
  if (hideWhenSingle && totalPages <= 1) return null;
  return <div className={`audit-pagination${totalPages <= 1 ? ' single' : ''}`}>
    <span>Mostrando <b>{firstItem}-{lastItem}</b> de <b>{totalItems}</b></span>
    <div>
      <button className="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={15}/> Anterior</button>
      {numbered
        ? <nav className="audit-page-numbers" aria-label="Páginas">{pageNumbers(page, totalPages).map((value, index) => value === null
          ? <span key={`salto-${index}`} aria-hidden="true">…</span>
          : <button key={value} type="button" className={value === page ? 'current' : ''} aria-label={`Página ${value}`} aria-current={value === page ? 'page' : undefined} onClick={() => onPageChange(value)}>{value}</button>)}</nav>
        : <span>Página {page} de {totalPages}</span>}
      <button className="secondary" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Siguiente <ChevronRight size={15}/></button>
    </div>
  </div>;
}

export function AuditKpi({label,value,tone='',announce=false,icon:Icon,meter}) {
  const hasMeter = meter != null && Number.isFinite(Number(meter));
  return <div className={`audit-kpi ${tone}`} aria-live={announce ? 'polite' : undefined} aria-atomic={announce || undefined}>
    <span className="audit-kpi-label">{Icon && <i className="audit-kpi-icon" aria-hidden="true"><Icon size={15}/></i>}{label}</span>
    <strong>{value}</strong>
    {hasMeter && <ProgressMeter className="audit-kpi-meter" value={meter} aria-hidden="true"/>}
  </div>;
}
