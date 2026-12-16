// Arquivos da janela: página, estilo, script e letras. Separado das rotas para a abertura aparecer na hora.
import fs from 'node:fs';
import path from 'node:path';
const ARQUIVOS = { '/': 'text/html; charset=utf-8', '/base.js': 'text/javascript; charset=utf-8', '/curriculos.js': 'text/javascript; charset=utf-8', '/painel.js': 'text/javascript; charset=utf-8', '/painel.css': 'text/css; charset=utf-8', '/fraunces.woff2': 'font/woff2', '/inter.woff2': 'font/woff2' };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'";
export function estatico(raiz, caminho) {
  if (!Object.hasOwn(ARQUIVOS, caminho)) return null;
  return new Response(fs.readFileSync(path.join(raiz, 'public', caminho === '/' ? 'index.html' : caminho)), { headers: { 'content-type': ARQUIVOS[caminho], 'cache-control': 'no-store', 'content-security-policy': CSP } });
}
