// Código de segurança do login (TOTP, o mesmo do Google Authenticator) e o QR Code para ativá-lo.
const crypto = require('node:crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// 20 bytes viram 32 letras, sem sobra
const novoSegredo = () => {
  const bits = [...crypto.randomBytes(20)].map(b => b.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{5}/g).map(b => B32[parseInt(b, 2)]).join('');
};
const decodificar = s => Buffer.from([...s].map(c => B32.indexOf(c).toString(2).padStart(5, '0')).join('').match(/.{8}/g).map(b => parseInt(b, 2)));
function codigoEm(segredo, passo) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac('sha1', decodificar(segredo)).update(b).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Aceita 30 segundos de diferença no relógio e nunca o mesmo código duas vezes. Devolve o passo usado, ou 0.
function conferirCodigo(segredo, codigo, ultimoPasso = 0, agora = Date.now()) {
  if (!/^\d{6}$/.test(codigo)) return 0;
  const atual = Math.floor(agora / 30000);
  for (const p of [atual, atual - 1, atual + 1]) if (p > ultimoPasso && crypto.timingSafeEqual(Buffer.from(codigoEm(segredo, p)), Buffer.from(codigo))) return p;
  return 0;
}
const enderecoTotp = segredo => `otpauth://totp/Painel%20iGreen?secret=${segredo}&issuer=Painel%20iGreen`;

// QR Code versão 5, correção L, máscara 0: cabe até 106 caracteres, o bastante para o endereço acima.
function qr(texto) {
  const dados = Buffer.from(texto), N = 37, CAP = 108, CORR = 26;
  if (dados.length > 106) throw new Error('Texto grande demais para o QR Code.');
  let bits = '0100' + dados.length.toString(2).padStart(8, '0') + [...dados].map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  bits = bits.slice(0, CAP * 8); bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const cw = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; cw.length < CAP; i++) cw.push(i % 2 ? 0x11 : 0xEC);
  // Correção de erros (Reed-Solomon)
  const exp = [], log = [];
  for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 0x11D; }
  const mul = (a, b) => a && b ? exp[(log[a] + log[b]) % 255] : 0;
  let ger = [1];
  for (let i = 0; i < CORR; i++) { const n = Array(ger.length + 1).fill(0); ger.forEach((c, j) => { n[j] ^= c; n[j + 1] ^= mul(c, exp[i]); }); ger = n; }
  const resto = [...cw, ...Array(CORR).fill(0)];
  for (let i = 0; i < CAP; i++) { const f = resto[i]; if (f) ger.forEach((c, j) => resto[i + j] ^= mul(c, f)); }
  const fluxo = [...cw, ...resto.slice(CAP)].map(b => b.toString(2).padStart(8, '0')).join('');

  const m = Array.from({ length: N }, () => Array(N).fill(null)), por = (l, c, v) => { if (l >= 0 && c >= 0 && l < N && c < N) m[l][c] = v ? 1 : 0; };
  for (const [l0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let l = -1; l < 8; l++) for (let c = -1; c < 8; c++) {
    const d = Math.max(Math.abs(l - 3), Math.abs(c - 3)); por(l0 + l, c0 + c, d === 3 || d < 2);
  }
  for (let l = -2; l < 3; l++) for (let c = -2; c < 3; c++) por(30 + l, 30 + c, Math.max(Math.abs(l), Math.abs(c)) !== 1);
  for (let i = 8; i < N - 8; i++) { m[6][i] = m[i][6] = i % 2 ? 0 : 1; }
  m[N - 8][8] = 1;
  const formato = '111011111000100'; // correção L, máscara 0
  for (let i = 0; i < 15; i++) {
    const b = +formato[i];
    if (i < 6) m[8][i] = b; else if (i === 6) m[8][7] = b; else if (i === 7) m[8][8] = b; else if (i === 8) m[7][8] = b; else m[14 - i][8] = b;
    if (i < 7) m[N - 1 - i][8] = b; else m[8][N - 15 + i] = b;
  }
  let k = 0, sobe = true;
  for (let c = N - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < N; i++) {
      const l = sobe ? N - 1 - i : i;
      for (const cc of [c, c - 1]) if (m[l][cc] === null) m[l][cc] = (+(fluxo[k++] || 0)) ^ ((l + cc) % 2 === 0 ? 1 : 0);
    }
    sobe = !sobe;
  }
  return m.map(l => l.join(''));
}

// Códigos de reserva, para quando a pessoa perde o celular. Cada um vale uma vez.
const novosReservas = () => Array.from({ length: 8 }, () => { const s = [...crypto.randomBytes(10)].map(b => B32[b & 31]).join(''); return s.slice(0, 5) + '-' + s.slice(5); });

module.exports = { novoSegredo, codigoEm, conferirCodigo, enderecoTotp, qr, novosReservas };
