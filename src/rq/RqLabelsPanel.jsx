import React, { useEffect, useState } from 'react';
import { Download, Eye, Loader2, Printer, QrCode, Settings2 } from 'lucide-react';
import { post } from './rqModel';
import { Dialog, Empty, Field, ReasonDialog, Tag } from './RqUi';
import { LABEL_TEMPLATES, RQ_LABEL_LIMITS, buildLabelsPdf, isValidRqLabelSize, labelConfig, printPdf, saveLabelConfig } from './rqLabels';
import { PrintChecklist } from '../LabelPrecision';

// Acciones de etiquetas: vista previa, imprimir una o todas, PDF, reimpresión auditada y configuración de impresora.
export default function RqLabelsPanel({ labels, ctx, onPrinted, disabled, title = 'Etiquetas por bulto' }) {
  const { meta, fail, notify } = ctx;
  const [config, setConfig] = useState(() => labelConfig(meta.settings));
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);
  const [reprint, setReprint] = useState(null);
  const [configOpen, setConfigOpen] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function run(selected, kind, reason = '') {
    const printed = selected.some(label => label.print_count > 0);
    if ((printed || kind === 'REIMPRESION') && !reason) { setReprint({ selected, kind }); return; }
    setBusy(kind + selected.map(label => label.label_id).join());
    try {
      const result = await post('/api/rq/labels/print', { label_ids: selected.map(label => label.label_id),
        kind: printed ? 'REIMPRESION' : kind === 'PDF' ? 'PDF' : 'IMPRESION', reason });
      const doc = await buildLabelsPdf(result.labels, config);
      if (kind === 'PDF') doc.save(`Etiquetas_${result.labels[0]?.rq || 'RQ'}.pdf`);
      else printPdf(doc);
      notify(`${result.message} Confirma en la impresora que salieron correctamente.`);
      onPrinted?.();
    } catch (error) { fail(error); }
    finally { setBusy(null); }
  }
  async function showPreview(selected) {
    try {
      const doc = await buildLabelsPdf(selected, config);
      setPreview({ url: URL.createObjectURL(doc.output('blob')), count: selected.length });
    } catch (error) { fail(error); }
  }

  return <div className="rq-labels">
    <div className="rq-section-head">
      <div><h3><QrCode size={16}/>{title}</h3><p>Una etiqueta por bulto con identificador único y QR de trazabilidad. Formato {config.width}×{config.height} mm · {config.printer}.</p></div>
      <div className="rq-actions">
        <button type="button" className="secondary compact-btn" onClick={() => setConfigOpen(true)}><Settings2 size={14}/> CONFIGURAR IMPRESORA</button>
        <button type="button" className="secondary compact-btn" disabled={!labels.length} onClick={() => showPreview(labels)}><Eye size={14}/> VISTA PREVIA</button>
        <button type="button" className="secondary compact-btn" disabled={!labels.length || disabled || busy} onClick={() => run(labels, 'PDF')}><Download size={14}/> DESCARGAR PDF</button>
        <button type="button" className="primary compact-btn" disabled={!labels.length || disabled || busy} onClick={() => run(labels, 'IMPRESION')}><Printer size={14}/> IMPRIMIR TODAS</button>
      </div>
    </div>
    {labels.length ? <div className="rq-label-grid">{labels.map(label => <article key={label.label_id} className="rq-label-card">
      <header><b>{label.visible_number}</b><Tag color={label.print_count ? '#16A34A' : '#CA8A04'}>{label.print_count ? `Impresa ×${label.print_count}` : 'Sin imprimir'}</Tag></header>
      <strong>{label.dest_warehouse}</strong><small>{label.dest_address || 'Dirección N/D'}</small>
      <code>{label.package_code}</code><small>Versión {label.version}{label.weight ? ` · ${label.weight} kg` : ''}</small>
      <footer>
        <button type="button" className="secondary compact-btn" onClick={() => showPreview([label])} aria-label={`Vista previa ${label.package_code}`}><Eye size={14}/></button>
        <button type="button" className="secondary compact-btn" disabled={disabled || busy} onClick={() => run([label], label.print_count ? 'REIMPRESION' : 'IMPRESION')}>
          {busy?.includes(String(label.label_id)) ? <Loader2 size={14} className="spin"/> : <Printer size={14}/>} {label.print_count ? 'REIMPRIMIR' : 'IMPRIMIR ETIQUETA'}</button>
      </footer>
    </article>)}</div> : <Empty icon={QrCode} title="Sin etiquetas vigentes" text="Guarda la cantidad de bultos para generarlas."/>}
    {preview && <Dialog title="Vista previa de etiquetas" subtitle={`${preview.count} etiqueta(s)`} onClose={() => setPreview(null)} size="lg">
      <iframe className="rq-doc-frame" title="Vista previa" src={preview.url}/></Dialog>}
    {reprint && <ReasonDialog title="Reimprimir etiqueta" subtitle="Se reimprime la misma etiqueta del bulto."
      label="Motivo de reimpresión" confirmLabel="Reimprimir" onClose={() => setReprint(null)}
      onConfirm={async ({ reason }) => { if (!meta.user.can.reprint) throw new Error('No tienes permiso para reimprimir etiquetas.'); await run(reprint.selected, reprint.kind === 'PDF' ? 'PDF' : 'REIMPRESION', reason); }}/>}
    {configOpen && <PrinterDialog config={config} onClose={() => setConfigOpen(false)} onSave={next => { saveLabelConfig(next); setConfig(next); setConfigOpen(false); notify('Configuración de impresión guardada en este equipo.'); }}/>}
  </div>;
}

