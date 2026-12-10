// Uso (quando o deploy falhar com "fetch failed" porque 76.76.21.21 está inacessível desta rede):
//   VERCEL_API_IP=64.239.109.1 VERCEL_CLI_USE_NATIVE_BINARY=0 NODE_OPTIONS="--require <caminho>/scripts/vercel-rota.cjs" vercel deploy --prod --scope bora-assessoria --yes
// Antes, testar o IP: curl --resolve api.vercel.com:443:<IP> https://api.vercel.com/v2/user (403 = funcionando).
// Só neste processo: conexões para api.vercel.com vão para VERCEL_API_IP (outro IP da rede da Vercel).
// O TLS segue validando o certificado de api.vercel.com (SNI e checagem usam o nome, não o IP).
const net = require("node:net"); const fs = require("node:fs");
const IP = process.env.VERCEL_API_IP || "64.239.109.1";
const orig = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const isArr = Array.isArray(args[0]);
  const o = isArr ? args[0][0] : args[0];
  if (o && typeof o === "object" && o.host === "api.vercel.com") {
    const routed = { ...o, host: IP, lookup: undefined };
    if (isArr) args[0][0] = routed; else args[0] = routed; // o array interno do Node carrega uma marca; é mantido.
    if (process.env.NET_LOG) this.once("connect", () => { try { fs.appendFileSync(process.env.NET_LOG, `conectado a ${this.remoteAddress}\n`); } catch {} });
  }
  return orig.apply(this, args);
};
