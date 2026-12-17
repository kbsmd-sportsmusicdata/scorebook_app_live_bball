import { RULES } from '../rules/ncaa.js';
import { boxScoreReducer, formatPct } from '../reducers/boxScoreReducer.js';
import { scoreReducer } from '../reducers/scoreReducer.js';
import { onCourtReducer } from '../reducers/onCourtReducer.js';
import { gamePhaseReducer } from '../reducers/gamePhaseReducer.js';
import { periodLabel } from '../reducers/periodLabel.js';
import { classShort } from '../data/ncaaTeams.js';
import { Modal } from './ui.jsx';

// Box score modal + print view. Class hooks (print-container) coordinate with
// index.css so window.print() renders only this table, not the app chrome.
//
// Percentages follow Krystal's display rule: a whole number shows no decimal
// ("50", not "50.0"); anything else shows one decimal place.

const signed = (n) => (n > 0 ? `+${n}` : String(n));

const COLUMNS = [
  { key: 'pts', label: 'PTS', bold: true },
  { key: 'fg', label: 'FG', render: (r) => `${r.fgm}-${r.fga}` },
  { key: 'fgPct', label: 'FG%', render: (r) => formatPct(r.fgPct), muted: true },
  { key: '3p', label: '3P', render: (r) => `${r.fg3m}-${r.fg3a}` },
  { key: 'fg3Pct', label: '3P%', render: (r) => formatPct(r.fg3Pct), muted: true },
  { key: 'ft', label: 'FT', render: (r) => `${r.ftm}-${r.fta}` },
  { key: 'ftPct', label: 'FT%', render: (r) => formatPct(r.ftPct), muted: true },
  { key: 'oreb', label: 'OREB' },
  { key: 'dreb', label: 'DREB' },
  { key: 'reb', label: 'REB', bold: true },
  { key: 'ast', label: 'AST' },
  { key: 'tov', label: 'TOV' }, // TOV = turnovers; TO is kept for timeouts
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'fouls', label: 'PF' },
  { key: 'plusMinus', label: '+/-', render: (r) => (r.plusMinus == null ? '' : signed(r.plusMinus)) },
];

function TeamTable({ team, rows, totals, onCourt = null }) {
  const totalsRow = { ...totals, plusMinus: null };
  return (
    <div className="print-container">
      <h3 className="mb-1 text-sm font-bold uppercase tracking-wide" style={{ color: team.color }}>
        {team.name}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm tabular-nums">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1 pr-2 font-medium">#</th>
              <th className="py-1 pr-2 font-medium">Player</th>
              <th className="py-1 pr-2 font-medium">Pos</th>
              <th className="py-1 pr-2 font-medium">Cl</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="py-1 pr-2 text-right font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.playerId} className={`border-b border-slate-100 ${row.dq || row.ejected ? 'text-slate-400' : ''}`}>
                <td className="py-1 pr-2 font-mono">{row.jersey ?? '—'}</td>
                <td className="py-1 pr-2 font-medium whitespace-nowrap">
                  {onCourt && (
                    <span
                      className={`mr-1.5 print:hidden ${onCourt.includes(row.playerId) ? 'text-emerald-600' : 'text-slate-300'}`}
                      title={onCourt.includes(row.playerId) ? 'On the court' : 'On the bench'}
                    >
                      {onCourt.includes(row.playerId) ? '●' : '○'}
                    </span>
                  )}
                  <span className={row.dq || row.ejected ? 'line-through' : ''}>{row.name}</span>
                  {row.ejected ? ' (ejected)' : row.dq ? ' (DQ)' : ''}
                </td>
                <td className="py-1 pr-2 text-xs text-slate-500">{row.position ?? ''}</td>
                <td className="py-1 pr-2 text-xs text-slate-500">{classShort(row.cls)}</td>
                {COLUMNS.map((c) => (
                  <td
                    key={c.key}
                    className={`py-1 pr-2 text-right ${c.bold ? 'font-semibold' : ''} ${c.muted ? 'text-xs text-slate-500' : ''} ${
                      c.key === 'fouls' && row.fouls >= RULES.playerFoulLimit - 1 ? 'font-semibold text-red-600' : ''
                    }`}
                  >
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
            {(totals.teamOreb > 0 || totals.teamDreb > 0 || totals.teamTov > 0) && (
              <tr className="border-b border-slate-100 text-slate-500">
                <td className="py-1 pr-2"></td>
                <td className="py-1 pr-2 italic">Team</td>
                <td colSpan={2}></td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="py-1 pr-2 text-right">
                    {c.key === 'oreb' ? totals.teamOreb || '' : c.key === 'dreb' ? totals.teamDreb || '' : c.key === 'reb' ? totals.teamOreb + totals.teamDreb || '' : c.key === 'tov' ? totals.teamTov || '' : ''}
                  </td>
                ))}
              </tr>
            )}
            <tr className="border-t-2 border-slate-400 bg-slate-50 font-bold">
              <td className="py-1 pr-2"></td>
              <td className="py-1 pr-2 uppercase tracking-wide">Totals</td>
              <td colSpan={2}></td>
              {COLUMNS.map((c) => (
                <td key={c.key} className={`py-1 pr-2 text-right ${c.muted ? 'text-xs' : ''}`}>
                  {c.render ? c.render(totalsRow) : totalsRow[c.key]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function BoxScoreModal({ game, onClose }) {
  const box = boxScoreReducer(game.events, game.rosters);
  const score = scoreReducer(game.events);
  // ● on the court / ○ on the bench, while the game is going.
  const live = gamePhaseReducer(game.events).phase !== 'ended';
  const onCourt = live ? onCourtReducer(game.events, game.rosters) : null;

  return (
    <Modal title="Box score" onClose={onClose} wide>
      <div className="print-container flex flex-col gap-4">
        <header className="print-container flex items-baseline justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-800">
              {game.rosters.home.name} {score.home}, {game.rosters.away.name} {score.away}
            </div>
            <div className="font-mono text-xs text-slate-400">{game.gameId}</div>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="print:hidden rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Print
          </button>
        </header>

        {score.byPeriod.length > 0 && (
          <div className="print-container overflow-x-auto">
            <table className="text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="pr-3 font-medium"></th>
                  {score.byPeriod.map((p) => (
                    <th key={p.period} className="px-2 text-center font-medium">
                      {periodLabel(p.period)}
                    </th>
                  ))}
                  <th className="pl-2 text-center font-medium">Final</th>
                </tr>
              </thead>
              <tbody>
                {['home', 'away'].map((side) => (
                  <tr key={side}>
                    <td className="pr-3 font-semibold" style={{ color: game.rosters[side].color }}>
                      {game.rosters[side].name}
                    </td>
                    {score.byPeriod.map((p) => (
                      <td key={p.period} className="px-2 text-center">
                        {p[side]}
                      </td>
                    ))}
                    <td className="pl-2 text-center font-bold">{score[side]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <TeamTable team={game.rosters.home} rows={box.rows.home} totals={box.totals.home} onCourt={onCourt?.home} />
        <TeamTable team={game.rosters.away} rows={box.rows.away} totals={box.totals.away} onCourt={onCourt?.away} />
      </div>
    </Modal>
  );
}
