// Painel iGreen: recebe os leads do quiz e serve o painel. Sem dependências externas.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { promisify } = require('node:util'), { Readable } = require('node:stream'), { pipeline } = require('node:stream/promises');
const { DatabaseSync } = require('node:sqlite');
const seguranca = require('./seguranca.js');
const scrypt = promisify(crypto.scrypt);

const opcao = (n, padrao) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : padrao; };
// Na internet, o endereço do painel vem da variável PAINEL_URL. Sem ela, o painel só atende este computador.
const ENDERECO = process.env.PAINEL_URL ? new URL(process.env.PAINEL_URL.trim()) : null, ONLINE = !!ENDERECO;
if (ONLINE && ENDERECO.protocol !== 'https:') { console.error('PAINEL_URL precisa começar com https://'); process.exit(1); }
const PORTA = +(process.env.PORT || opcao('porta', 8200));
const DADOS = path.resolve(process.env.DADOS || opcao('dados', path.join(__dirname, 'dados')));
const ORIGENS_QUIZ = ONLINE ? (process.env.FUNIL_URL || '').split(',').filter(x => x.trim()).map(x => new URL(x.trim()).origin) : ['http://localhost:8123', 'http://127.0.0.1:8123'];
const ANFITRIOES = ONLINE ? [ENDERECO.host] : [`localhost:${PORTA}`, `127.0.0.1:${PORTA}`];
const ORIGENS_PAINEL = ONLINE ? [ENDERECO.origin] : ANFITRIOES.map(a => 'http://' + a);
const COOKIE = ONLINE ? '__Host-painel' : 'painel_' + PORTA, HORAS_SESSAO = 12, MB = 1024 * 1024, SENHA_MIN = ONLINE ? 8 : 6;
const COOKIE_REGRAS = `HttpOnly; SameSite=Strict; Path=/${ONLINE ? '; Secure' : ''}`;
// Código do celular no login: desligado por escolha do dono. Para ligar, CODIGO_NO_LOGIN=sim na VPS.
const COM_CODIGO = ONLINE && (process.env.CODIGO_NO_LOGIN || '').trim().toLowerCase() === 'sim';
// Atrás do proxy da VPS, o endereço de quem acessa é o último que o proxy anotou.
const ipDe = req => ONLINE && req.headers['x-forwarded-for'] ? req.headers['x-forwarded-for'].split(',').at(-1).trim() : req.socket.remoteAddress;

const PASTA_DOCS = path.join(DADOS, 'documentos');
fs.mkdirSync(PASTA_DOCS, { recursive: true });
const db = new DatabaseSync(path.join(DADOS, 'painel.db'));
db.exec(`
  PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, sal TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessoes (hash TEXT PRIMARY KEY, usuario INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY, envio TEXT UNIQUE NOT NULL, whatsapp TEXT NOT NULL, faixa TEXT NOT NULL, avisos TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'novo', nome TEXT NOT NULL DEFAULT '', cpf TEXT NOT NULL DEFAULT '', instalacao TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '', criado INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS docs (lead TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE, tipo TEXT NOT NULL, arquivo TEXT NOT NULL, mime TEXT NOT NULL, PRIMARY KEY (lead, tipo));
  CREATE TABLE IF NOT EXISTS historico (id INTEGER PRIMARY KEY, lead TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE, texto TEXT NOT NULL, quando INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS visitas (dia TEXT NOT NULL, passo TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, passo));
`);
const q = sql => db.prepare(sql);
for (const c of ['totp TEXT', 'totp_passo INTEGER NOT NULL DEFAULT 0', "reservas TEXT NOT NULL DEFAULT '[]'"])
  if (!q("SELECT 1 FROM pragma_table_info('usuarios') WHERE name = ?").get(c.split(' ')[0])) db.exec('ALTER TABLE usuarios ADD COLUMN ' + c);
// Perdeu a senha, o celular e os códigos de reserva: apaga só o acesso. Os leads ficam.
if (process.argv.includes('--refazer-acesso')) {
  db.exec('DELETE FROM sessoes; DELETE FROM usuarios;');
  console.log('Acesso apagado. Abra o painel e crie um novo. Os leads e os documentos continuam guardados.');
  process.exit(0);
}
const transacao = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

