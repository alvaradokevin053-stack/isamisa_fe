import React, { useEffect, useState } from 'react';
import { api } from './api';
import AuditOperations from './AuditOperations';

export default function AuditModule(props) {
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [evaluations, setEvaluations] = useState([]);

  async function refreshEvaluations() {
    try {
      setEvaluations(await api('/api/warehouse-evaluations'));
    } catch (error) {
      props.setError(error.message);
    }
  }

  useEffect(() => {
    api('/api/subwarehouses').then(setSubwarehouses).catch(error => props.setError(error.message));
  }, [props.warehouses, props.setError]);

  useEffect(() => {
    refreshEvaluations();
  }, []);

  return <section className="panel audit-module-shell">
    <AuditOperations
      tab={props.tab}
      setTab={props.setTab}
      audits={props.audits}
      warehouses={props.warehouses}
      auditSubwarehouses={subwarehouses}
      products={props.products}
      refresh={props.refresh}
      setError={props.setError}
      selectedAudit={props.selectedAudit}
      auditLines={props.auditLines}
      auditSummary={props.auditSummary}
      openAudit={props.openAudit}
      countLine={props.countLine}
      auditForm={props.auditForm}
      setAuditForm={props.setAuditForm}
      evaluations={evaluations}
      refreshEvaluations={refreshEvaluations}
      uploadFile={props.uploadFile}
      isAdmin={props.isAdmin}
      canSupervise={props.canSupervise}
      currentUserId={props.currentUserId}
    />
  </section>;
}
