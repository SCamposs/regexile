export function timeLabel(time: string | null | undefined) {
  if (!time) return "Horário desconhecido";
  const date = new Date(time);
  if (isNaN(date.valueOf())) return "Horário desconhecido";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