function PrinterDialog({ config, onSave, onClose }) {
  const [form, setForm] = useState({ ...config, width: String(config.width), height: String(config.height) });
  const width = Number(String(form.width).replace(',', '.'));
  const height = Number(String(form.height).replace(',', '.'));
  const valid = isValidRqLabelSize(width, height);
  const presets = [[100, 70, 'Térmica 100×70'], [100, 150, 'Térmica 100×150 (4×6")'], [80, 50, 'Térmica 80×50'], [148, 105, 'A6 horizontal'], [210, 148, 'A5 horizontal']];
  return <Dialog title="Configurar impresora" subtitle="La impresora se elige en el diálogo de impresión." onClose={onClose} size="sm">
    <form className="rq-form-stack" onSubmit={event => { event.preventDefault(); if (valid) onSave({ ...form, width, height }); }}>
      <div className="rq-presets">{presets.map(([presetWidth, presetHeight, label]) => <button type="button" key={label} className={Number(form.width) === presetWidth && Number(form.height) === presetHeight ? 'selected' : ''}
        onClick={() => setForm({ ...form, width: String(presetWidth), height: String(presetHeight) })}>{label}</button>)}</div>
      <div className="rq-grid two">
        <Field label="Ancho (mm)"><input type="number" inputMode="decimal" step="0.5" min={RQ_LABEL_LIMITS.width[0]} max={RQ_LABEL_LIMITS.width[1]} required value={form.width} onChange={event => setForm({ ...form, width: event.target.value })}/></Field>
        <Field label="Alto (mm)"><input type="number" inputMode="decimal" step="0.5" min={RQ_LABEL_LIMITS.height[0]} max={RQ_LABEL_LIMITS.height[1]} required value={form.height} onChange={event => setForm({ ...form, height: event.target.value })}/></Field>
      </div>
      {valid
        ? <PrintChecklist width={width} height={height}/>
        : <p className="label-size-error" role="alert">Ingresa un ancho entre {RQ_LABEL_LIMITS.width[0]} y {RQ_LABEL_LIMITS.width[1]} mm y un alto entre {RQ_LABEL_LIMITS.height[0]} y {RQ_LABEL_LIMITS.height[1]} mm.</p>}
      <Field label="Plantilla"><select value={form.template} onChange={event => setForm({ ...form, template: event.target.value })}>
        {Object.entries(LABEL_TEMPLATES).map(([key, template]) => <option key={key} value={key}>{template.name}</option>)}</select></Field>
      <Field label="Impresora / método"><input value={form.printer} onChange={event => setForm({ ...form, printer: event.target.value })}/></Field>
      <div className="rq-dialog-foot inline"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={!valid}>Guardar</button></div>
    </form>
  </Dialog>;
}
