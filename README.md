# Ball Wiki

Helper for the *Ball Knowledge* football card game. Search any player, view their details, and check them against three criteria chosen from dropdowns.

**Scope: all-time players, current and retired.** Data coverage varies by era (see Sources).

## Status

Working: 68,983 players born 1831 to 2011 (Transfermarkt snapshot for 1968 onward plus Wikidata for notable players with 10+ Wikipedia language editions born before 1982), fuzzy search, football-style UI, (i) sources popover, 14 of 15 criteria with data. 32 tests pass; page checked in headless Chrome (loads in about 1.2 s).

## Run

```
npm test                                              # node --test, no dependencies
node scripts/fetch_wikidata.js                        # legends from Wikidata (resumable, about 1 hour, mostly waiting on name lookups)
node scripts/fetch_tournaments.js                     # tournament winners from Wikidata
node scripts/fetch_club_cities.js                     # club cities for Transfermarkt clubs
node --max-old-space-size=8000 scripts/build_data.js  # rebuild data/players.js from data/raw
```
Open `src/index.html` directly. No server is used. `data/raw` holds the Transfermarkt snapshot CSVs (about 150 MB) and cached Wikidata responses; safe to delete and re-fetch.

## Known data limits

- Positions are the ones a player has actually played: a position counts if they started there in at least 5 matches and at least 10% of their counted starts, with at least 10 counted starts (match data 2012 onward; 23,283 players). Players with too few starts, and all legends, use their declared position, labelled "declared". The thresholds are in scripts/lib/positions.js (RULE).
- Transfermarkt gives one nationality per player. Wikidata legends can have several.
- Honours for players in the Transfermarkt match data (2012 onward) are derived from results: league titles in 17 leagues, domestic cups, Champions/Europa League. Tournament wins (World Cup, Euros, Copa America, AFCON, Asian Cup) come from Wikidata squad records for all eras; editions with conflicting winners (Euro 2004) are skipped and players who changed country are excluded.
- Legends (born before 1968) have no league titles, cups or captaincy yet; those show "no evidence".
- Captaincy comes from lineup captain flags (2012 onward for clubs).
- City played in comes from the club's headquarters city in Wikidata (Transfermarkt clubs matched by Transfermarkt team ID, P7223; 22,857 of 23,379 Transfermarkt players with a career have at least one). It is the club's city, not where the player lived. Wikidata club countries and Transfermarkt league countries can differ (e.g. England vs United Kingdom).

## Data model

See the header comment in `src/criteria.js`. `null` means unknown, `[]` means known to be none. Unknown never counts as a match.

## Criteria definitions (adopted defaults, change as needed)

- Won a league: top-flight domestic title. Major cup: domestic top cup or continental club competition.
- Won an international tournament: World Cup, Euros, Copa America, AFCON, Asian Cup, Olympics (senior).
- Major trophy: any of the three above.
- Played in 3 leagues: 3 different countries' league systems at any tier; loans count, youth/reserve do not.
- Age: whole years in UTC; age at death for deceased players. Over 30 is strictly greater than 30, under 25 strictly less than 25.
- Captain: captained a club or country at any point.

## Sources

| Source | Supplies | Licence |
|---|---|---|
| [Transfermarkt datasets (dcaribou)](https://github.com/dcaribou/transfermarkt-datasets) | Modern-era players (born 1970s onward), one position and one citizenship, caps, transfers, goal events | CC0 1.0 (dataset); underlying facts compiled from Transfermarkt. Frozen snapshot to 2026-07-06 |
| [Wikidata](https://www.wikidata.org) | All-time players, positions, citizenships, career clubs, honours | CC0 1.0 |
| [Wikipedia](https://en.wikipedia.org) | Career, honours, captaincy, final scorers | CC BY-SA 4.0, attribution required |

The Transfermarkt snapshot has essentially no players born before 1970, so pre-2000s players depend on Wikidata and Wikipedia.

## Security notes

Static page, no server, no listener, no secrets. All data values are rendered with `textContent`. Search input is never compiled into a `RegExp` (tested, with mutation checks). The page sets a Content-Security-Policy (no inline scripts or styles, no network access); checked in headless Chrome under `file://`.
