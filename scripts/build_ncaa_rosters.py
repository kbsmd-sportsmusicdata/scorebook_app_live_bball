"""Bake the NCAA D-I women's basketball rosters into the app (offline-first).

Inputs (both committed under docs/rosters/):
  - wbb_espn_rosters_2027.parquet       ESPN rosters, 677 teams across all divisions
  - ncaa_d1_wbb_teams_2026-27.csv       the 363 D-I programs + conference + ESPN team id
  - featured_teams_2026-27.csv          Krystal's ~50 "my teams" list (AP Top 25 + watchlist),
                                        shown first in the team picker. Edit this file to
                                        add or drop teams, then re-run the script.

Output:
  - src/data/ncaaD1Rosters.json         imported by the app at build time

Run:  python3 scripts/build_ncaa_rosters.py   (needs pandas + pyarrow)

The D-I list was taken from Wikipedia's "List of current NCAA Division I
women's basketball coaches" (363 programs) and matched to ESPN team ids by
name; the 25 names that differ between the two sources are mapped by hand
in the CSV. Re-run this script whenever the parquet is refreshed.
"""
import csv
import json
import math
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
PARQUET = ROOT / 'docs/rosters/wbb_espn_rosters_2027.parquet'
D1_CSV = ROOT / 'docs/rosters/ncaa_d1_wbb_teams_2026-27.csv'
FEATURED_CSV = ROOT / 'docs/rosters/featured_teams_2026-27.csv'
OUT = ROOT / 'src/data/ncaaD1Rosters.json'


def clean(value):
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    text = str(value).strip()
    return text or None


def main():
    df = pd.read_parquet(PARQUET)
    with open(D1_CSV, newline='') as f:
        d1 = {int(r['espn_team_id']): r['conference'] for r in csv.DictReader(f)}
    with open(FEATURED_CSV, newline='') as f:
        featured = {
            int(r['espn_team_id']): {
                'group': r['group'],
                'apRank': int(r['ap_rank_week_of_dec_14']) if r['ap_rank_week_of_dec_14'] else None,
            }
            for r in csv.DictReader(f)
        }

    teams = []
    for team_id, group in df[df.team_id.isin(d1.keys())].groupby('team_id'):
        first = group.iloc[0]
        players = []
        for row in group.itertuples():
            players.append({
                'playerId': f'a{int(row.athlete_id)}',
                'name': clean(row.full_name) or clean(row.display_name),
                'jersey': clean(row.jersey),
                'position': clean(row.position_abbreviation),
                'cls': clean(row.experience_display_value),
                'height': clean(row.height),
            })
        teams.append({
            'teamId': f't{int(team_id)}',
            'espnId': int(team_id),
            'name': clean(first.team_display_name),
            'abbr': clean(first.team_abbreviation),
            'conference': d1[int(team_id)],
            'color': clean(first.team_color),
            'altColor': clean(first.team_alternate_color),
            'logo': clean(first.team_logo),
            'featured': featured.get(int(team_id)),
            'players': players,
        })

    missing = set(d1) - {t['espnId'] for t in teams}
    missing |= set(featured) - set(d1)
    if missing:
        raise SystemExit(f'D-I teams missing from the parquet: {sorted(missing)}')

    teams.sort(key=lambda t: t['name'])
    payload = {
        'season': int(df.season.iloc[0]),
        'source': 'ESPN rosters (wbb_espn_rosters_2027.parquet) filtered to 363 NCAA D-I programs',
        'featuredList': 'AP Top 25 (week of Dec 14) + watchlist, from the Roster Continuity Profiles dashboard',
        'teams': teams,
    }
    OUT.write_text(json.dumps(payload, separators=(',', ':'), ensure_ascii=False))
    print(f'{len(teams)} teams, {sum(len(t["players"]) for t in teams)} players -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
