// Texto para busca: minúsculo, sem acento, só letras/números/espaço.
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function slugify(s: string): string {
  return normalize(s).replace(/ /g, '-');
}
