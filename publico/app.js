(() => {
  const app = document.getElementById('app'), caixaAviso = document.getElementById('aviso');
  const ETAPAS = { novo: 'Novo', analise: 'Em análise', falta: 'Falta documento', aprovado: 'Aprovado', reprovado: 'Não aprovado' };
  const DOCS = { conta: 'Conta de luz', frente: 'Frente', verso: 'Verso' };
  const ICONES = {
    leads: 'M16 20v-1.5a4 4 0 00-4-4H7a4 4 0 00-4 4V20M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7M21 20v-1.5a4 4 0 00-3-3.9M15.5 4.2a3.5 3.5 0 010 6.6',
    visao: 'M4 20V11M10 20V4M16 20v-6M21 20H3',
    funil: 'M3 5h18l-7 8.500V19l-4 2v-7.500z',
    conversa: 'M4 20l1.3-4A8 8 0 1112 20a8 8 0 01-3.7-.9z',
    conta: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c.6-4 3.8-6 8-6s7.4 2 8 6',
    sair: 'M10 4H6a2 2 0 00-2 2v12a2 2 0 002 2h4M15 16l4-4-4-4M19 12H9',
    lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', quadro: 'M4 4h4.5v16H4zM10 4h4.5v10H10zM16 4h4v13h-4z', relogio: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
    seta: 'M9 6l6 6-6 6', voltar: 'M15 5l-7 7 7 7', copiar: 'M9 9h10v11H9zM5 15V4h10',
    mais: 'M12 6v12M6 12h12', menos: 'M6 12h12', girar: 'M20 11a8 8 0 10-2.3 6M20 5v6h-6',
    baixar: 'M12 4v11M7 11l5 5 5-5M5 20h14', trocar: 'M12 16V5M7 10l5-5 5 5M5 20h14', lixo: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  };
  // Monta elementos sem nunca interpretar texto como HTML.
  function h(tag, props = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'classe') e.className = v;
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...filhos.flat().filter(f => f != null && f !== false && f !== ''));
    return e;
  }
  function icone(n) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONES[n]); s.append(p);
    return s;
  }
  let tempoAviso;
  const avisar = t => { caixaAviso.textContent = t; clearTimeout(tempoAviso); tempoAviso = setTimeout(() => caixaAviso.textContent = '', 2500); };
  const estado = { email: null, leads: [], visitas: [], dias: 30, diasFunil: 7, busca: '', conta: '', etapa: '', movel: '', lista: false };
  try { estado.lista = localStorage.painelLista === 'sim'; } catch {}
  const FAIXAS = ['R$ 130 a R$ 300', 'R$ 301 a R$ 600', 'Mais de R$ 600'];

  async function pedir(metodo, rota, dados, cru) {
    let r;
    try {
      r = await fetch('/api/' + rota, { method: metodo, headers: dados && !cru ? { 'Content-Type': 'application/json' } : {}, body: cru ? dados : dados && JSON.stringify(dados) });
    } catch { throw new Error('O painel está desligado. Abra o "Abrir painel" de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && estado.email) { estado.email = null; telaEntrada(); }
    if (!r.ok) throw new Error(j.erro || 'Algo deu errado. Tente de novo.');
    return j;
  }
  // Formulário com erro no lugar certo e botão travado enquanto envia
  const enviarForm = (fn, erro) => async e => {
    e.preventDefault();
    const f = e.currentTarget, b = f.querySelector('.botao:not([type=button])');
    erro.textContent = ''; b.disabled = true;
    try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { erro.textContent = x.message; }
    b.disabled = false;
  };
  const campo = (rotulo, props, tag = 'input') => h('label', { classe: 'campo' }, rotulo, h(tag, props));

  const foneBonito = w => { const d = w.slice(2); return `(${d.slice(0, 2)}) ${d[2]} ${d.slice(3, 7)}-${d.slice(7)}`; };
  const quando = ms => {
    const d = new Date(ms), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), dia = x => new Date(x).toDateString();
    if (dia(ms) === dia(Date.now())) return 'Hoje, ' + hora;
    if (dia(ms) === dia(Date.now() - 864e5)) return 'Ontem, ' + hora;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ', ' + hora;
  };
  const aberto = l => l.status === 'novo' || l.status === 'analise';
  function prazo(l) {
    if (!aberto(l)) return h('span', { classe: 'prazo suave' }, '–');
    const min = Math.round((l.criado + 864e5 - Date.now()) / 6e4), a = Math.abs(min);
    const t = a >= 2880 ? Math.floor(a / 1440) + ' dias' : a >= 60 ? Math.floor(a / 60) + 'h' : a + ' min';
    return h('span', { classe: 'prazo' + (min < 0 ? ' vencido' : min < 360 ? ' perto' : '') }, min < 0 ? `Atrasado ${t}` : `Faltam ${t}`);
  }
  const DIA = 864e5;
  const verLead = id => pedir('GET', 'leads/' + id), mudarLead = (id, d) => pedir('PATCH', 'leads/' + id, d);
  const conversar = (l, props, ...filhos) => h('a', { ...props, href: 'https://wa.me/' + l.whatsapp, target: '_blank', rel: 'noopener noreferrer', draggable: 'false', onclick: e => { e.stopPropagation(); } }, ...filhos);
  const etapa = s => h('span', { classe: 'etapa ' + s }, ETAPAS[s]);

  // ---------- entrada
  function telaEntrada(conf = {}) {
    document.querySelectorAll('dialog').forEach(d => d.close());
    document.title = 'Painel iGreen';
    const criar = conf.configurado === false, min = conf.senhaMin || 6, erro = h('p', { classe: 'erro', role: 'alert' });
    const f = h('form', { onsubmit: enviarForm(async d => {
      if (criar && d.senha !== d.repetir) throw new Error('As duas senhas precisam ser iguais.');
      const r = await pedir('POST', criar ? 'configurar' : 'entrar', { email: d.email, senha: d.senha, inicial: d.inicial });
      if (r.etapa) telaCodigo(r); else await iniciar();
    }, erro) },
      h('img', { src: '/g.webp', alt: 'iGreen' }),
      h('div', {}, h('h1', {}, criar ? 'Crie seu acesso' : 'Entrar no painel'), criar && h('p', { classe: 'suave' }, 'Só você vai usar este e-mail e esta senha.')),
      criar && conf.online && campo('Código inicial (o que você pôs na VPS)', { name: 'inicial', type: 'password', autocomplete: 'off', required: true }),
      campo('E-mail', { name: 'email', type: 'email', autocomplete: 'username', required: true }),
      campo(criar ? `Senha (${min} caracteres ou mais)` : 'Senha', { name: 'senha', type: 'password', autocomplete: criar ? 'new-password' : 'current-password', required: true, minlength: criar ? min : null }),
      criar && campo('Repita a senha', { name: 'repetir', type: 'password', autocomplete: 'new-password', required: true }),
      erro, h('button', { classe: 'botao largo' }, criar ? 'Criar acesso' : 'Entrar'));
    app.replaceChildren(h('main', { classe: 'entrada' }, f));
    f.querySelector('input').focus();
  }
  // Segunda etapa do login: o código do celular
  function telaCodigo(r) {
    const ativar = r.etapa === 'ativar', erro = h('p', { classe: 'erro', role: 'alert' });
    const f = h('form', { onsubmit: enviarForm(async d => {
      const x = await pedir('POST', 'codigo', { chave: r.chave, codigo: d.codigo });
      if (x.reservas) telaReservas(x.reservas); else await iniciar();
    }, erro) },
      ativar ? null : h('img', { src: '/g.webp', alt: 'iGreen' }),
      h('div', {}, h('h1', {}, ativar ? 'Proteja seu acesso' : 'Código de segurança'),
        h('p', { classe: 'suave' }, ativar ? 'No celular, abra o Google Authenticator, toque em + e leia este QR Code.' : 'Abra o Google Authenticator e digite o código do Painel iGreen.')),
      ativar && desenharQr(r.qr),
      ativar && h('p', { classe: 'suave chave-manual' }, 'Se não conseguir ler, digite esta chave no aplicativo: ', h('b', {}, r.segredo.match(/.{4}/g).join(' '))),
      campo(ativar ? 'Código de 6 números que apareceu' : 'Código de 6 números', { name: 'codigo', inputmode: ativar ? 'numeric' : 'text', autocomplete: 'one-time-code', required: true, maxlength: 20, autocapitalize: 'characters' }),
      erro, h('button', { classe: 'botao largo' }, ativar ? 'Ativar e entrar' : 'Entrar'),
      !ativar && h('p', { classe: 'suave' }, 'Sem o celular? Digite um dos seus códigos de reserva.'),
      h('button', { type: 'button', classe: 'texto centro', onclick: () => iniciar() }, 'Voltar'));
    app.replaceChildren(h('main', { classe: 'entrada' }, f));
    f.elements.codigo.focus();
  }
  function desenharQr(linhas) {
    const borda = 4, p = 6, n = linhas.length + borda * 2, c = h('canvas', { classe: 'qr', role: 'img', 'aria-label': 'QR Code para o aplicativo autenticador' });
    c.width = c.height = n * p;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    linhas.forEach((l, i) => [...l].forEach((b, j) => b === '1' && x.fillRect((j + borda) * p, (i + borda) * p, p, p)));
    return c;
  }
  function telaReservas(lista) {
    const copiar = async () => { try { await navigator.clipboard.writeText('Códigos de reserva do Painel iGreen\n' + lista.join('\n')); avisar('Copiado'); } catch { avisar('Selecione e copie os códigos'); } };
    app.replaceChildren(h('main', { classe: 'entrada' }, h('form', { onsubmit: e => { e.preventDefault(); iniciar(); } },
      h('div', {}, h('h1', {}, 'Guarde estes códigos'), h('p', { classe: 'suave' }, 'Se perder o celular, cada um deles serve para entrar uma vez. Eles não aparecem de novo.')),
      h('ul', { classe: 'reservas' }, lista.map(x => h('li', {}, x))),
      h('button', { type: 'button', classe: 'botao calmo largo', onclick: copiar }, icone('copiar'), 'Copiar códigos'),
      h('label', { classe: 'marcar' }, h('input', { type: 'checkbox', required: true }), 'Já guardei em um lugar seguro'),
      h('button', { classe: 'botao largo' }, 'Entrar no painel'))));
  }

  // ---------- estrutura
  let conteudo, contador, redesenhar = () => {};
  async function sair() {
    try { await pedir('POST', 'sair'); } catch (e) { return avisar(e.message); }
    estado.email = null; estado.leads = []; location.hash = '#/'; telaEntrada();
  }
  function dialogoConta() {
    const e1 = h('p', { classe: 'erro', role: 'alert' }), e2 = h('p', { classe: 'erro', role: 'alert' });
    const senha = (n, t, ac) => campo(t, { name: n, type: 'password', autocomplete: ac, required: true, minlength: n === 'nova' ? estado.senhaMin : null });
    const dlg = h('dialog', { onclose: () => dlg.remove() },
      h('div', { classe: 'conta-topo' }, h('div', {}, h('h2', {}, 'Conta'), h('p', { classe: 'suave' }, estado.email)), h('button', { classe: 'botao calmo', onclick: () => dlg.close() }, 'Fechar')),
      h('form', { onsubmit: enviarForm(async (d, f) => {
        if (d.nova !== d.repetir) throw new Error('As duas senhas novas precisam ser iguais.');
        await pedir('POST', 'senha', { atual: d.atual, nova: d.nova }); f.reset(); dlg.close(); avisar('Senha trocada');
      }, e1) }, h('h3', {}, 'Trocar senha'), senha('atual', 'Senha atual', 'current-password'), senha('nova', `Senha nova (${estado.senhaMin} caracteres ou mais)`, 'new-password'), senha('repetir', 'Repita a senha nova', 'new-password'), e1, h('button', { classe: 'botao' }, 'Trocar senha')),
      h('form', { onsubmit: enviarForm(async (d, f) => {
        const { chave } = await pedir('POST', 'copia', { atual: d.atual }); f.reset();
        h('a', { href: '/api/copia?chave=' + chave, download: true }).click(); avisar('Baixando a cópia');
      }, e2) }, h('h3', {}, 'Cópia de segurança'), h('p', { classe: 'suave' }, 'Baixa todos os leads e documentos em um arquivo. Guarde em um lugar protegido.'), senha('atual', 'Sua senha', 'current-password'), e2, h('button', { classe: 'botao calmo' }, icone('baixar'), 'Baixar cópia')));
    document.body.append(dlg); dlg.showModal();
  }
  function estrutura() {
    contador = h('span', { classe: 'conta', hidden: true });
    conteudo = h('main', { classe: 'conteudo' });
    app.replaceChildren(h('div', { classe: 'estrutura' },
      h('nav', { classe: 'lateral', 'aria-label': 'Menu' },
        h('a', { classe: 'marca', href: '#/', 'aria-label': 'iGreen, ir para a visão geral' }, h('img', { src: '/g.webp', alt: '' }), h('span', {}, 'iGreen')),
        h('a', { classe: 'item', href: '#/', title: 'Visão geral', 'data-item': 'visao' }, icone('visao'), h('span', {}, 'Visão geral')),
        h('a', { classe: 'item', href: '#/funil', title: 'Funil', 'data-item': 'funil' }, icone('funil'), h('span', {}, 'Funil')),
        h('a', { classe: 'item', href: '#/leads', title: 'Leads', 'data-item': 'leads' }, icone('leads'), h('span', {}, 'Leads'), contador),
        h('button', { classe: 'item fim', title: 'Conta', onclick: dialogoConta }, icone('conta'), h('span', {}, 'Conta')),
        h('button', { classe: 'item', title: 'Sair', onclick: sair }, icone('sair'), h('span', {}, 'Sair'))),
      conteudo));
  }
  async function carregarLeads() {
    const [leads, visitas] = await Promise.all([pedir('GET', 'leads'), pedir('GET', 'visitas')]);
    estado.leads = leads; estado.visitas = visitas;
    const n = leads.filter(l => l.status === 'novo').length;
    contador.textContent = n; contador.hidden = !n;
    contador.setAttribute('aria-label', n + ' novos');
    document.title = (n ? `(${n}) ` : '') + 'Painel iGreen';
  }
  const porUrgencia = (a, b) => a.criado - b.criado; // quem vence antes vem primeiro

  // ---------- funil de conversão
  const porcento = (n, de) => { if (!de) return '–'; const v = Math.min(100, n / de * 100); return (v > 0 && v < 10 ? v.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(v)) + '%'; };
  const diaTexto = d => d.toLocaleDateString('sv-SE');
  // Soma as visitas de um período. "ate" não entra na conta.
  function contarFunil(inicio, ate) {
    const de = diaTexto(inicio), fim = ate ? diaTexto(ate) : '9999', dias = new Map();
    for (const x of estado.visitas) if (x.dia >= de && x.dia < fim) { if (!dias.has(x.dia)) dias.set(x.dia, {}); dias.get(x.dia)[x.passo] = x.n; }
    const t = { inicio: 0, valor: 0, titular: 0, docs: 0, whats: 0, enviou: 0, 'valor-nao': 0, 'titular-nao': 0 };
    let antigo = false;
    for (const d of dias.values()) {
      if (d.docs && !d.titular) { antigo = true; d.titular = d.docs; } // antes de o quiz contar a pergunta do titular
      for (const k in t) t[k] += d[k] || 0;
    }
    const aprovados = estado.leads.filter(l => l.criado >= +inicio && (!ate || l.criado < +ate) && l.status === 'aprovado').length;
    return { ...t, antigo, aprovados, etapas: [
      { nome: 'Acessaram o funil', resumo: 'Acessaram', n: t.inicio },
      { nome: 'Começaram o quiz', resumo: 'Começaram', n: t.valor, onde: 'na primeira página' },
      { nome: 'Pagam R$ 130 ou mais', n: t.titular, onde: 'na pergunta do valor da conta' },
      { nome: 'São titulares da conta', resumo: 'Se qualificaram', n: t.docs, onde: 'na pergunta do titular' },
      { nome: 'Anexaram os documentos', resumo: 'Anexaram documentos', n: t.whats, onde: 'no envio dos documentos' },
      { nome: 'Enviaram o pedido', resumo: 'Enviaram', n: t.enviou, onde: 'na tela do WhatsApp' },
    ] };
  }
  function maiorPerda(etapas) {
    let pior = null;
    etapas.forEach((e, i) => { const n = i ? etapas[i - 1].n - e.n : 0; if (n > 0 && (!pior || n > pior.n)) pior = { n, onde: e.onde, i }; });
    return pior;
  }
  const meiaNoite = (atras = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - atras); return d; };
  const cartaoNumero = (rotulo, valor, nota, tom) => h('div', { classe: 'cartao indicador' }, h('span', { classe: 'rotulo' }, rotulo), h('strong', { classe: tom || '' }, valor), h('span', { classe: 'nota' }, nota));
  function telaFunil() {
    const corpo = h('div', { classe: 'visao' }), recado = h('div', { classe: 'recado' });
    const periodo = h('div', { classe: 'alternar', role: 'group', 'aria-label': 'Período' }, [[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([d, nome]) =>
      h('button', { 'aria-pressed': String(estado.diasFunil === d), onclick: e => { estado.diasFunil = d; periodo.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); pintar(); } }, nome)));
    conteudo.replaceChildren(h('h1', { classe: 'so-leitor' }, 'Funil de conversão'), h('div', { classe: 'barra-topo' }, recado, periodo), corpo);
    function pintar() {
      const N = estado.diasFunil, inicio = meiaNoite(N - 1), c = contarFunil(inicio), ant = contarFunil(meiaNoite(2 * N - 1), inicio), total = c.inicio, E = c.etapas;
      const nestes = N === 1 ? 'hoje' : `nos últimos ${N} dias`, antes = N === 1 ? 'ontem' : 'no período anterior';
      recado.replaceChildren(h('p', {}, total ? c.enviou ? `De cada 100 pessoas que acessam, ${c.enviou / total < .01 ? 'menos de 1 envia' : c.enviou / total < .015 ? '1 envia' : Math.min(100, Math.round(c.enviou / total * 100)) + ' enviam'} os documentos.` : `Ninguém enviou os documentos ${nestes}.` : `Ninguém acessou o funil ${nestes}.`));
      const dif = total - ant.inicio;
      const indicadores = h('section', { classe: 'indicadores', 'aria-label': 'Resumo' },
        cartaoNumero('Acessos', total.toLocaleString('pt-BR'), !ant.inicio ? 'Sem dados ' + (N === 1 ? 'de ontem' : 'do período anterior') : !dif ? 'Igual a ' + (N === 1 ? 'ontem' : 'antes') : `${Math.abs(dif).toLocaleString('pt-BR')} ${dif > 0 ? 'a mais' : 'a menos'} que ${antes}`),
        cartaoNumero('Taxa de conversão', porcento(c.enviou, total), ant.inicio ? `Era ${porcento(ant.enviou, ant.inicio)} ${antes}` : 'De quem acessa até enviar', c.enviou ? 'bom' : ''),
        cartaoNumero('Se qualificaram', porcento(c.docs, total), plural(c.docs, 'pessoa dentro das regras', 'pessoas dentro das regras')),
        cartaoNumero('Enviaram o pedido', c.enviou.toLocaleString('pt-BR'), c.aprovados ? plural(c.aprovados, 'já foi aprovado', 'já foram aprovados') : 'Nenhum aprovado ainda'));
      if (!total && !c.enviou) return corpo.replaceChildren(indicadores, h('div', { classe: 'cartao nada' }, h('p', { classe: 'suave' }, 'As etapas aparecem aqui assim que alguém abrir o quiz.')));

      const pior = maiorPerda(E), base = Math.max(1, ...E.map(e => e.n));
      const passos = h('ol', { classe: 'funil' }, E.map((e, i) => {
        const a = i && E[i - 1].n, barra = h('i', {}); barra.style.width = e.n / base * 100 + '%';
        return h('li', { classe: pior && pior.i === i ? 'pior' : '' },
          i > 0 && h('p', { classe: 'passagem' }, a ? [h('b', {}, porcento(e.n, a)), ' seguiram', a > e.n && h('span', {}, `${plural(a - e.n, 'pessoa parou', 'pessoas pararam')} ${e.onde}`)] : h('span', {}, 'Ninguém chegou até aqui')),
          h('div', { classe: 'degrau' }, h('span', { classe: 'nome' }, e.nome), h('b', {}, e.n.toLocaleString('pt-BR')), h('small', {}, porcento(e.n, total)), h('span', { classe: 'trilho' }, barra)));
      }));
      const funil = bloco('Etapas do funil', { classe: 'largo' }, passos, c.antigo && h('p', { classe: 'leitura' }, 'Este período tem dias em que o quiz ainda não contava a pergunta do titular em separado. Neles, quem foi barrado por ela aparece na pergunta do valor.'));

      const resto = (a, b, barrado) => Math.max(0, a - b - barrado);
      const motivos = [
        { nome: 'Saíram na primeira página', n: resto(c.inicio, c.valor, 0) },
        { nome: 'Conta abaixo de R$ 130', n: c['valor-nao'], cor: 'reprovado' },
        { nome: 'Não disseram o valor da conta', n: resto(c.valor, c.titular, c['valor-nao']) },
        { nome: 'Conta em outro nome', n: c['titular-nao'], cor: 'reprovado' },
        { nome: 'Não disseram se são titulares', n: resto(c.titular, c.docs, c['titular-nao']) },
        { nome: 'Pararam nos documentos', n: resto(c.docs, c.whats, 0) },
        { nome: 'Pararam no WhatsApp', n: resto(c.whats, c.enviou, 0) }];
      const sairam = motivos.reduce((s, m) => s + m.n, 0);
      const onde = bloco('Onde as pessoas param', { numero: sairam.toLocaleString('pt-BR'), detalhe: sairam === 1 ? 'pessoa não enviou' : 'pessoas não enviaram' }, deitadas(motivos, sairam),
        h('p', { classe: 'leitura' }, 'Em cinza, quem o quiz barrou: não atende às regras. O resto desistiu.'));

      // Resultado por dia, ou por semana quando o período é longo
      const passo = N > 31 ? 7 : 1, linhas = [], curto = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      for (let d = new Date(inicio); d <= meiaNoite(); d.setDate(d.getDate() + passo)) {
        const fim = new Date(d); fim.setDate(fim.getDate() + passo);
        const x = contarFunil(d, fim), ult = new Date(Math.min(+fim - 1, Date.now()));
        linhas.unshift({ ...x, nome: passo > 1 ? `${curto(d)} a ${curto(ult)}` : +d === +meiaNoite() ? 'Hoje' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '') });
      }
      const cheias = linhas.filter(l => l.inicio || l.enviou);
      const tabela = N > 1 && bloco(passo > 1 ? 'Semana a semana' : 'Dia a dia', { classe: 'todo', detalhe: '' },
        h('div', { classe: 'rolagem' }, h('table', { classe: 'dias' },
          h('thead', {}, h('tr', {}, [passo > 1 ? 'Semana' : 'Dia', 'Acessos', 'Começaram', 'Se qualificaram', 'Anexaram', 'Enviaram', 'Conversão'].map(t => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, cheias.map(l => h('tr', {}, h('th', { scope: 'row' }, l.nome), [l.inicio, l.valor, l.docs, l.whats, l.enviou].map(n => h('td', {}, n.toLocaleString('pt-BR'))), h('td', { classe: l.enviou ? 'bom' : '' }, porcento(l.enviou, l.inicio))))))));
      corpo.replaceChildren(indicadores, h('div', { classe: 'tercos' }, funil, onde), ...(tabela ? [tabela] : []));
    }
    redesenhar = pintar; pintar();
  }

  // ---------- visão geral
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  function bloco(titulo, { numero, detalhe, link, classe = '' } = {}, ...dentro) {
    return h('section', { classe: 'cartao bloco ' + classe },
      h('header', {}, h('div', {}, h('h2', {}, titulo), numero != null && h('p', { classe: 'destaque' }, h('strong', {}, numero), detalhe && h('span', {}, detalhe))),
        link && h('a', { classe: 'mais', href: link[1] }, link[0], icone('seta'))),
      ...dentro);
  }
  // Barras deitadas, para comparar poucos itens
  function deitadas(itens, total) {
    const maior = Math.max(1, ...itens.map(i => i.n));
    return h('div', { classe: 'deitadas' }, itens.map(i => {
      const barra = h('i', { classe: i.cor || '' }); barra.style.width = i.n / maior * 100 + '%';
      return h(i.abrir ? 'button' : 'div', { classe: 'linha', onclick: i.abrir }, h('span', { classe: 'nome' }, i.nome), h('span', { classe: 'valor' }, h('b', {}, String(i.n)), h('small', {}, total ? Math.round(i.n / total * 100) + '%' : '–')), h('span', { classe: 'trilho' }, barra));
    }));
  }
  const abrirLista = (etapa, conta = '') => { estado.etapa = etapa; estado.conta = conta; estado.busca = ''; estado.lista = true; location.hash = '#/leads'; };
  function telaVisao() {
    const corpo = h('div', { classe: 'visao' }), recado = h('div', { classe: 'recado' });
    const periodo = h('div', { classe: 'alternar', role: 'group', 'aria-label': 'Período' }, [7, 30, 90].map(d =>
      h('button', { 'aria-pressed': String(estado.dias === d), onclick: e => { estado.dias = d; periodo.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); pintar(); } }, d + ' dias')));
    conteudo.replaceChildren(h('h1', { classe: 'so-leitor' }, 'Visão geral'), h('div', { classe: 'barra-topo' }, recado, periodo), corpo);
    function pintar() {
      const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
      const inicio = new Date(hoje); inicio.setDate(inicio.getDate() - estado.dias + 1);
      const antes = new Date(inicio); antes.setDate(antes.getDate() - estado.dias);
      const L = estado.leads, noPeriodo = L.filter(l => l.criado >= +inicio), anterior = L.filter(l => l.criado >= +antes && l.criado < +inicio).length;
      const abertos = L.filter(aberto).sort(porUrgencia), atrasados = abertos.filter(l => l.criado + DIA < Date.now()).length;
      const ok = noPeriodo.filter(l => l.status === 'aprovado').length, decididos = ok + noPeriodo.filter(l => l.status === 'reprovado').length;
      const respostas = noPeriodo.filter(l => l.respondido).map(l => l.respondido - l.criado), media = respostas.reduce((a, b) => a + b, 0) / respostas.length / 36e5;
      const dif = noPeriodo.length - anterior, nestes = `nos últimos ${estado.dias} dias`;
      recado.replaceChildren(h('p', {}, !L.length ? 'Nenhum lead ainda. Eles chegam aqui assim que alguém enviar o quiz.' : atrasados ? `${plural(atrasados, 'lead passou', 'leads passaram')} de 24 horas sem resposta.` : abertos.length ? `${plural(abertos.length, 'lead espera', 'leads esperam')} sua resposta.` : 'Tudo respondido.'));

      const indicador = (rotulo, valor, nota, tom, abrir) => h(abrir ? 'button' : 'div', { classe: 'cartao indicador', onclick: abrir }, h('span', { classe: 'rotulo' }, rotulo), h('strong', { classe: tom || '' }, valor), h('span', { classe: 'nota' }, nota));
      const indicadores = h('section', { classe: 'indicadores', 'aria-label': 'Resumo' },
        indicador('Para responder', String(abertos.length), atrasados ? plural(atrasados, 'passou', 'passaram') + ' de 24 horas' : abertos.length ? 'Todos dentro do prazo' : 'Tudo respondido', atrasados ? 'ruim' : '', () => { estado.lista = false; location.hash = '#/leads'; }),
        indicador('Leads recebidos', String(noPeriodo.length), !anterior ? nestes[0].toUpperCase() + nestes.slice(1) : !dif ? 'Igual ao período anterior' : `${Math.abs(dif)} ${dif > 0 ? 'a mais' : 'a menos'} que no período anterior`, '', () => abrirLista('')),
        indicador('Aprovados', String(ok), decididos ? `${Math.round(ok / decididos * 100)}% dos ${decididos} analisados` : 'Nenhum analisado ainda', ok ? 'bom' : '', () => abrirLista('aprovado')),
        indicador('Tempo de resposta', respostas.length ? (media < 1 ? Math.max(1, Math.round(media * 60)) + ' min' : Math.round(media) + 'h') : '–', respostas.length ? 'Em média, do envio à resposta' : 'Nenhuma resposta ainda', media > 24 ? 'ruim' : ''));

      // Leads por dia (por semana quando o período é longo)
      const passoDias = estado.dias > 31 ? 7 : 1, barras = [], curto = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      for (let d = new Date(inicio); d <= hoje; d.setDate(d.getDate() + passoDias)) {
        const fim = new Date(d); fim.setDate(fim.getDate() + passoDias);
        const ult = new Date(Math.min(+fim - 1, +hoje)), n = noPeriodo.filter(l => l.criado >= +d && l.criado < +fim).length;
        barras.push({ n, rotulo: curto(d), nome: passoDias > 1 ? `${curto(d)} a ${curto(ult)}` : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) });
      }
      const pico = barras.reduce((a, b) => b.n > a.n ? b : a, barras[0]);
      const grafico = bloco(passoDias > 1 ? 'Leads por semana' : 'Leads por dia', { classe: 'largo', numero: plural(noPeriodo.length, 'lead', 'leads'), detalhe: pico.n ? `${nestes}, com pico de ${pico.n} em ${pico.rotulo}` : nestes }, colunas(barras));
      const etapas = bloco('Leads por etapa', { link: ['Quadro', '#/leads'], numero: String(noPeriodo.length), detalhe: nestes },
        deitadas(Object.entries(ETAPAS).map(([k, nome]) => ({ nome, cor: k, n: noPeriodo.filter(l => l.status === k).length, abrir: () => abrirLista(k) })), noPeriodo.length));

      // Caminho no quiz
      const c = contarFunil(inicio), total = c.etapas[0].n, perda = maiorPerda(c.etapas);
      const caminho = total
        ? bloco('Caminho no quiz', { link: ['Ver funil', '#/funil'], numero: porcento(c.enviou, total), detalhe: 'de quem acessa envia os documentos' }, deitadas(c.etapas.filter(e => e.resumo).map(e => ({ nome: e.resumo, n: e.n })), total),
          total >= 10 && perda && h('p', { classe: 'leitura' }, `A maior perda é ${perda.onde}: ${plural(perda.n, 'pessoa parou', 'pessoas pararam')} ali.`))
        : bloco('Caminho no quiz', { link: ['Ver funil', '#/funil'] }, h('p', { classe: 'suave' }, 'Os números aparecem assim que alguém abrir o quiz.'));

      const altas = noPeriodo.filter(l => l.faixa !== FAIXAS[0]).length;
      const contas = bloco('Valor da conta de luz', { classe: 'contas', numero: noPeriodo.length ? Math.round(altas / noPeriodo.length * 100) + '%' : '–', detalhe: 'pagam mais de R$ 300 por mês' }, deitadas(FAIXAS.map(nome => ({ nome, n: noPeriodo.filter(l => l.faixa === nome).length, abrir: () => abrirLista('', nome) })), noPeriodo.length));

      const fila = bloco('Responda primeiro', { link: ['Ver todos', '#/leads'] }, abertos.length
        ? h('div', { classe: 'fila' }, abertos.slice(0, 5).map(l => h('a', { href: '#/lead/' + l.id }, inicial(l), h('span', {}, h('b', {}, l.nome || foneBonito(l.whatsapp)), h('small', {}, l.faixa)), prazo(l))))
        : h('p', { classe: 'suave' }, 'Ninguém esperando. Os próximos leads aparecem aqui.'));
      corpo.replaceChildren(indicadores, h('div', { classe: 'tercos cresce' }, grafico, etapas), h('div', { classe: 'tercos' }, caminho, contas, fila));
    }
    redesenhar = pintar; pintar();
  }
  // Gráfico de colunas: uma cor, linhas discretas e o valor ao passar o mouse
  function colunas(dados) {
    const NS = 'http://www.w3.org/2000/svg', s = (t, a, ...f) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); e.append(...f); return e; };
    const dica = h('div', { classe: 'dica', hidden: true }), caixa = h('div', { classe: 'grafico' });
    const maior = Math.max(...dados.map(d => d.n)), degrau = Math.max(1, Math.ceil(maior / 4)), topo = Math.max(4, degrau * Math.ceil(maior / degrau)), marcas = [];
    for (let i = 0; i <= topo; i += degrau) marcas.push(i);
    function desenhar() {
      const W = caixa.clientWidth, A = Math.max(200, caixa.clientHeight), e = 28, b = 28, t = 10;
      if (!W) return;
      const vao = (W - e) / dados.length, larg = Math.min(26, Math.max(3, vao - 4)), y = n => t + (A - t - b) * (1 - n / topo), pular = Math.ceil(44 / vao);
      const svg = s('svg', { viewBox: `0 0 ${W} ${A}`, 'aria-hidden': 'true' }); svg.style.height = A + 'px';
      for (const m of marcas) svg.append(s('line', { x1: e, x2: W, y1: y(m), y2: y(m), class: 'grade' }), s('text', { x: e - 8, y: y(m) + 4, 'text-anchor': 'end' }, String(m)));
      dados.forEach((d, i) => {
        const x = e + vao * i + (vao - larg) / 2, alt = y(0) - y(d.n), q = Math.min(4, larg / 2, alt), g = s('g', { class: 'coluna-g' });
        g.append(s('rect', { x: e + vao * i, y: t, width: vao, height: A - t - b, fill: 'transparent' }));
        if (d.n) g.append(s('path', { d: `M${x} ${y(0)}v${-(alt - q)}q0 ${-q} ${q} ${-q}h${larg - 2 * q}q${q} 0 ${q} ${q}v${alt - q}z`, class: 'barra' }));
        if ((dados.length - 1 - i) % pular === 0) g.append(s('text', { x: e + vao * (i + .5), y: A - 6, 'text-anchor': i === dados.length - 1 && vao < 40 ? 'end' : 'middle', ...(i === dados.length - 1 && vao < 40 ? { x: W } : {}) }, d.rotulo));
        g.addEventListener('pointerenter', () => {
          dica.replaceChildren(h('b', {}, plural(d.n, 'lead', 'leads')), d.nome); dica.hidden = false;
          const c = e + vao * (i + .5), m = dica.offsetWidth / 2; dica.style.left = Math.min(W - m, Math.max(m, c)) + 'px'; dica.style.top = Math.max(0, y(d.n) - dica.offsetHeight - 8) + 'px';
        });
        svg.append(g);
      });
      svg.addEventListener('pointerleave', () => dica.hidden = true);
      caixa.replaceChildren(svg, dica);
    }
    new ResizeObserver(desenhar).observe(caixa);
    const tabela = h('div', { classe: 'so-leitor' }, h('table', {}, h('caption', {}, 'Leads recebidos'), dados.map(d => h('tr', {}, h('th', { scope: 'row' }, d.nome), h('td', {}, String(d.n))))));
    return h('div', { classe: 'caixa-grafico' }, caixa, tabela);
  }

  // ---------- quadro de leads
  const inicial = l => h('span', { classe: 'inicial', 'aria-hidden': 'true' }, l.nome ? l.nome[0].toUpperCase() : icone('leads'));
  function cartaoLead(l) {
    const resta = Math.max(0, Math.min(1, (l.criado + DIA - Date.now()) / DIA)), barra = h('i');
    barra.style.width = resta * 100 + '%';
    return h('article', { classe: 'card', draggable: 'true', 'data-id': l.id,
      ondragstart: e => { e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('arrastando'); },
      ondragend: e => { e.currentTarget.classList.remove('arrastando'); document.querySelectorAll('.etapa-col.alvo').forEach(c => c.classList.remove('alvo')); redesenhar(); } },
      h('div', { classe: 'card-topo' }, l.nome && inicial(l), h('a', { classe: 'card-nome' + (l.nome ? '' : ' tel'), href: '#/lead/' + l.id, draggable: 'false' }, l.nome || foneBonito(l.whatsapp))),
      l.nome && h('p', {}, foneBonito(l.whatsapp)), h('p', {}, l.faixa),
      aberto(l) && h('div', { classe: 'tempo' + (resta === 0 ? ' vencido' : resta < .25 ? ' perto' : '') }, barra),
      h('div', { classe: 'card-pe' }, aberto(l) ? prazo(l) : h('span', { classe: 'suave' }, quando(l.respondido || l.criado)), conversar(l, { classe: 'icone', 'aria-label': 'Abrir conversa no WhatsApp', title: 'Abrir conversa no WhatsApp' }, icone('conversa'))));
  }
  const seletor = (rotulo, valor, opcoes, mudar) => h('select', { 'aria-label': rotulo, onchange: e => mudar(e.target.value) }, opcoes.map(([v, t]) => h('option', { value: v, selected: v === valor }, t)));
  function telaLeads() {
    const area = h('div', { classe: 'area-leads' });
    const busca = h('input', { classe: 'busca', type: 'search', placeholder: 'Buscar por nome ou número', 'aria-label': 'Buscar por nome ou número', value: estado.busca, oninput: e => { estado.busca = e.target.value; pintar(); } });
    const conta = seletor('Conta de luz', estado.conta, [['', 'Qualquer conta'], ...FAIXAS.map(f => [f, f])], v => { estado.conta = v; pintar(); });
    const etapaSel = seletor('Etapa', estado.etapa, [['', 'Todas as etapas'], ...Object.entries(ETAPAS)], v => { estado.etapa = v; pintar(); });
    const ver = h('div', { classe: 'alternar', role: 'group', 'aria-label': 'Como mostrar' }, [[false, 'quadro', 'Quadro'], [true, 'lista', 'Lista']].map(([v, ic, t]) =>
      h('button', { 'data-v': String(v), onclick: () => { estado.lista = v; try { localStorage.painelLista = v ? 'sim' : 'nao'; } catch {} pintar(); } }, icone(ic), t)));
    conteudo.replaceChildren(h('h1', { classe: 'so-leitor' }, 'Leads'), h('div', { classe: 'barra-topo filtros' }, busca, conta, etapaSel, ver), area);
    const VAZIO = { novo: 'Os envios do quiz chegam aqui', analise: 'Arraste para cá ao começar a conferir', falta: 'Quem precisa mandar algo de novo', aprovado: 'Quem virou cliente', reprovado: 'Quem não passou na análise' };
    async function mover(id, s) {
      const l = estado.leads.find(x => x.id === id);
      if (!l || l.status === s) return;
      const antes = l.status;
      l.status = s; pintar();
      try { await mudarLead(id, { status: s }); await carregarLeads(); } catch (e) { l.status = antes; avisar(e.message); }
      pintar();
    }
    const ordem = s => aberto({ status: s }) ? porUrgencia : (a, b) => (b.respondido || b.criado) - (a.respondido || a.criado);
    function verLista(leads) {
      const lista = leads.filter(l => !estado.etapa || l.status === estado.etapa).sort((a, b) => aberto(b) - aberto(a) || ordem(a.status)(a, b));
      if (!lista.length) return h('div', { classe: 'cartao nada' }, h('p', { classe: 'suave' }, 'Nenhum lead com esses filtros.'), h('button', { classe: 'botao calmo', onclick: () => { estado.busca = estado.conta = estado.etapa = ''; telaLeads(); } }, 'Limpar filtros'));
      return h('div', { classe: 'tabela' }, h('div', { classe: 'titulos' }, ['Lead', 'WhatsApp', 'Conta de luz', 'Recebido', 'Prazo', 'Etapa'].map(t => h('span', {}, t))),
        h('div', { classe: 'linhas' }, lista.map(l => h('a', { classe: 'lead', href: '#/lead/' + l.id }, h('span', { classe: 'quem' }, inicial(l), h('b', {}, l.nome || 'Sem nome ainda')),
          h('span', {}, foneBonito(l.whatsapp)), h('span', { classe: 'faixa' }, l.faixa), h('span', { classe: 'recebido' }, quando(l.criado)), prazo(l), etapa(l.status)))));
    }
    function verQuadro(leads) {
      const total = s => leads.filter(l => l.status === s).length;
      if (!estado.movel) estado.movel = Object.keys(ETAPAS).find(total) || 'novo';
      const filtro = !!(estado.busca.trim() || estado.conta);
      const guias = h('div', { classe: 'guias' }, Object.entries(ETAPAS).map(([s, nome]) => h('button', { classe: s, 'aria-pressed': String(estado.movel === s), onclick: () => { estado.movel = s; pintar(); } }, nome, h('span', { classe: 'quantos' }, String(total(s))))));
      return [guias, h('div', { classe: 'quadro' }, Object.entries(ETAPAS).map(([s, nome]) => {
        const lista = leads.filter(l => l.status === s).sort(ordem(s));
        const col = h('section', { classe: `etapa-col ${s}${estado.movel === s ? ' no-celular' : ''}`, 'aria-label': `${nome}: ${lista.length}`,
          ondragover: e => { e.preventDefault(); col.classList.add('alvo'); },
          ondragleave: e => { if (!col.contains(e.relatedTarget)) col.classList.remove('alvo'); },
          ondrop: e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); document.querySelectorAll('.arrastando').forEach(c => c.classList.remove('arrastando')); col.classList.remove('alvo'); mover(id, s); } },
          h('header', {}, h('h2', {}, nome), h('span', { classe: 'quantos' }, String(lista.length))),
          h('div', { classe: 'pilha' }, lista.length ? lista.slice(0, 40).map(cartaoLead) : h('p', { classe: 'vaga' }, filtro ? 'Nada com esses filtros' : VAZIO[s]),
            lista.length > 40 && h('p', { classe: 'vaga' }, `Mais ${lista.length - 40}. Veja todos na lista.`)));
        return col;
      }))];
    }
    function pintar() {
      if (document.querySelector('.card.arrastando')) return; // não mexe no quadro no meio de um arraste
      ver.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(estado.lista))));
      etapaSel.hidden = !estado.lista;
      const t = estado.busca.trim().toLowerCase(), num = t.replace(/\D/g, '');
      const leads = estado.leads.filter(l => (!estado.conta || l.faixa === estado.conta) && (!t || l.nome.toLowerCase().includes(t) || (num && l.whatsapp.includes(num))));
      const pilhas = [...area.querySelectorAll('.pilha,.linhas')].map(p => p.scrollTop);
      area.replaceChildren(...[estado.lista ? verLista(leads) : verQuadro(leads)].flat());
      area.querySelectorAll('.pilha,.linhas').forEach((p, i) => p.scrollTop = pilhas[i] || 0);
    }
    redesenhar = pintar; pintar();
  }

  // ---------- ficha
  async function telaLead(id) {
    let l;
    try { l = await verLead(id); } catch (e) { if (estado.email) { avisar(e.message); location.hash = '#/leads'; } return; }
    if (location.hash !== '#/lead/' + id) return;
    const topo = h('div', { classe: 'ficha-topo' }), visor = h('section', { classe: 'cartao visor', 'aria-label': 'Documentos' });
    const passado = h('ul', { classe: 'passado' });
    const salvar = async d => { l = await mudarLead(id, d); pintar(); carregarLeads().catch(() => {}); };
    const tentar = fn => async () => { try { await fn(); } catch (e) { avisar(e.message); } };

    let mudando = false;
    function pintar() {
      const mudar = (s, t, c) => h('button', { classe: 'botao ' + c, onclick: tentar(async () => {
        if (mudando) return; // toque duplo
        mudando = true;
        try { await salvar({ status: s }); avisar('Etapa: ' + ETAPAS[s]); } finally { mudando = false; }
      }) }, t);
      topo.replaceChildren(
        h('a', { classe: 'icone voltar', href: '#/leads', 'aria-label': 'Voltar para os leads', title: 'Voltar' }, icone('voltar')),
        h('div', { classe: 'quem' },
          h('div', { classe: 'quem-nome' }, h('h1', {}, l.nome || foneBonito(l.whatsapp)), etapa(l.status)),
          h('p', {}, h('span', {}, [l.nome && foneBonito(l.whatsapp), l.faixa, quando(l.criado)].filter(Boolean).join('  ·  ')), aberto(l) && prazo(l))),
        h('div', { classe: 'acoes-lead' },
          conversar(l, { classe: 'botao calmo' }, icone('conversa'), 'WhatsApp'),
          l.status === 'novo' && mudar('analise', 'Começar análise', ''),
          (l.status === 'analise' || l.status === 'falta') && [
            mudar('reprovado', 'Não aprovar', 'calmo'),
            l.status === 'analise' ? mudar('falta', 'Falta documento', 'calmo') : mudar('analise', 'Documento chegou', 'calmo'),
            mudar('aprovado', 'Aprovar', '')],
          (l.status === 'aprovado' || l.status === 'reprovado') && mudar('analise', 'Voltar para análise', 'calmo')),
        h('button', { classe: 'icone lixeira', 'aria-label': 'Excluir lead', title: 'Excluir lead', onclick: dialogoExcluir }, icone('lixo')));
      passado.replaceChildren(...l.historico.map(x => h('li', {}, h('span', {}, x.texto.replace('Enviou os documentos pelo quiz', 'Enviou pelo quiz')), h('time', {}, quando(x.quando)))));
    }

    function dialogoExcluir() {
      const erro = h('p', { classe: 'erro', role: 'alert' });
      const dlg = h('dialog', { onclose: () => dlg.remove() }, h('form', { onsubmit: enviarForm(async () => {
        await pedir('DELETE', 'leads/' + id);
        dlg.close(); await carregarLeads(); location.hash = '#/leads'; avisar('Lead excluído');
      }, erro) },
        h('h2', {}, 'Excluir este lead?'), h('p', { classe: 'suave' }, 'Os dados e os documentos são apagados de vez. Não dá para recuperar.'), erro,
        h('div', { classe: 'acoes' }, h('button', { type: 'button', classe: 'botao calmo', onclick: () => dlg.close() }, 'Cancelar'), h('button', { classe: 'botao perigo' }, 'Excluir'))));
      document.body.append(dlg); dlg.showModal();
    }

    // Documentos: zoom, girar, baixar e trocar
    let tipo = 'conta', zoom = 1, giro = 0, vigia;
    function pintarVisor() {
      if (vigia) vigia.disconnect();
      const d = l.docs.find(x => x.tipo === tipo), base = `/api/leads/${id}/doc/${tipo}`, src = base + '?v=' + (d ? d.arquivo : ''), foto = !!d && /jpeg|png|webp/.test(d.mime);
      const palco = h('div', { classe: 'palco', tabindex: '0' });
      let encaixar = () => {};
      if (foto) {
        const img = h('img', { src, alt: DOCS[tipo] }), caixa = h('div', { classe: 'caixa' }, img);
        encaixar = () => {
          if (!img.naturalWidth) return;
          const deitado = giro % 180 !== 0, nw = deitado ? img.naturalHeight : img.naturalWidth, nh = deitado ? img.naturalWidth : img.naturalHeight;
          const k = Math.min((palco.offsetWidth - 24) / nw, (palco.offsetHeight - 24) / nh, 1.5) * zoom;
          img.style.width = img.naturalWidth * k + 'px'; img.style.height = img.naturalHeight * k + 'px'; img.style.transform = `rotate(${giro}deg)`;
          caixa.style.width = nw * k + 'px'; caixa.style.height = nh * k + 'px';
        };
        img.onload = encaixar; palco.append(caixa);
        vigia = new ResizeObserver(encaixar); vigia.observe(palco);
      } else if (d && d.mime === 'application/pdf') palco.append(h('iframe', { src: src + '#navpanes=0&view=FitH', title: DOCS[tipo] }));
      else palco.append(h('p', { classe: 'sem' }, d ? 'Este formato de foto não abre no navegador. Baixe para ver.' : 'Documento não encontrado.'));
      const acao = (n, t, fn) => h('button', { classe: 'icone', 'aria-label': t, title: t, onclick: fn }, icone(n));
      const aplicarZoom = f => { zoom = Math.min(6, Math.max(1, zoom * f)); encaixar(); };
      const arquivo = h('input', { type: 'file', accept: 'image/*,application/pdf', hidden: true, onchange: async () => {
        const f = arquivo.files[0];
        if (!f) return;
        try { l = await pedir('PUT', `leads/${id}/doc/${tipo}`, f, true); pintar(); zoom = 1; giro = 0; pintarVisor(); avisar('Arquivo trocado'); } catch (e) { avisar(e.message); }
      } });
      visor.replaceChildren(
        h('div', { classe: 'visor-abas', role: 'tablist' }, Object.entries(DOCS).map(([k, v]) => h('button', { role: 'tab', 'aria-selected': String(k === tipo), onclick: () => { tipo = k; zoom = 1; giro = 0; pintarVisor(); } }, v))),
        palco,
        h('div', { classe: 'visor-pe' },
          foto && [acao('menos', 'Diminuir', () => aplicarZoom(1 / 1.5)), acao('mais', 'Aumentar', () => aplicarZoom(1.5)), acao('girar', 'Girar', () => { giro = (giro + 90) % 360; encaixar(); })],
          h('span', { classe: 'meio' }), arquivo, acao('trocar', 'Trocar por outro arquivo', () => arquivo.click()),
          d && h('a', { classe: 'icone', href: base + '?baixar', download: true, 'aria-label': 'Baixar', title: 'Baixar' }, icone('baixar'))));
    }

    // Dados: salvam sozinhos e têm botão de copiar
    const salvo = h('span', { classe: 'salvo', role: 'status' }), erroCpf = h('p', { classe: 'erro' });
    const cpfMascara = v => { const n = v.replace(/\D/g, '').slice(0, 11); return [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9)].filter(Boolean).join('.') + (n.length > 9 ? '-' + n.slice(9) : ''); };
    const cpfValido = v => {
      const n = v.replace(/\D/g, '');
      if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
      return [9, 10].every(t => { let s = 0; for (let i = 0; i < t; i++) s += n[i] * (t + 1 - i); return (s * 10 % 11) % 10 === +n[t]; });
    };
    function dado(c, rotulo, extra = {}, tag) {
      const r = campo(rotulo, { value: l[c], autocomplete: 'off', maxlength: 120, ...extra }, tag), i = r.lastChild;
      let t, ultimo = l[c];
      const gravar = async () => {
        clearTimeout(t);
        const v = i.value.trim();
        if (v === ultimo) return;
        const antes = ultimo; ultimo = v; salvo.textContent = 'Salvando...';
        try { await salvar({ [c]: v }); salvo.textContent = 'Salvo'; } catch (e) { ultimo = antes; salvo.textContent = 'Não salvou'; avisar(e.message); }
      };
      i.addEventListener('input', () => {
        if (c === 'cpf') { i.value = cpfMascara(i.value); erroCpf.textContent = i.value.length === 14 && !cpfValido(i.value) ? 'Esse CPF não confere. Veja os números no documento.' : ''; }
        clearTimeout(t); t = setTimeout(gravar, 700);
      });
      i.addEventListener('blur', gravar);
      if (tag) return r;
      const copiar = async () => {
        if (!i.value) return avisar('Ainda está vazio');
        try { await navigator.clipboard.writeText(i.value); avisar('Copiado'); } catch { i.select(); avisar('Use Ctrl+C para copiar'); }
      };
      return h('div', { classe: 'copia' }, r, h('button', { classe: 'icone', 'aria-label': 'Copiar ' + rotulo, title: 'Copiar', onclick: copiar }, icone('copiar')));
    }

    pintar(); pintarVisor();
    conteudo.replaceChildren(topo, h('div', { classe: 'ficha' }, visor, h('div', { classe: 'coluna' },
      h('section', { classe: 'cartao dados' }, h('div', { classe: 'cartao-topo' }, h('h2', {}, 'Dados para o cadastro'), salvo),
        dado('nome', 'Nome completo'), h('div', {}, dado('cpf', 'CPF', { inputmode: 'numeric', maxlength: 14 }), erroCpf),
        dado('instalacao', 'Número da instalação', { maxlength: 40 }), dado('notas', 'Anotações', { rows: 3, maxlength: 4000 }, 'textarea')),
      h('section', { classe: 'cartao passado-cartao' }, h('h2', {}, 'Histórico'), passado))));
  }

  function navegar() {
    if (!estado.email) return;
    document.querySelectorAll('dialog').forEach(d => d.close());
    const r = location.hash, id = (/^#\/lead\/([0-9a-f-]{36})$/.exec(r) || [])[1], menu = id || r === '#/leads' ? 'leads' : r === '#/funil' ? 'funil' : 'visao';
    document.querySelectorAll('[data-item]').forEach(i => i.dataset.item === menu ? i.setAttribute('aria-current', 'page') : i.removeAttribute('aria-current'));
    redesenhar = () => {}; conteudo.scrollTop = 0;
    if (id) telaLead(id); else if (menu === 'leads') telaLeads(); else if (menu === 'funil') telaFunil(); else telaVisao();
  }
  addEventListener('hashchange', navegar);
  setInterval(async () => { // leads novos aparecem sozinhos
    if (!estado.email) return;
    const antes = new Set(estado.leads.map(l => l.id));
    try { await carregarLeads(); } catch { return; }
    const n = estado.leads.filter(l => !antes.has(l.id)).length;
    if (n) avisar(n === 1 ? 'Chegou um lead novo' : `Chegaram ${n} leads novos`);
    redesenhar();
  }, 15000);
  async function iniciar() {
    let e;
    try {
      e = await pedir('GET', 'estado');
      if (!e.email) return telaEntrada(e);
      estado.email = e.email; estado.senhaMin = e.senhaMin; estrutura(); await carregarLeads(); navegar();
    } catch (x) { app.replaceChildren(h('main', { classe: 'entrada' }, h('p', {}, x.message))); }
  }
  iniciar();
})();
