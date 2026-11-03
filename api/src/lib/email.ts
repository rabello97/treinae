import { config } from '../config.js';

// Envio de e-mail. Sem RESEND_API_KEY (dev/test) só registra no log.
export const outbox: { to: string; subject: string; text: string }[] = [];

export async function sendEmail(to: string, subject: string, text: string) {
  if (!config.RESEND_API_KEY) {
    outbox.push({ to, subject, text });
    if (config.NODE_ENV !== 'test') console.info(`[email] para=${to} assunto="${subject}"\n${text}`);
    return;
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.EMAIL_FROM, to, subject, text }),
  });
  if (!r.ok) throw new Error(`falha ao enviar e-mail: ${r.status}`);
}
