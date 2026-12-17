import { useMemo, useState } from 'react';

// Team picker with search. By default it lists Krystal's teams (AP Top 25 +
// watchlist, marked `featured` in the roster build); "All D-I" widens it to
// every program. Typing searches name, abbreviation and conference across all
// D-I teams either way.

export default function TeamPicker({ teams, selectedTeamId, disabledTeamId, onSelect }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('mine'); // 'mine' | 'all'

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return teams.filter(
        (t) => t.name.toLowerCase().includes(q) || (t.abbr ?? '').toLowerCase() === q || (t.conference ?? '').toLowerCase().includes(q),
      );
    }
    return scope === 'mine' ? teams.filter((t) => t.featured) : teams;
  }, [teams, query, scope]);

  const selected = teams.find((t) => t.teamId === selectedTeamId);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search school or conference"
          aria-label="Search teams"
          className="min-h-11 flex-1 rounded-lg border border-slate-300 px-3 text-sm"
        />
        <div className="flex overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold">
          {[
            ['mine', 'My teams'],
            ['all', 'All D-I'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setScope(value)}
              className={`px-3 ${scope === value && !query ? 'bg-slate-800 text-white' : 'bg-white text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {selected && !shown.includes(selected) && (
        <p className="text-xs text-slate-500">Selected: {selected.name}</p>
      )}

      <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
        {shown.map((team) => {
          const isSelected = team.teamId === selectedTeamId;
          const disabled = team.teamId === disabledTeamId;
          return (
            <button
              key={team.teamId}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(team.teamId)}
              className={`flex min-h-14 items-center gap-3 rounded-xl border-2 bg-white p-2 text-left transition
                ${isSelected ? 'shadow-md' : 'border-slate-200 hover:border-slate-400'}
                ${disabled ? 'cursor-not-allowed opacity-35' : 'cursor-pointer'}`}
              style={isSelected ? { borderColor: team.color } : undefined}
              aria-pressed={isSelected}
            >
              <img src={team.logo} alt="" className="h-9 w-9 shrink-0 object-contain" loading="lazy" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-800">
                  {team.featured?.apRank ? <span className="mr-1 text-xs text-slate-400">#{team.featured.apRank}</span> : null}
                  {team.name}
                </span>
                <span className="block truncate text-xs text-slate-500">{team.conference}</span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && <p className="text-sm text-slate-500">No team matches “{query}”.</p>}
      </div>
    </div>
  );
}