const STATUS = { novo: 'Novo', analise: 'Em análise', falta: 'Falta documento', aprovado: 'Aprovado', reprovado: 'Não aprovado' };
const FAIXAS = ['R$ 130 a R$ 300', 'R$ 301 a R$ 600', 'Mais de R$ 600'];
const TIPOS = { conta: 'Conta de luz', frente: 'CNH/RG: frente', verso: 'CNH/RG: verso' };
const PASSOS = ['inicio', 'valor', 'titular', 'docs', 'whats', 'valor-nao', 'titular-nao']; // os dois últimos são de quem foi barrado
const diaDe = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' });
const somarPasso = (passo, dia = diaDe(Date.now())) => q('INSERT INTO visitas VALUES (?, ?, 1) ON CONFLICT (dia, passo) DO UPDATE SET n = n + 1').run(dia, passo);
// Uma vez só: descarta as visitas dos testes de publicação. Ficam as de quem enviou, que passou por todas as telas.
if (q('PRAGMA user_version').get().user_version < 1) transacao(() => {
  db.exec('DELETE FROM visitas');
  for (const l of q('SELECT criado FROM leads').all()) for (const p of ['inicio', 'valor', 'titular', 'docs', 'whats', 'enviou']) somarPasso(p, diaDe(l.criado));
  db.exec('PRAGMA user_version = 1');
});
// Uma vez só, a pedido do dono: zera o que veio dos testes, antes dos anúncios. O que chegou depois deste momento fica.
if (q('PRAGMA user_version').get().user_version < 2) {
  const corte = Date.parse('2026-12-17T16:47:20.919Z'), antigos = q('SELECT id FROM leads WHERE criado < ?').all(corte);
  for (const l of antigos) fs.rmSync(path.join(PASTA_DOCS, l.id), { recursive: true, force: true });
  transacao(() => {
    q('DELETE FROM leads WHERE criado < ?').run(corte);
    q('DELETE FROM visitas WHERE dia <= ?').run('2026-12-17');
    db.exec('PRAGMA user_version = 2');
  });
  if (antigos.length) console.log('Dados de teste apagados:', antigos.length, 'leads.');
}

// ---------- utilidades
class Falha extends Error { constructor(codigo, texto, extra) { super(texto); this.codigo = codigo; this.extra = extra; } }
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const lerCorpo = (req, max) => new Promise((ok, nao) => {
  const partes = []; let n = 0;
  if (+req.headers['content-length'] > max) { req.resume(); return nao(new Falha(413, 'Arquivo grande demais.')); }
  req.on('data', p => { n += p.length; if (n > max) { nao(new Falha(413, 'Arquivo grande demais.')); req.destroy(); } else partes.push(p); });
  req.on('end', () => ok(Buffer.concat(partes))); req.on('error', nao);
});
const lerJson = async req => {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Falha(415, 'Formato inválido.');
  try { const j = JSON.parse(await lerCorpo(req, 64 * 1024)); if (j && typeof j === 'object') return j; } catch (e) { if (e instanceof Falha) throw e; }
  throw new Falha(400, 'Dados inválidos.');
};
const texto = (v, max) => { if (typeof v !== 'string') throw new Falha(400, 'Dados inválidos.'); return v.trim().slice(0, max); };
// O tipo vem do conteúdo do arquivo, nunca do nome.
function tipoReal(b) {
  const a = b.toString('latin1', 0, 16);
  if (b.length < 100) return null;
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return ['image/jpeg', 'jpg'];
  if (a.startsWith('\x89PNG')) return ['image/png', 'png'];
  if (a.startsWith('RIFF') && a.slice(8, 12) === 'WEBP') return ['image/webp', 'webp'];
  if (/^....ftyp(hei|hev|mif|msf)/s.test(a)) return ['image/heic', 'heic'];
  if (b.subarray(0, 1024).includes('%PDF')) return ['application/pdf', 'pdf'];
  return null;
}
// Limite de tentativas por endereço
const baldes = new Map();
const limitar = (chave, max, minutos) => {
  const agora = Date.now(), b = (baldes.get(chave) || []).filter(t => t > agora - minutos * 60000);
  if (b.length >= max) throw new Falha(429, 'Muitas tentativas. Espere alguns minutos.');
  b.push(agora); baldes.set(chave, b);
};
setInterval(() => { for (const [k, v] of baldes) if (v.at(-1) < Date.now() - 36e5) baldes.delete(k); q('DELETE FROM sessoes WHERE expira < ?').run(Date.now()); }, 6e5).unref();

