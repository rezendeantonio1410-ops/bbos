/**
 * Data de extrato bancário é um dia, sem horário. "2026-12-18" vira meio-dia
 * em UTC, assim continua sendo 18/12 em qualquer fuso do Brasil (à meia-noite
 * UTC, no horário de Brasília, aparecia como 17/12 às 21h).
 */
export function bankDay(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? new Date(`${value.trim()}T12:00:00Z`) : new Date(value);
}
