import React, { useMemo } from 'react';

export const SCORE_LABELS = ['', 'Malo', 'Deficiente', 'Regular', 'Bueno', 'Excelente'];
export const LOW_SCORE = 2;  // «Malo» o «Deficiente»: puntos por mejorar

export const isRated = row => row.score != null;

// Solo cuenta lo ya calificado: un criterio sin calificar no suma ni resta.
export function scorePercent(scores) {
  const rated = scores.filter(isRated);
  const maximum = rated.reduce((total, row) => total + Number(row.max || 5), 0);
  return maximum ? rated.reduce((total, row) => total + Number(row.score), 0) / maximum * 100 : 0;
}

export const scoreLabel = percent => SCORE_LABELS[Math.min(5, Math.max(1, Math.round(percent / 20)))];

function groupScores(scores) {
  const groups = new Map();
  for (const row of scores) {
    if (!groups.has(row.criterion)) groups.set(row.criterion, []);
    groups.get(row.criterion).push(row);
  }
  return [...groups];
}

// Criterios con los que se inició la evaluación, con su escala de 1 a 5. `missing` resalta lo que falta calificar.
export default function AuditEvaluationCriteria({ scores, onScore, name, disabled = false, missing = false }) {
  const groups = useMemo(() => groupScores(scores), [scores]);
  return <div className="audit-criteria-grid">
    {groups.map(([criterion, rows], index) => {
      const rated = rows.filter(isRated).length;
      return <section className="audit-criterion-card" key={criterion}>
        <h4><span className="audit-criterion-index">{index + 1}</span><span className="audit-criterion-name">{criterion}</span>
          <span className="audit-criterion-pct">{rated === rows.length ? `${scorePercent(rows).toFixed(0)}%` : `${rated} de ${rows.length}`}</span></h4>
        {rows.map(row => {
          const id = `criterion-${name}-${row.key}`;
          return <div id={`${id}-row`} key={row.key}
            className={`audit-score-row${missing && !isRated(row) ? ' is-missing' : ''}${isRated(row) && row.score <= LOW_SCORE ? ' is-low' : ''}`}>
            <span id={id}>{row.item}</span>
            <div className="audit-score-scale" role="radiogroup" aria-labelledby={id}>
              {[1, 2, 3, 4, 5].map(score => <label key={score} className={row.score === score ? 'selected' : ''} title={`${score} · ${SCORE_LABELS[score]}`}>
                <input type="radio" name={`score-${name}-${row.key}`} value={score} checked={row.score === score} disabled={disabled}
                  aria-label={`${score} · ${SCORE_LABELS[score]}`} onChange={() => onScore(row.key, score)}/>
                <span>{score}</span></label>)}
              <small>{isRated(row) ? SCORE_LABELS[row.score] : 'Sin calificar'}</small>
            </div></div>;
        })}
      </section>;
    })}
  </div>;
}