// ---------- acesso
const gerarHash = async (senha, sal) => (await scrypt(senha.normalize('NFKC'), sal, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * MB })).toString('hex');
const conferirSenha = async (u, senha) => {
  const h = Buffer.from(await gerarHash(senha, u ? u.sal : 'inexistente'), 'hex');
  return !!u && crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
};
const validarSenha = s => { if (typeof s !== 'string' || s.length < SENHA_MIN || s.length > 200) throw new Falha(400, `Use uma senha com pelo menos ${SENHA_MIN} caracteres.`); return s; };
const tokenDe = req => { const m = new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`).exec(req.headers.cookie || ''); return m && m[1]; };
const usuarioDe = req => {
  const t = tokenDe(req);
  return t ? q('SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario WHERE s.hash = ? AND s.expira > ?').get(sha(t), Date.now()) : undefined;
};
function abrirSessao(res, id) {
  const t = crypto.randomBytes(32).toString('hex');
  q('INSERT INTO sessoes VALUES (?, ?, ?)').run(sha(t), id, Date.now() + HORAS_SESSAO * 36e5);
  res.setHeader('Set-Cookie', `${COOKIE}=${t}; ${COOKIE_REGRAS}; Max-Age=${HORAS_SESSAO * 3600}`);
}
// Com CODIGO_NO_LOGIN ligado, a senha certa só abre a segunda etapa: o código do celular.
const etapas = new Map();
function segundaEtapa(u) {
  for (const [k, e] of etapas) if (e.expira < Date.now()) etapas.delete(k);
  const chave = crypto.randomBytes(24).toString('hex'), segredo = u.totp ? null : seguranca.novoSegredo();
  etapas.set(chave, { usuario: u.id, segredo, tentativas: 0, expira: Date.now() + (segredo ? 15 : 5) * 60000 });
  return segredo ? { etapa: 'ativar', chave, segredo, endereco: seguranca.enderecoTotp(segredo), qr: seguranca.qr(seguranca.enderecoTotp(segredo)) } : { etapa: 'codigo', chave };
}
function conferirEtapa(d, res) {
  const e = etapas.get(d.chave);
  if (!e || e.expira < Date.now()) throw new Falha(410, 'O tempo acabou. Entre de novo com a senha.');
  if (++e.tentativas > 6) { etapas.delete(d.chave); throw new Falha(410, 'Muitas tentativas. Entre de novo com a senha.'); }
  const u = q('SELECT * FROM usuarios WHERE id = ?').get(e.usuario), codigo = texto(d.codigo, 40).toUpperCase().replace(/\s/g, '');
  if (!u || (e.segredo && u.totp)) throw new Falha(410, 'Entre de novo com a senha.');
  const passo = seguranca.conferirCodigo(e.segredo || u.totp, codigo, e.segredo ? 0 : u.totp_passo);
  let reservas;
  if (passo) {
    if (e.segredo) reservas = seguranca.novosReservas();
    q('UPDATE usuarios SET totp = ?, totp_passo = ?, reservas = ? WHERE id = ?').run(e.segredo || u.totp, passo, reservas ? JSON.stringify(reservas.map(sha)) : u.reservas, u.id);
  } else {
    const lista = JSON.parse(u.reservas), i = e.segredo ? -1 : lista.indexOf(sha(codigo));
    if (i < 0) throw new Falha(401, e.segredo ? 'Código incorreto. Espere aparecer o próximo e tente de novo.' : 'Código incorreto.');
    lista.splice(i, 1); q('UPDATE usuarios SET reservas = ? WHERE id = ?').run(JSON.stringify(lista), u.id);
  }
  etapas.delete(d.chave); abrirSessao(res, u.id);
  return { ok: true, reservas };
}

// ---------- cópias de segurança
const PASTA_COPIAS = path.join(DADOS, 'copias');
const copiarBanco = destino => { fs.rmSync(destino, { force: true }); q('VACUUM INTO ?').run(destino); };
function copiaDoDia() {
  try {
    fs.mkdirSync(PASTA_COPIAS, { recursive: true });
    const hoje = path.join(PASTA_COPIAS, `painel-${new Date().toISOString().slice(0, 10)}.db`);
    if (!fs.existsSync(hoje)) copiarBanco(hoje);
    fs.readdirSync(PASTA_COPIAS).filter(f => /^painel-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -7).forEach(f => fs.rmSync(path.join(PASTA_COPIAS, f)));
  } catch (e) { console.error('A cópia do dia falhou:', e.message); }
}
copiaDoDia(); setInterval(copiaDoDia, 36e5).unref();
// Um arquivo .tar com o banco e todos os documentos
function* arquivosDaCopia(banco) {
  yield ['painel.db', banco];
  for (const d of q('SELECT lead, arquivo FROM docs').all()) yield [`documentos/${d.lead}/${d.arquivo}`, path.join(PASTA_DOCS, d.lead, d.arquivo)];
}
async function* empacotar() {
  const banco = path.join(DADOS, `copia-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    copiarBanco(banco);
    for (const [nome, caminho] of arquivosDaCopia(banco)) {
      let b; try { b = await fs.promises.readFile(caminho); } catch { continue; } // excluído enquanto a cópia era feita
      const c = Buffer.alloc(512), oct = (n, t) => n.toString(8).padStart(t - 1, '0') + '\0';
      c.write(nome, 0); c.write(oct(0o600, 8), 100); c.write(oct(0, 8), 108); c.write(oct(0, 8), 116); c.write(oct(b.length, 12), 124); c.write(oct(Math.floor(Date.now() / 1000), 12), 136);
      c.write('        ', 148); c.write('0', 156); c.write('ustar\x0000', 257, 'latin1');
      c.write(c.reduce((a, x) => a + x, 0).toString(8).padStart(6, '0') + '\0 ', 148);
      yield c; yield b; if (b.length % 512) yield Buffer.alloc(512 - b.length % 512);
    }
    yield Buffer.alloc(1024);
  } finally { fs.rmSync(banco, { force: true }); }
}
const liberadas = new Map(); // cada download vale uma vez, por um minuto

