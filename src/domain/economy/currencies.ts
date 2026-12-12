const aliases = new Map<string, string>();
for (const [id, names] of [
  ["CurrencyModValues", ["Divine Orb", "divine", "div"]],
  ["CurrencyAddModToRare", ["Exalted Orb", "exalted", "exalt", "ex"]],
  ["CurrencyRerollRare", ["Chaos Orb", "chaos", "c"]],
] as const) {
  for (const name of names) aliases.set(name.toLowerCase(), "Metadata/Items/Currency/" + id);
}

export function currencyId(name: string) {
  return aliases.get(name.toLowerCase()) ??
    (/^Metadata\/Items\/[a-zA-Z0-9_/-]+$/.test(name) ? name : null);
}

export function sameCurrency(left: string, right: string) {
  return (currencyId(left) ?? left.toLowerCase()) === (currencyId(right) ?? right.toLowerCase());
}

export const exchangeEndpoint = "https://web.poecdn.com/api/currency-exchange/poe2/";
export const maxRate = 1e12;
