// Quais vagas valem agora: só as dos sites em que você está conectado e das áreas que você escolheu.
import { db } from './banco.js';
import { FONTES } from './fontes.js';

const avulsa = (v) => !FONTES[v.fonte]; // adicionada por você, fora dos sites conhecidos
export const contaOk = (v) => avulsa(v) || !!db.contas[v.fonte]?.conectada;
export const areaOk = (v) => db.config.areas.includes(v.categoria || 'geral');
export const valeAgora = (v) => contaOk(v) && areaOk(v);
export const conectadas = () => Object.keys(FONTES).filter((id) => db.contas[id]?.conectada);