// ---------- leads
const anotar = (lead, t) => q('INSERT INTO historico (lead, texto, quando) VALUES (?, ?, ?)').run(lead, t, Date.now());
function guardarDoc(lead, tipo, b) {
  const t = tipoReal(b);
  if (!t) throw new Falha(400, 'Envie uma foto ou um PDF.');
  const pasta = path.join(PASTA_DOCS, lead), arquivo = `${tipo}-${crypto.randomBytes(6).toString('hex')}.${t[1]}`;
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, arquivo), b);
  return [arquivo, t[0]];
}
let recebendo = 0;
async function receberLead(req) {
  limitar('envio ' + ipDe(req), 60, 60); // na rede do celular, muita gente divide o mesmo endereço
  const disco = fs.statfsSync(DADOS);
  if (disco.bavail * disco.bsize < 1024 * MB) { console.error('ATENÇÃO: menos de 1 GB livre. Nenhum lead novo será recebido até liberar espaço.'); throw new Falha(507, 'Sem espaço.'); }
  if (recebendo >= 10) throw new Falha(503, 'Tente de novo em instantes.');
  recebendo++;
  try { await gravarLead(req); } finally { recebendo--; }
}
async function gravarLead(req) {
  const corpo = await lerCorpo(req, 32 * MB);
  let f; try { f = await new Response(corpo, { headers: { 'content-type': req.headers['content-type'] || '' } }).formData(); } catch { throw new Falha(400, 'Envio inválido.'); }
  const campo = n => { const v = f.get(n); return typeof v === 'string' ? v : ''; };
  const envio = campo('envio'), whatsapp = campo('whatsapp'), faixa = campo('valor_conta');
  if (!/^[a-z0-9]{8,40}$/.test(envio) || !/^55[1-9]\d9\d{8}$/.test(whatsapp) || campo('titular') !== 'sim' || !FAIXAS.includes(faixa)) throw new Falha(400, 'Envio inválido.');
  if (q('SELECT 1 FROM leads WHERE envio = ?').get(envio)) return; // nova tentativa do mesmo envio
  const docs = {};
  for (const t in TIPOS) {
    const a = f.get(t);
    if (!a || typeof a === 'string' || a.size > 10 * MB) throw new Falha(400, 'Documento inválido.', { documento: t });
    docs[t] = Buffer.from(await a.arrayBuffer());
    if (!tipoReal(docs[t])) throw new Falha(400, 'Documento inválido.', { documento: t });
  }
  const id = crypto.randomUUID();
  try {
    transacao(() => {
      q('INSERT INTO leads (id, envio, whatsapp, faixa, avisos, criado) VALUES (?, ?, ?, ?, ?, ?)').run(id, envio, whatsapp, faixa, campo('avisos').slice(0, 200), Date.now());
      for (const t in docs) q('INSERT INTO docs VALUES (?, ?, ?, ?)').run(id, t, ...guardarDoc(id, t, docs[t]));
      anotar(id, 'Enviou pelo quiz');
      if (campo('teste') !== 'sim') somarPasso('enviou');
    });
  } catch (e) {
    fs.rmSync(path.join(PASTA_DOCS, id), { recursive: true, force: true });
    if (!/UNIQUE/.test(e.message)) throw e;
  }
}
const buscarLead = id => { const l = q('SELECT * FROM leads WHERE id = ?').get(id); if (!l) throw new Falha(404, 'Lead não encontrado.'); return l; };
function detalhe(id) {
  const { envio, ...l } = buscarLead(id);
  return { ...l, docs: q('SELECT tipo, mime, arquivo FROM docs WHERE lead = ?').all(id), historico: q('SELECT texto, quando FROM historico WHERE lead = ? ORDER BY id DESC').all(id) };
}
// Conta quantas pessoas chegaram a cada tela do quiz, sem guardar nada sobre elas.
async function contarPasso(req) {
  limitar('passo ' + ipDe(req), 2000, 60);
  const passo = (await lerCorpo(req, 64)).toString();
  if (!PASSOS.includes(passo)) throw new Falha(400, 'Envio inválido.');
  somarPasso(passo);
}

