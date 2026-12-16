// Mantém o Chrome do robô fora da tela e da barra de tarefas do Windows, sem piscar.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROTEIRO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'janela.ps1');
let ajudante = null, pronto = null, aoTitulo = null;
function chamar(pasta) {
  if (process.platform !== 'win32') return Promise.resolve();
  if (ajudante) return pronto;
  const p = ajudante = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ROTEIRO, pasta], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  p.unref(); p.stdin.unref?.(); p.stdout.unref?.(); p.stdin.on('error', () => {});
  pronto = new Promise((ok) => {
    setTimeout(ok, 8000).unref(); // sem ajudante o robô trabalha do mesmo jeito, só aparece na barra
    const acabou = () => { if (ajudante === p) ajudante = null; ok(); };
    p.once('exit', acabou); p.once('error', acabou);
    createInterface({ input: p.stdout }).on('line', (l) => { if (l.endsWith('pronto')) ok(); else if (l.startsWith('titulo ')) aoTitulo?.(l.slice(7)); });
  });
  return pronto;
}
/** modo: esconder (some com tudo que for do robô), mostrar (traz para a frente) ou livre (não mexe). */
export async function arrumarJanela(modo, pasta) { await chamar(pasta); ajudante?.stdin.write(modo + '\n'); }
/** Avisa cada vez que o título da janela desse processo muda. */
export async function olharTitulo(pid, pasta, f) { aoTitulo = f; await chamar(pasta); ajudante?.stdin.write(`olhar ${pid}\n`); }
