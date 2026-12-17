import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { integer, money, percentage } from './dashboardData';
import { palette } from './dashboardTheme';
import { Swatch } from './dashboardUi';

// SKU que explican la desviación valorizada de la última auditoría de cada ubicación.
const TOP = 10;
const types = {
  short: { label: 'Faltante', color: palette.short },
  over: { label: 'Excedente', color: palette.over },
};
const noRecurrence = 'Sin diferencias en auditorías cerradas';

function Stat({ count, total }) {
  if (count == null || !total) return null;
  if (total === 1) return <p className="ii-sku-stat"><strong>1 SKU</strong><span>explica toda la desviación valorizada</span></p>;
  return <p className="ii-sku-stat"><strong>{integer(count)} SKU</strong>
    <span>{count === 1 ? 'explica' : 'explican'} el 80 % de la desviación valorizada</span></p>;
}

function Recurrence({ row, rules }) {
  if (row.differences == null || row.audits == null) return <span title={noRecurrence}>
    <span aria-hidden="true">—</span><span className="ii-sr-only">{noRecurrence}</span>
  </span>;
  const recurrent = rules && row.differences >= rules.recurrence;
  return <span className={recurrent ? 'ii-sku-recurrent' : undefined}>{integer(row.differences)} de {integer(row.audits)}</span>;
}

// `rules` es opcional: si llega, resalta los SKU reincidentes según la regla de reincidencia.
export function SkuTable({ view, onFilter, activeSku = '', rules }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const { rows = [], count80 = null, total = rows.length } = view.skus || {};
  const { currency, symbol } = view;
  const shown = expanded ? rows : rows.slice(0, TOP);
  const largest = rows[0]?.absolute || 0;
  const select = (row, active) => onFilter?.(active ? { sku: '' } : row.filter);
  return <section className="ii-card ii-sku" aria-labelledby={`${id}-title`}>
    <header className="ii-card-head">
      <div>
        <h3 id={`${id}-title`}>SKU que explican la desviación</h3>
        <p>Ordenados por el monto de su diferencia en {symbol}, sumando faltantes y excedentes.</p>
      </div>
      {rows.length > 0 && <Stat count={count80} total={total}/>}
    </header>
    {!rows.length ? <p className="ii-empty">No hay diferencias valorizadas en {symbol} para esta selección.</p> : <>
      <div className="ii-table-scroll ii-sku-scroll" id={`${id}-table`} data-expanded={expanded} tabIndex={0} role="region"
        aria-label="SKU con diferencia valorizada">
        <table className="ii-table ii-sku-table">
          <thead><tr>
            <th scope="col" className="ii-num">#</th>
            <th scope="col">SKU</th>
            <th scope="col">Descripción</th>
            <th scope="col">Familia</th>
            <th scope="col">Tipo</th>
            <th scope="col">Desviación valorizada</th>
            <th scope="col" className="ii-num">% acum.</th>
            <th scope="col" className="ii-num">Reincidencia</th>
          </tr></thead>
          <tbody>{shown.map(row => {
            const active = Boolean(activeSku) && row.code === activeSku;
            const type = types[row.type] || types.short;
            const width = largest > 0 ? Math.min(100, row.absolute / largest * 100) : 0;
            const mixed = row.short > 0 && row.over > 0;
            return <tr key={row.code} data-active={active || undefined} onClick={() => select(row, active)}>
              <td className="ii-num ii-sku-rank">{row.rank}</td>
              <th scope="row">
                <button type="button" className="ii-sku-code" aria-pressed={active}
                  title={active ? `Quitar el filtro del SKU ${row.code}` : `Filtrar el dashboard por el SKU ${row.code}`}
                  onClick={event => { event.stopPropagation(); select(row, active); }}>{row.code}</button>
              </th>
              <td className="ii-sku-description">{row.description || '—'}</td>
              <td>{row.family || '—'}</td>
              <td><span className="ii-sku-type"><Swatch color={type.color}/>{type.label}</span></td>
              <td>
                <span className="ii-sku-amount"
                  title={mixed ? `Faltantes ${money(row.short, currency)} y excedentes ${money(row.over, currency)}` : undefined}>
                  <span>{money(row.absolute, currency)}</span>
                  <span className="ii-sku-bar" aria-hidden="true"><span style={{ width: `${width}%`, background: type.color }}/></span>
                </span>
              </td>
              <td className="ii-num">{percentage(row.cumulative)}</td>
              <td className="ii-num"><Recurrence row={row} rules={rules}/></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <footer className="ii-sku-foot">
        <p>La reincidencia cuenta las auditorías cerradas del periodo en que el SKU tuvo diferencia, sobre las auditorías en que se contó.</p>
        {rows.length > TOP && <button type="button" className="ii-button ii-sku-more" aria-expanded={expanded}
          aria-controls={`${id}-table`} onClick={() => setExpanded(!expanded)}>
          {expanded
            ? <>Mostrar solo los 10 principales<ChevronUp size={14} aria-hidden="true"/></>
            : <>Ver los {integer(total)} SKU con diferencia<ChevronDown size={14} aria-hidden="true"/></>}
        </button>}
      </footer>
    </>}
  </section>;
}
