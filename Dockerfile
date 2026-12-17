# Painel iGreen: Node puro, sem pacotes de terceiros
FROM node:26-alpine
RUN apk add --no-cache su-exec

WORKDIR /app
COPY servidor.js seguranca.js iniciar.sh ./
COPY publico ./publico
RUN chmod +x iniciar.sh

# Leads, documentos e cópias ficam no volume montado em /dados
ENV NODE_ENV=production DADOS=/dados PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/saude || exit 1
CMD ["./iniciar.sh"]