// ---------- rotas
async function api(req, res, url) {
  const rota = req.method + ' ' + url.pathname;
  const temUsuario = !!q('SELECT 1 FROM usuarios').get();

  if (rota === 'GET /api/estado') { const u = usuarioDe(req); return { configurado: temUsuario, email: u ? u.email : null, online: ONLINE, senhaMin: SENHA_MIN }; }
  if (rota === 'POST /api/configurar') {
    if (temUsuario) throw new Falha(403, 'O acesso já foi criado.');
    const d = await lerJson(req);
    if (ONLINE) { // sem isso, o primeiro a abrir o endereço ficaria com o painel
      limitar('inicial ' + ipDe(req), 8, 15);
      const certo = (process.env.CODIGO_INICIAL || '').trim();
      if (certo.length < 10) throw new Falha(403, 'Falta a variável CODIGO_INICIAL na VPS, com 10 caracteres ou mais.');
      if (sha(certo) !== sha(texto(d.inicial, 200))) throw new Falha(403, 'O código inicial está incorreto.');
    }
    const email = texto(d.email, 200).toLowerCase(), senha = validarSenha(d.senha);
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Falha(400, 'Confira o e-mail.');
    const sal = crypto.randomBytes(16).toString('hex'), hash = await gerarHash(senha, sal);
    if (q('SELECT 1 FROM usuarios').get()) throw new Falha(403, 'O acesso já foi criado.');
    const id = q('INSERT INTO usuarios (email, sal, hash) VALUES (?, ?, ?)').run(email, sal, hash).lastInsertRowid;
    if (COM_CODIGO) return segundaEtapa({ id });
    abrirSessao(res, id);
    return { ok: true };
  }
  if (rota === 'POST /api/entrar') {
    const d = await lerJson(req), email = texto(d.email, 200).toLowerCase(), senha = texto(d.senha, 200) && d.senha;
    const chave = 'login ' + ipDe(req);
    limitar(chave, 8, 15);
    const u = q('SELECT * FROM usuarios WHERE email = ?').get(email);
    if (!await conferirSenha(u, String(senha))) throw new Falha(401, 'E-mail ou senha incorretos.');
    baldes.delete(chave);
    if (COM_CODIGO) return segundaEtapa(u);
    abrirSessao(res, u.id);
    return { ok: true };
  }
  if (rota === 'POST /api/codigo') { limitar('codigo ' + ipDe(req), 20, 15); return conferirEtapa(await lerJson(req), res); }

  const eu = usuarioDe(req);
  if (!eu) throw new Falha(401, 'Entre de novo para continuar.');
  if (rota === 'POST /api/sair') {
    q('DELETE FROM sessoes WHERE hash = ?').run(sha(tokenDe(req)));
    res.setHeader('Set-Cookie', `${COOKIE}=; ${COOKIE_REGRAS}; Max-Age=0`);
    return { ok: true };
  }
  if (rota === 'POST /api/senha' || rota === 'POST /api/copia' || rota === 'POST /api/zerar') { // pedem a senha de novo
    const d = await lerJson(req); limitar('senha ' + eu.id, 8, 15);
    if (!await conferirSenha(eu, String(d.atual))) throw new Falha(400, 'A senha atual está incorreta.');
    baldes.delete('senha ' + eu.id);
    if (rota.endsWith('copia')) { const chave = crypto.randomBytes(24).toString('hex'); liberadas.set(chave, Date.now() + 60000); return { chave }; }
    if (rota.endsWith('zerar')) { // apaga leads, documentos e contagens; o acesso e as cópias diárias ficam
      if (d.confirma !== 'ZERAR') throw new Falha(400, 'Digite ZERAR para confirmar.');
      transacao(() => db.exec('DELETE FROM leads; DELETE FROM visitas;'));
      for (const pasta of fs.readdirSync(PASTA_DOCS)) fs.rmSync(path.join(PASTA_DOCS, pasta), { recursive: true, force: true });
      return { ok: true };
    }
    const nova = validarSenha(d.nova), sal = crypto.randomBytes(16).toString('hex'), hash = await gerarHash(nova, sal);
    q('UPDATE usuarios SET sal = ?, hash = ? WHERE id = ?').run(sal, hash, eu.id);
    q('DELETE FROM sessoes WHERE usuario = ?').run(eu.id); abrirSessao(res, eu.id);
    return { ok: true };
  }
  if (rota === 'GET /api/copia') {
    const chave = url.searchParams.get('chave'), vale = liberadas.get(chave); liberadas.delete(chave);
    if (!vale || vale < Date.now()) throw new Falha(410, 'Esse download expirou. Peça de novo no painel.');
    res.writeHead(200, { 'Content-Type': 'application/x-tar', 'Content-Disposition': `attachment; filename="painel-igreen-${new Date().toISOString().slice(0, 10)}.tar"` });
    await pipeline(Readable.from(empacotar()), res).catch(e => console.error('O download da cópia parou:', e.code || e.message));
    return;
  }
  if (rota === 'GET /api/visitas') return q('SELECT dia, passo, n FROM visitas').all();
  if (rota === 'GET /api/leads') return q(`SELECT l.id, l.whatsapp, l.faixa, l.status, l.nome, l.criado,
    (SELECT MIN(h.quando) FROM historico h WHERE h.lead = l.id AND h.texto IN ('${STATUS.falta}', '${STATUS.aprovado}', '${STATUS.reprovado}')) AS respondido FROM leads l ORDER BY l.criado`).all();

  const m = /^\/api\/leads\/([0-9a-f-]{36})(?:\/doc\/(conta|frente|verso))?$/.exec(url.pathname);
  if (!m) throw new Falha(404, 'Não encontrado.');
  const [, id, tipo] = m, lead = buscarLead(id);
  if (tipo && req.method === 'GET') {
    const d = q('SELECT * FROM docs WHERE lead = ? AND tipo = ?').get(id, tipo);
    if (!d) throw new Falha(404, 'Documento não encontrado.');
    const b = fs.readFileSync(path.join(PASTA_DOCS, id, d.arquivo)), nome = `${tipo}-${lead.whatsapp.slice(2)}${path.extname(d.arquivo)}`;
    res.writeHead(200, { 'Content-Type': d.mime, 'Content-Length': b.length, 'Content-Disposition': `${url.searchParams.has('baixar') ? 'attachment' : 'inline'}; filename="${nome}"` });
    return res.end(b);
  }
  if (tipo && req.method === 'PUT') {
    const b = await lerCorpo(req, 10 * MB), antigo = q('SELECT arquivo FROM docs WHERE lead = ? AND tipo = ?').get(id, tipo), novo = guardarDoc(id, tipo, b);
    q('INSERT INTO docs VALUES (?, ?, ?, ?) ON CONFLICT (lead, tipo) DO UPDATE SET arquivo = excluded.arquivo, mime = excluded.mime').run(id, tipo, ...novo);
    if (antigo) fs.rmSync(path.join(PASTA_DOCS, id, antigo.arquivo), { force: true });
    anotar(id, `Arquivo trocado: ${TIPOS[tipo]}`);
    return detalhe(id);
  }
  if (tipo) throw new Falha(405, 'Não permitido.');
  if (req.method === 'GET') return detalhe(id);
  if (req.method === 'PATCH') {
    const d = await lerJson(req), max = { nome: 120, cpf: 14, instalacao: 40, notas: 4000 };
    for (const c in max) if (c in d) q(`UPDATE leads SET ${c} = ? WHERE id = ?`).run(texto(d[c], max[c]), id);
    if ('status' in d) {
      if (!Object.hasOwn(STATUS, d.status)) throw new Falha(400, 'Etapa inválida.');
      if (d.status !== lead.status) { q('UPDATE leads SET status = ? WHERE id = ?').run(d.status, id); anotar(id, STATUS[d.status]); }
    }
    return detalhe(id);
  }
  if (req.method === 'DELETE') {
    fs.rmSync(path.join(PASTA_DOCS, id), { recursive: true, force: true });
    q('DELETE FROM leads WHERE id = ?').run(id);
    return { ok: true };
  }
  throw new Falha(405, 'Não permitido.');
}

