import React from 'react';
import { warehouseAuditCriteria } from './auditCriteria';

export const scoreLabels = ['', 'Malo', 'Deficiente', 'Regular', 'Bueno', 'Excelente'];

export const initialScores = () => warehouseAuditCriteria.flatMap((group, groupIndex) =>
  group.items.map((item, itemIndex) => ({
    criterion: group.name,
    item,
    score: 3,
    max: 5,
    key: `${groupIndex}-${itemIndex}`
  }))
);

export function scorePercent(scores) {
  const maximum = scores.reduce((total, item) => total + Number(item.max || 5), 0);
  return maximum ? scores.reduce((total, item) => total + Number(item.score || 0), 0) / maximum * 100 : 0;
}

// Criterio de identificación con etiquetas: ahí se muestra lo que se etiquetó durante el conteo.
export const labelCriterionKey = (() => {
  for (const [groupIndex, group] of warehouseAuditCriteria.entries()) {
    const itemIndex = group.items.findIndex(item => /etiqueta/i.test(item));
    if (itemIndex !== -1) return `${groupIndex}-${itemIndex}`;
  }
  return null;
})();

// Criterios de la evaluación de almacenes con su escala de 1 a 5. `name` hace únicos los grupos de radios.
// `evidence` agrega, por criterio, un dato del conteo que ayuda a calificarlo.
export default function AuditEvaluationCriteria({ scores, setScores, name, disabled = false, evidence = {} }) {
  return <div className="audit-criteria-grid">
    {warehouseAuditCriteria.map((group, groupIndex) => {
      const groupScores = scores.filter(score => score.key.startsWith(`${groupIndex}-`));
      const groupPct = scorePercent(groupScores);
      return <section className="audit-criterion-card" key={group.name}>
        <h4><span className="audit-criterion-index">{groupIndex + 1}</span><span className="audit-criterion-name">{group.name}</span><span className="audit-criterion-pct">{groupPct.toFixed(0)}%</span></h4>
        {group.items.map((item, itemIndex) => {
          const key = `${groupIndex}-${itemIndex}`;
          const value = scores.find(score => score.key === key)?.score ?? 3;
          return <div className="audit-score-row" key={key}><span id={`criterion-${name}-${key}`}>{item}
            {evidence[key] && <small className="audit-criterion-evidence">{evidence[key]}</small>}</span>
            <div className="audit-score-scale" role="radiogroup" aria-labelledby={`criterion-${name}-${key}`}>
              {[1, 2, 3, 4, 5].map(score => <label key={score} className={value === score ? 'selected' : ''} data-score={score} title={`${score} · ${scoreLabels[score]}`}>
                <input type="radio" name={`score-${name}-${key}`} value={score} checked={value === score} disabled={disabled} aria-label={`${score} · ${scoreLabels[score]}`}
                  onChange={() => setScores(current => current.map(entry => entry.key === key ? { ...entry, score } : entry))}/>
                <span>{score}</span></label>)}
              <small>{scoreLabels[value]}</small>
            </div></div>;
        })}
      </section>;
    })}
  </div>;
}
