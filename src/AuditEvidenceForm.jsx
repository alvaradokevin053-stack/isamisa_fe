import React, { useEffect, useRef, useState } from 'react';
import { Camera, Paperclip } from 'lucide-react';
import { isEvidencePhoto, prepareEvidencePhoto } from './evidenceImages';

const initialCrop = { zoom: 1, horizontal: 50, vertical: 50 };
// El servidor acepta evidencias de hasta 10 MB.
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
// Las cámaras de teléfono generan fotos de 5 a 25 MB: sobre este tamaño se reducen antes de subirlas.
const MAX_ORIGINAL_PHOTO_BYTES = 2 * 1024 * 1024;

export default function AuditEvidenceForm({ line, onUpload, onClose, catalogOnly = false }) {
  const dialog = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [evidence, setEvidence] = useState(!catalogOnly);
  const [catalog, setCatalog] = useState(catalogOnly);
  const [crop, setCrop] = useState(initialCrop);
  const [cropForPreview, setCropForPreview] = useState(initialCrop);
  const [catalogFile, setCatalogFile] = useState(null);
  const [catalogUrl, setCatalogUrl] = useState('');
  const [processing, setProcessing] = useState(false);
  const [processingError, setProcessingError] = useState('');
  const photo = file && (file.type.startsWith('image/') || isEvidencePhoto(file.name));
  const cropChanged = Object.keys(initialCrop).some(field => crop[field] !== cropForPreview[field]);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    if (!photo) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, photo]);

  useEffect(() => {
    setCatalogFile(null);
    setProcessingError('');
    if (!catalog || !photo) { setProcessing(false); return; }
    let active = true;
    setProcessing(true);
    async function processPhoto() {
      try {
        const { prepareCatalogPhoto } = await import('./catalogCutout');
        const blob = await prepareCatalogPhoto(file, cropForPreview);
        if (active) setCatalogFile(blob);
      } catch (err) {
        if (active) setProcessingError(err.message);
      } finally {
        if (active) setProcessing(false);
      }
    }
    void processPhoto();
    return () => { active = false; };
  }, [catalog, file, photo, cropForPreview]);

  useEffect(() => {
    if (!catalogFile) { setCatalogUrl(''); return; }
    const url = URL.createObjectURL(catalogFile);
    setCatalogUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [catalogFile]);

  function pickFile(event) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (selected) {
      const image = selected.type.startsWith('image/') || isEvidencePhoto(selected.name);
      if (catalogOnly && !image) { setError('Selecciona una imagen para la foto de catálogo.'); return; }
      if (!image && selected.size > MAX_EVIDENCE_BYTES) { setError('El archivo supera el límite de 10 MB.'); return; }
      setFile(selected);
      setCrop(initialCrop);
      setCropForPreview(initialCrop);
      if (!image) {
        setCatalog(false);
        setEvidence(true);
      }
      setError('');
    }
  }

  const canSave = file && (evidence || catalog) && (!evidence || note.trim()) &&
    (!catalog || (catalogFile && !processing && !cropChanged));

  async function submit(event) {
    event.preventDefault();
    if (!canSave || saving) return;
    setError('');
    setSaving(true);
    try {
      let attachment = evidence ? file : null;
      if (evidence && photo && (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size > MAX_ORIGINAL_PHOTO_BYTES)) {
        const { blob } = await prepareEvidencePhoto(file);
        const name = file.name.replace(/\.[^.]+$/, '') || 'foto';
        attachment = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
      }
      await onUpload(line, attachment, catalog ? catalogFile : null, note.trim());
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="audit-camera-modal audit-evidence-modal" aria-labelledby="audit-evidence-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="audit-page-heading"><div><h2 id="audit-evidence-title">{catalogOnly ? 'Agregar foto de catálogo' : 'Adjuntar foto o evidencia'}</h2>
      <p>{line.snapshot_code} · {line.snapshot_description}</p></div></div>
    <form onSubmit={submit}>
      <div className="audit-toolbar-actions">
        <label className="secondary audit-scanner-photo"><Camera size={16}/> Tomar foto
          <input type="file" accept="image/*" capture="environment" aria-label="Tomar foto" disabled={saving} onChange={pickFile}/>
        </label>
        <label className="secondary audit-scanner-photo"><Paperclip size={16}/> Elegir archivo
          <input type="file" accept={catalogOnly ? 'image/*' : 'image/*,.pdf'} aria-label="Elegir archivo" disabled={saving} onChange={pickFile}/>
        </label>
      </div>
      {previewUrl && <img className="audit-evidence-preview" src={previewUrl} alt="Foto original seleccionada"/>}
      {file && <p className="table-sub">{file.name}</p>}
      {!catalogOnly && <fieldset className="catalog-photo-options"><legend>Usar la foto como</legend>
        <label><input type="checkbox" checked={evidence} disabled={saving} onChange={event => setEvidence(event.target.checked)}/> Evidencia</label>
        <label><input type="checkbox" checked={catalog} disabled={saving || Boolean(file && !photo)} onChange={event => setCatalog(event.target.checked)}/> Catálogo</label>
      </fieldset>}
      {catalog && photo && <section className="catalog-photo-preview">
        <h3>Vista previa de catálogo</h3>
        {catalogUrl && !cropChanged && <img className="audit-evidence-preview" src={catalogUrl} alt="Producto aislado sobre fondo blanco"/>}
        {processing && <p role="status">Aislando el producto…</p>}
        {processingError && <p className="audit-scan-error" role="alert">{processingError}</p>}
        <details><summary>Ajustar encuadre</summary>
          <div className="catalog-crop-controls">
            <label className="field"><span>Acercar</span><input type="range" min="1" max="3" step="0.1" value={crop.zoom} disabled={processing || saving} onChange={event => setCrop(value => ({ ...value, zoom: Number(event.target.value) }))}/></label>
            <label className="field"><span>Posición horizontal</span><input type="range" min="0" max="100" value={crop.horizontal} disabled={processing || saving} onChange={event => setCrop(value => ({ ...value, horizontal: Number(event.target.value) }))}/></label>
            <label className="field"><span>Posición vertical</span><input type="range" min="0" max="100" value={crop.vertical} disabled={processing || saving} onChange={event => setCrop(value => ({ ...value, vertical: Number(event.target.value) }))}/></label>
          </div>
          <button type="button" className="secondary compact-btn" disabled={saving || processing} onClick={() => setCropForPreview({ ...crop })}>Actualizar recorte</button>
        </details>
      </section>}
      {(evidence || catalog) && <label className="field audit-evidence-note"><span>Observación {evidence ? 'obligatoria' : 'opcional'}</span>
        <textarea rows={3} required={evidence} maxLength={1000} value={note} disabled={saving}
          placeholder={evidence ? 'Describe lo que se observa en la evidencia' : 'Agrega una nota de referencia'} onChange={event => setNote(event.target.value)}/>
      </label>}
      {error && <p className="audit-scan-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !canSave}>{saving ? 'Guardando…' : catalog ? 'Guardar foto' : 'Guardar evidencia'}</button>
      </div>
    </form>
  </dialog>;
}