const PUBLICOS = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/estilo.css': ['estilo.css', 'text/css; charset=utf-8'], '/seta.svg': ['seta.svg', 'image/svg+xml'], '/g.webp': ['g.webp', 'image/webp'], '/icone.png': ['icone.png', 'image/png'] };
const servidor = http.createServer(async (req, res) => {
  if (req.url === '/saude') { res.writeHead(200); return res.end('ok'); } // usado pela VPS para saber se está no ar
  if (ONLINE) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const origem = req.headers.origin;
  for (const [k, v] of Object.entries({
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob:; connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })) res.setHeader(k, v);
  const json = (c, o) => { if (res.headersSent) return; res.writeHead(c, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };
  try {
    if (!ANFITRIOES.includes(req.headers.host)) throw new Falha(421, 'Endereço não permitido.');
    const url = new URL(req.url, 'http://' + req.headers.host);
    // Únicas portas abertas ao quiz: só recebem, não devolvem nenhum dado.
    if (url.pathname === '/envio' || url.pathname === '/passo') {
      if (!ORIGENS_QUIZ.includes(origem)) throw new Falha(403, 'Origem não permitida.');
      res.setHeader('Access-Control-Allow-Origin', origem); res.setHeader('Vary', 'Origin'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      if (req.method !== 'POST') throw new Falha(405, 'Não permitido.');
      await (url.pathname === '/envio' ? receberLead : contarPasso)(req);
      return json(200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && !ORIGENS_PAINEL.includes(origem)) throw new Falha(403, 'Origem não permitida.');
      const r = await api(req, res, url);
      return r === undefined || res.writableEnded ? undefined : json(200, r);
    }
    const p = PUBLICOS[url.pathname];
    if (!p || req.method !== 'GET') throw new Falha(404, 'Não encontrado.');
    res.writeHead(200, { 'Content-Type': p[1] }); res.end(fs.readFileSync(path.join(__dirname, 'publico', p[0])));
  } catch (e) {
    if (!(e instanceof Falha)) console.error(new Date().toISOString(), e);
    else if (req.url === '/envio') console.warn(new Date().toISOString(), 'Envio do quiz recusado:', e.message, e.extra ? e.extra.documento : ''); // sem dados da pessoa
    json(e.codigo && e instanceof Falha ? e.codigo : 500, { erro: e instanceof Falha ? e.message : 'Algo deu errado. Tente de novo.', ...e.extra });
  }
});
servidor.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'O painel já está aberto. Pode fechar esta janela.' : e); process.exit(1); });
// No computador, só aceita conexões dele mesmo. Na VPS, quem recebe a internet é o proxy com HTTPS.
servidor.listen(PORTA, ONLINE ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Painel iGreen em ${ONLINE ? ENDERECO.origin : 'http://localhost:' + PORTA}`);
  if (ONLINE && !ORIGENS_QUIZ.length) console.error('ATENÇÃO: falta a variável FUNIL_URL. O painel não vai receber leads do quiz.');
});
for (const sinal of ['SIGTERM', 'SIGINT']) process.on(sinal, () => { servidor.close(() => { db.close(); process.exit(0); }); servidor.closeIdleConnections(); setTimeout(() => process.exit(0), 8000).unref(); });
