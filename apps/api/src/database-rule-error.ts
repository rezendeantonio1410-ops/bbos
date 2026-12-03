import { ArgumentsHost, Catch } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

/**
 * Regras do banco (RAISE EXCEPTION, código P0001) explicam por que uma ação foi
 * bloqueada, ex.: "Pedido ainda possui reservas ativas não consumidas". Sem este
 * filtro a tela recebia só "Internal server error". Qualquer outro erro segue
 * o tratamento padrão do Nest.
 */
export function databaseRuleMessage(error: unknown): string | null {
  const text = String((error as { message?: unknown })?.message ?? "");
  if (!/\bP0001\b/.test(text)) return null;
  const match = text.match(/message: "((?:[^"\\]|\\.)*)"/);
  const message = match?.[1]?.replace(/\\"/g, '"').trim();
  return message || null;
}

@Catch()
export class DatabaseRuleErrorFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    const message = host.getType() === "http" ? databaseRuleMessage(exception) : null;
    if (!message) return super.catch(exception, host);
    host.switchToHttp().getResponse().status(400).json({ statusCode: 400, message, error: "Bad Request" });
  }
}
