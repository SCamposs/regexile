import type { Observation } from "./protocol";

export const attributes = [
  ["level", "Nível"], ["class", "Classe"], ["ascendancy", "Ascendência"],
  ["life", "Vida"], ["maximumLife", "Vida máxima"], ["energyShield", "Escudo de energia"],
  ["maximumEnergyShield", "Escudo de energia máximo"], ["mana", "Mana"], ["maximumMana", "Mana máxima"],
  ["spirit", "Espírito"], ["strength", "Força"], ["dexterity", "Destreza"], ["intelligence", "Inteligência"],
  ["armour", "Armadura"], ["evasion", "Evasão"], ["evasionRating", "Índice de evasão"],
  ["blockChance", "Chance de bloqueio"],
] as const;

export const resistances = [
  ["fireResistance", "Fogo"], ["coldResistance", "Frio"],
  ["lightningResistance", "Raio"], ["chaosResistance", "Caos"],
] as const;

const names = new Map<string, string>([
  ...attributes, ...resistances, ["armourPercent", "Redução física estimada"], ["evasionPercent", "Chance de evasão"],
  ["maximumFireResistance", "Resistência máxima a fogo"], ["maximumColdResistance", "Resistência máxima a frio"],
  ["maximumLightningResistance", "Resistência máxima a raio"], ["maximumChaosResistance", "Resistência máxima a caos"],
  ["uncappedFireResistance", "Resistência a fogo sem limite"], ["uncappedColdResistance", "Resistência a frio sem limite"],
  ["uncappedLightningResistance", "Resistência a raio sem limite"], ["uncappedChaosResistance", "Resistência a caos sem limite"],
]);

export function fieldLabel(key: string) {
  return names.get(key) ?? key;
}

export function formatValue(observation: Observation) {
  return typeof observation.value === "number"
    ? observation.value.toLocaleString("pt-BR") + (observation.unit === "percent" ? "%" : "")
    : observation.value;
}

export function timeLabel(time: string | null | undefined) {
  if (!time) return "Horário desconhecido";
  const date = new Date(time);
  if (isNaN(date.valueOf())) return "Horário desconhecido";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
