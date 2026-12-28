import { integer, money, percentage, plural, signedMoney, signedPercent } from './dashboardData';
import { palette } from './dashboardTheme';
import { Delta, Sparkline } from './dashboardUi';

// Indicadores económicos en la moneda visible: faltantes, excedentes, desviación neta y stock vigente.

const finite = value => value != null && value !== '' && Number.isFinite(Number(value));
const round = (value, digits) => Math.round(Number(value) * 10 ** digits) / 10 ** digits;
const series = values => Array.isArray(values) ? values.map(value => finite(value) ? Number(value) : null) : [];

function Tile({ title, value, history, color, sub, children }) {
  return <article className="ii-kpi">
    <h3>{title}</h3>
    <div className="ii-kpi-main">
      <span className="ii-kpi-value" data-long={String(value).length > 13 || undefined}>{value}</span>
      {history && <Sparkline values={series(history)} color={color}
        label={`Tendencia mensual de ${title.toLowerCase()} en auditorías cerradas`}/>}
    </div>
    {children}
    <p className="ii-kpi-sub">{sub}</p>
  </article>;
}

// Variación frente al cierre anterior. `kind` 'percent' usa el cambio relativo; 'amount', el cambio en moneda.
function Change({ item, kind, better, currency, emptyPrevious }) {
  const ready = finite(item.change) && finite(item.previous) && finite(item.comparable);
  if (!ready) {
    const zero = finite(item.previous) && Number(item.previous) === 0 && emptyPrevious;
    return <p className="ii-kpi-delta" data-quiet="true">{zero ? emptyPrevious : 'Sin cierre anterior comparable'}</p>;
  }
  const change = Number(item.change);
  const title = `Compara ${money(Number(item.comparable), currency)} de las ubicaciones con cierre anterior `
    + `frente a ${money(Number(item.previous), currency)} en ese cierre.`;
  return <p className="ii-kpi-delta">
    {kind === 'percent'
      ? <Delta value={round(change, 1)} better={better} text={signedPercent(change)} title={title}/>
      : <Delta value={round(change, 2)} better={better} text={signedMoney(change, currency)} title={title}/>}
    <span className="ii-kpi-note">frente al cierre anterior</span>
  </p>;
}

function Coverage({ value }) {
  const width = Math.min(100, Math.max(0, value));
  return <div className="ii-kpi-coverage">
    <div className="ii-kpi-meter" role="meter" aria-label="Cobertura del valor programado" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={round(width, 1)} aria-valuetext={percentage(value)}>
      <span style={{ width: `${width}%` }}/>
    </div>
    <span>{percentage(value)} del valor programado ya fue contado</span>
  </div>;
}

export function KpiRow({ view }) {
  if (!view) return null;
  const kpis = view.kpis || {};
  const currency = view.currency;
  const symbol = view.symbol || currency;
  const empty = symbol ? `Sin montos valorizados en ${symbol}` : 'Sin montos valorizados';
  const short = kpis.short || {};
  const over = kpis.over || {};
  const net = kpis.net || {};
  const stock = kpis.stock || {};
  const lines = value => finite(value) ? Number(value) : 0;
  const netValue = finite(net.value) ? round(net.value, 2) : null;
  const balance = netValue == null ? empty
    : netValue < 0 ? 'Los faltantes superan a los excedentes.'
      : netValue > 0 ? 'Los excedentes superan a los faltantes.' : 'Faltantes y excedentes se compensan.';

  return <div className="ii-kpi-row">
    <Tile title="Faltantes valorizados" value={finite(short.value) ? money(Number(short.value), currency) : '—'}
      history={short.history} color={palette.short}
      sub={finite(short.value) ? `${plural(lines(short.lines), 'registro', 'registros')} con faltante` : empty}>
      {finite(short.value) && <Change item={short} kind="percent" better="down" currency={currency}
        emptyPrevious="El cierre anterior no tuvo faltantes valorizados"/>}
    </Tile>
    <Tile title="Excedentes valorizados" value={finite(over.value) ? money(Number(over.value), currency) : '—'}
      history={over.history} color={palette.over}
      sub={finite(over.value) ? `${plural(lines(over.lines), 'registro', 'registros')} con excedente` : empty}>
      {finite(over.value) && <Change item={over} kind="percent" better="down" currency={currency}
        emptyPrevious="El cierre anterior no tuvo excedentes valorizados"/>}
    </Tile>
    <Tile title="Desviación neta" value={netValue == null ? '—' : signedMoney(netValue, currency)}
      history={net.history} color={palette.muted} sub={balance}>
      {netValue != null && <Change item={net} kind="amount" better="up" currency={currency}/>}
    </Tile>
    <Tile title="Stock vigente" value={finite(stock.value) ? money(Number(stock.value), currency) : '—'}
      sub={finite(stock.value) ? `${integer(lines(stock.skus))} SKU en bases vigentes` : empty}>
      {finite(stock.coverage) && <Coverage value={Number(stock.coverage)}/>}
    </Tile>
  </div>;
}
