// Erro de negócio com código estável que o front usa para decidir a mensagem.
export class AppError extends Error {
  constructor(public status: number, public code: string, message?: string, public details?: unknown) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, msg?: string, details?: unknown) => new AppError(400, code, msg, details);
export const unauthorized = (code = 'unauthorized', msg?: string) => new AppError(401, code, msg);
export const paymentRequired = (code: string, msg?: string, details?: unknown) => new AppError(402, code, msg, details);
export const forbidden = (code = 'forbidden', msg?: string) => new AppError(403, code, msg);
export const notFound = (code = 'not_found', msg?: string) => new AppError(404, code, msg);
export const conflict = (code: string, msg?: string) => new AppError(409, code, msg);
export const unprocessable = (code: string, msg?: string, details?: unknown) => new AppError(422, code, msg, details);
export const notImplemented = (code: string, msg?: string) => new AppError(501, code, msg);
export const unavailable = (code: string, msg?: string) => new AppError(503, code, msg);
