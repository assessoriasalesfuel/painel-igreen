# Painel iGreen

Recebe os leads e documentos do funil. **Este repositório deve ser privado**, e a pasta `dados/` nunca vai para o GitHub.

## Usar no computador
Dois cliques em `Abrir painel.bat`. Precisa do Node 24 ou mais novo.

## Publicar na VPS (Easypanel)
1. **Serviço:** tipo App. **Fonte → Github:** `assessoriasalesfuel/painel-igreen`, ramo `main`, caminho `/`.
2. **Construção:** Dockerfile.
3. **Montagens:** adicione um **Volume** no caminho `/dados`. É onde ficam os leads e os documentos.
4. **Ambiente:** as variáveis abaixo.
5. **Domínios:** o endereço do painel na porta **3000**, com HTTPS.
6. **Implantar** e criar o acesso logo em seguida.

| Variável | Exemplo | Para que serve |
|---|---|---|
| `PAINEL_URL` | `https://painel.seudominio.com.br` | Endereço do painel. Obrigatória |
| `FUNIL_URL` | `https://desconto.seudominio.com.br` | Endereço do quiz, o único que pode enviar leads. Se tiver mais de um, separe por vírgula |
| `CODIGO_INICIAL` | um código seu, com 10 caracteres ou mais | Pedido uma vez, para criar o acesso |
| `CODIGO_NO_LOGIN` | `sim` | Opcional. Pede também o código do Google Authenticator para entrar |

7. **No serviço do funil**, preencha `DESTINO` com o endereço do painel e `/envio` no fim: `https://painel.seudominio.com.br/envio`. Implante de novo.

Use apenas **uma** réplica do serviço.

## Cópias de segurança
- O painel guarda uma cópia diária do banco de dados, dos últimos 7 dias, em `/dados/copias`. Ela fica na própria VPS.
- Em **Conta → Baixar cópia**, baixe tudo, com os documentos. Faça isso toda semana.
- Em **Conta → Zerar o painel**, apague todos os leads, documentos e contagens. Pede a senha e não dá para desfazer. As cópias diárias dos últimos 7 dias continuam na VPS, sem os documentos.
- **Restaurar:** pare o serviço, apague `painel.db`, `painel.db-wal` e `painel.db-shm` de `/dados`, extraia o arquivo `.tar` dentro de `/dados` e inicie o serviço.

## Perdi o acesso
- **Com o código do celular ligado e sem o aparelho:** entre com a senha e um código de reserva.
- **Sem a senha:** no console do serviço, rode `node servidor.js --refazer-acesso`, abra o painel e crie o acesso de novo com o `CODIGO_INICIAL`. Os leads continuam guardados.
