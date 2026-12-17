// Leads fictícios, só para mostrar o painel funcionando enquanto não chega o primeiro de verdade.
// Vivem apenas nesta tela: nada aqui é gravado no painel.
window.Exemplos = (() => {
  const H = 36e5, agora = Date.now(), F = ['R$ 130 a R$ 300', 'R$ 301 a R$ 600', 'Mais de R$ 600'];
  // [horas atrás, etapa, faixa, nome, horas até a resposta]
  const base = [
    [1, 'novo', 1, ''], [4, 'novo', 0, ''], [9, 'novo', 2, ''], [21, 'novo', 1, ''],
    [14, 'analise', 1, 'Marcos Vieira'], [19, 'analise', 2, 'Luciana Prado'], [26, 'analise', 0, 'Rita Moura'],
    [34, 'falta', 0, 'Paulo Sérgio Nunes', 6], [52, 'falta', 1, 'Aline Castro', 11],
    [30, 'aprovado', 2, 'Fernanda Lopes', 5], [55, 'aprovado', 1, 'João Batista Lima', 9], [78, 'aprovado', 1, 'Carla Menezes', 14], [98, 'aprovado', 0, 'Diego Araújo', 7],
    [60, 'reprovado', 0, 'Sônia Freitas', 8], [150, 'reprovado', 1, 'Edson Ramos', 20],
    [125, 'aprovado', 2, 'Patrícia Gomes', 12], [172, 'aprovado', 1, 'Renato Dias', 18], [214, 'aprovado', 0, 'Beatriz Melo', 6], [262, 'aprovado', 1, 'Igor Teles', 10],
    [310, 'reprovado', 0, 'Vera Lúcia Matos', 9], [345, 'aprovado', 2, 'Cláudio Reis', 13], [420, 'aprovado', 1, 'Simone Barros', 8], [505, 'aprovado', 1, 'Hugo Martins', 15], [610, 'aprovado', 0, 'Nádia Rocha', 11],
  ];
  const ROTULO = { novo: 'Novo', analise: 'Em análise', falta: 'Falta documento', aprovado: 'Aprovado', reprovado: 'Não aprovado' };
  const leads = base.map(([h, status, f, nome, resp], i) => {
    const criado = agora - h * H, historico = [{ texto: 'Enviou pelo quiz', quando: criado }];
    if (status !== 'novo') historico.unshift({ texto: 'Em análise', quando: criado + H / 2 });
    if (resp) historico.unshift({ texto: ROTULO[status], quando: criado + resp * H });
    return { id: 'exemplo-' + (i + 1), whatsapp: '55859000000' + String(i + 10), faixa: F[f], status, nome, criado, respondido: resp ? criado + resp * H : null, cpf: '', instalacao: '', notas: '', avisos: '', historico };
  }).sort((a, b) => a.criado - b.criado);

  const dia = ms => new Date(ms).toLocaleDateString('sv-SE'), visitas = [];
  for (let d = 0; d < 30; d++) {
    const n = 9 + (d * 7) % 8; // 9 a 16 visitas por dia
    [['inicio', 1], ['valor', .72], ['docs', .4], ['whats', .12]].forEach(([passo, k]) => visitas.push({ dia: dia(agora - d * 24 * H), passo, n: Math.round(n * k) }));
  }

  const fotos = {};
  function foto(tipo) {
    if (fotos[tipo]) return fotos[tipo];
    const c = document.createElement('canvas'), conta = tipo === 'conta';
    c.width = conta ? 1000 : 1200; c.height = conta ? 1350 : 800;
    const x = c.getContext('2d'), w = c.width, barra = (a, b, l, h, cor) => { x.fillStyle = cor; x.beginPath(); x.roundRect(a, b, l, h, h / 2); x.fill(); };
    x.fillStyle = conta ? '#F3F6F1' : '#CFE2CE'; x.fillRect(0, 0, w, c.height);
    x.fillStyle = '#16402A'; x.fillRect(0, 0, w, 130);
    x.fillStyle = '#fff'; x.font = '600 48px Lexend, Arial'; x.fillText({ conta: 'Conta de luz', frente: 'Documento: frente', verso: 'Documento: verso' }[tipo], 50, 84);
    const x0 = tipo === 'frente' ? 400 : 50;
    if (tipo === 'frente') { x.fillStyle = '#A9C6AC'; x.beginPath(); x.roundRect(50, 190, 290, 380, 20); x.fill(); }
    for (let y = 200, i = 0; y < c.height - 160; y += 78, i++) { barra(x0, y, 150 + (i * 53) % 120, 16, '#8FA896'); barra(x0, y + 28, (w - x0 - 50) * (.5 + (i * 37 % 45) / 100), 22, '#5C7565'); }
    x.save(); x.translate(w / 2, c.height / 2 + 40); x.rotate(-.35); x.textAlign = 'center'; x.font = '700 150px Lexend, Arial'; x.fillStyle = 'rgba(22,64,42,.22)'; x.fillText('EXEMPLO', 0, 0); x.restore();
    return fotos[tipo] = new Promise(ok => c.toBlob(b => ok(URL.createObjectURL(b)), 'image/jpeg', .9));
  }
  const eh = id => String(id).startsWith('exemplo-');
  const achar = id => leads.find(l => l.id === id);
  return {
    leads, visitas, eh,
    async ver(id) {
      const l = achar(id), docs = [];
      for (const tipo of ['conta', 'frente', 'verso']) docs.push({ tipo, mime: 'image/jpeg', arquivo: tipo, src: await foto(tipo) });
      return { ...l, docs, historico: [...l.historico] };
    },
    mudar(id, d) {
      const l = achar(id);
      if (d.status && d.status !== l.status) {
        l.historico.unshift({ texto: ROTULO[d.status], quando: Date.now() });
        if (!l.respondido && ['falta', 'aprovado', 'reprovado'].includes(d.status)) l.respondido = Date.now();
      }
      Object.assign(l, d);
      return this.ver(id);
    },
    tirar(id) { leads.splice(leads.findIndex(l => l.id === id), 1); },
  };
})();
