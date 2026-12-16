import crypto from 'node:crypto';

export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const norm = (s) => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();
export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const limpar = (s) => String(s ?? '').replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
export const umaLinha = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Dias de calendário entre a data e hoje: publicada ontem às 23h conta como 1 dia.
const meioDia = (d) => new Date(d).setHours(12, 0, 0, 0);
export const diasDesde = (d) => Math.round((meioDia(new Date()) - meioDia(d)) / 864e5);
export const hoje = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
