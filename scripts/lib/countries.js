"use strict";
// Maps the different spellings used by Transfermarkt and Wikidata to one name,
// so the nationality dropdown does not list the same country twice.
const CANON = {
  "bosnia-herzegovina": "Bosnia and Herzegovina",
  "cote d'ivoire": "Ivory Coast",
  "côte d'ivoire": "Ivory Coast",
  "czechia": "Czech Republic",
  "korea, south": "South Korea",
  "korea, north": "North Korea",
  "republic of korea": "South Korea",
  "democratic republic of the congo": "DR Congo",
  "republic of the congo": "Congo",
  "cabo verde": "Cape Verde",
  "people's republic of china": "China",
  "hongkong": "Hong Kong",
  "islamic republic of iran": "Iran",
  "russian federation": "Russia",
  "türkiye": "Turkey",
  "the gambia": "Gambia",
  "st. kitts & nevis": "Saint Kitts and Nevis",
  "st. lucia": "Saint Lucia",
  "st. vincent & grenadinen": "Saint Vincent and the Grenadines",
  "brunei darussalam": "Brunei",
  "timor-leste": "East Timor",
  "state of palestine": "Palestine",
  "swaziland": "Eswatini",
  "macedonia": "North Macedonia",
  "republic of ireland": "Ireland",
  "curacao": "Curaçao",
  "viet nam": "Vietnam",
  "lao people's democratic republic": "Laos",
  "kingdom of the netherlands": "Netherlands",
  "czechoslovak socialist republic": "Czechoslovakia",
  "german democratic republic": "East Germany",
  "federal republic of germany": "West Germany",
};

function canonCountry(name) {
  if (typeof name !== "string") return name;
  const n = name.trim();
  return CANON[n.toLowerCase()] || n;
}

module.exports = { canonCountry };
