#!/usr/bin/env bash
# startup-script.sh — roda na VM a CADA boot (injetada via metadata pelo
# bake-instance.sh). É idempotente: numa VM já preparada ela só (re)garante o
# systemd unit + timer e segue. Não cria nada cobrado por si só — o custo é a VM
# estar LIGADA.
#
# O que faz:
#   0. Instala + HABILITA o idle-watchdog (`simujoules-watchdog.timer`, dispara
#      a cada 1 min) ANTES de qualquer coisa que dependa de rede — backstop de
#      custo mesmo se apt-get/Caddy/rustup+build falhar nos passos seguintes.
#   1. Instala dependências de build + Rust (ou baixa um binário pré-compilado
#      se a metadata tiver `backend-binary-url` E `backend-binary-sha256`).
#   2. Compila/instala o backend simujoules em /opt/simujoules/simujoules-backend.
#   3. Escreve o systemd unit `simujoules-backend.service` (backend em
#      0.0.0.0:VM_PORT com --max-mem-gb dimensionado pra n2-standard-128) e o
#      Caddy (TLS/auth/CORS) do passo 3b.
#   4. Habilita + inicia o backend e o Caddy (o watchdog já foi habilitado no
#      passo 0).
#
# Regras de segurança (auditoria de 12/2026):
#   • Os tokens vêm do Secret Manager, com a identidade da VM, e só tocam a
#     memória (/run, modo 0600). Nada de token em metadata, unit ou disco.
#   • Tudo que é baixado e executado é conferido por um hash fixado AQUI.
#   • Backend e Caddy rodam cada um com o seu usuário sem privilégio; o backend
#     só fala com o próprio localhost. Só o watchdog é root (ele desliga a VM).

set -euo pipefail
exec > >(tee -a /var/log/simujoules-startup.log) 2>&1
echo "== simujoules startup-script :: $(date -u +%FT%TZ) =="

# --- Metadata da instância ---------------------------------------------------
# A porta e a URL opcional do binário vêm do --metadata do bake-instance.sh.
META_URL="http://metadata.google.internal/computeMetadata/v1/instance/attributes"
metadata() {
  curl -fsS -H "Metadata-Flavor: Google" "${META_URL}/$1" 2>/dev/null || true
}
VM_PORT="$(metadata vm-port)"; VM_PORT="${VM_PORT:-8077}"
BACKEND_BINARY_URL="$(metadata backend-binary-url)"
BACKEND_BINARY_SHA256="$(metadata backend-binary-sha256)"
MAX_MEM_GB_META="$(metadata max-mem-gb)"
# Plano de dados (Caddy/TLS): hostname estável e origem do app pra CORS.
DATA_HOST="$(metadata data-host)"; DATA_HOST="${DATA_HOST:-compute.simujaules.pedalhidrografi.co}"
DATA_PORT="$(metadata data-port)"; DATA_PORT="${DATA_PORT:-443}"
APP_ORIGIN="$(metadata app-origin)"; APP_ORIGIN="${APP_ORIGIN:-https://simujaules.pedalhidrografi.co}"

# Versões e hashes fixados. Pra atualizar: troque a versão E o hash (go.dev/dl e
# static.rust-lang.org/rustup/archive/<versão>/…/rustup-init.sha256).
GO_VERSION="1.27.5"
GO_SHA256="174b28eaedab04ef98bf14ee72d24122d14f66fcde618c76028b61d9f88fff91"
RUSTUP_VERSION="1.29.0"
RUSTUP_SHA256="4acc9acc76d5079515b46346a485974457b5a79893cfb01112423c89aeb5aa10"
CADDY_VERSION="v2.11.9"
CADDY_CLOUDFLARE_VERSION="v0.2.4"

# fetch_verified URL SHA256 DESTINO — o destino só existe se o hash bateu.
fetch_verified() {
  local tmp="$3.part"
  rm -f "$tmp"
  if curl --proto '=https' --tlsv1.2 -fsSL --retry 3 -o "$tmp" "$1" \
      && printf '%s  %s\n' "$2" "$tmp" | sha256sum -c --quiet -; then
    mv "$tmp" "$3"
    return 0
  fi
  rm -f "$tmp"
  echo "ERRO: $1 não baixou ou não bate com o sha256 fixado" >&2
  return 1
}

# Configuração do watchdog (default: desliga após 15 min ociosa).
IDLE_MAX_S="${IDLE_MAX_S:-900}"

INSTALL_DIR="/opt/simujoules"
BIN_PATH="${INSTALL_DIR}/simujoules-backend"
SRC_DIR="${INSTALL_DIR}/src"
mkdir -p "$INSTALL_DIR"

# --- 0) Idle-watchdog como timer systemd (INSTALADO/HABILITADO PRIMEIRO) -----
# Backstop de custo: precisa estar rodando ANTES de qualquer etapa dependente de
# rede (apt-get, download do Caddy, ou — no caminho sem binário pré-compilado —
# rustup + git clone + cargo build, ~10 min) poder falhar e abortar o script
# (set -e, topo do arquivo). Se o watchdog só fosse habilitado no fim (depois de
# tudo isso), uma falha transiente de rede deixaria a VM RODANDO pra sempre, sem
# nenhum teto de custo (o orquestrador não tem sweeper pra instâncias RUNNING;
# /cloud/reap só mexe em STOPPED). O watchdog só precisa de bash/curl/python3
# (presentes em qualquer imagem debian-12 do GCE) e já trata /health
# indisponível como "ocupado" — instalar cedo é seguro. MAX_UPTIME_S é o teto
# rígido de tempo ligado (substitui o HARD_CAP_S do antigo orquestrador local).
# Escrito INLINE (não copiado do fonte): no caminho do binário pré-compilado o
# repo NÃO é clonado, então depender de ${SRC_DIR}/vm/idle-watchdog.sh deixaria a
# VM SEM o backstop de custo. Mantém paridade com vm/idle-watchdog.sh (que é a
# cópia canônica/documentada, usada fora deste fluxo).
WATCHDOG_PATH="${INSTALL_DIR}/idle-watchdog.sh"
cat > "$WATCHDOG_PATH" <<'WATCHDOG'
#!/usr/bin/env bash
# Backstop de custo DENTRO da VM (timer systemd, ~1/min). Desliga a VM (→ STOP,
# por causa do --instance-termination-action=STOP) se: (a) ociosa demais
# (idle_seconds do /health do backend > IDLE_MAX_S) OU (b) ligada além do teto
# rígido (uptime > MAX_UPTIME_S). Cópia em paridade com vm/idle-watchdog.sh.
set -euo pipefail
VM_PORT="${VM_PORT:-8077}"
IDLE_MAX_S="${IDLE_MAX_S:-900}"
MAX_UPTIME_S="${MAX_UPTIME_S:-7200}"
HEALTH_URL="http://127.0.0.1:${VM_PORT}/health"

# (b) Teto rígido de uptime: para a VM mesmo que pareça "ocupada", limitando o
# pior caso de custo (ex.: um compute travado que nunca fica ocioso).
uptime_s="$(cut -d. -f1 /proc/uptime 2>/dev/null || echo 0)"
if [[ "$uptime_s" =~ ^[0-9]+$ ]] && (( uptime_s > MAX_UPTIME_S )); then
  echo "watchdog: uptime ${uptime_s}s > ${MAX_UPTIME_S}s (teto) — DESLIGANDO."
  shutdown -h now
  exit 0
fi

# (a) Ociosidade: falha do curl == "não ocioso" (backend ainda subindo).
if ! body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null)"; then
  echo "watchdog: /health indisponível — backend não pronto; tratando como ocupado."
  exit 0
fi
idle=""
if command -v python3 >/dev/null 2>&1; then
  idle="$(printf '%s' "$body" | python3 -c \
    'import sys,json; print(int(json.load(sys.stdin).get("idle_seconds", -1)))' \
    2>/dev/null || true)"
fi
if [[ -z "$idle" || ! "$idle" =~ ^[0-9]+$ ]]; then
  echo "watchdog: não consegui ler idle_seconds (corpo: $body) — tratando como ocupado."
  exit 0
fi
echo "watchdog: idle_seconds=${idle} (limite=${IDLE_MAX_S}s), uptime=${uptime_s}s"
if (( idle > IDLE_MAX_S )); then
  echo "watchdog: VM ociosa há ${idle}s (> ${IDLE_MAX_S}s) — DESLIGANDO (→ STOP)."
  shutdown -h now
fi
WATCHDOG

# Teto rígido de uptime (s) — default 2 h. Configurável via metadata.
MAX_UPTIME_S="$(metadata max-uptime-s)"; MAX_UPTIME_S="${MAX_UPTIME_S:-7200}"

if [[ -f "$WATCHDOG_PATH" ]]; then
  chmod +x "$WATCHDOG_PATH"
  echo "-- escrevendo simujoules-watchdog.service + .timer (a cada 1 min) --"
  cat > /etc/systemd/system/simujoules-watchdog.service <<UNIT
[Unit]
Description=Simujoules idle watchdog (desliga a VM se ociosa ou no teto de uptime)

[Service]
Type=oneshot
# VM_PORT, IDLE_MAX_S e MAX_UPTIME_S vêm do ambiente; o watchdog desliga via
# shutdown -h now (com instance-termination-action=STOP, isso PARA — backstop).
Environment=VM_PORT=${VM_PORT}
Environment=IDLE_MAX_S=${IDLE_MAX_S}
Environment=MAX_UPTIME_S=${MAX_UPTIME_S}
ExecStart=${WATCHDOG_PATH}
UNIT

  cat > /etc/systemd/system/simujoules-watchdog.timer <<'UNIT'
[Unit]
Description=Dispara o idle-watchdog do Simujoules periodicamente

[Timer]
# Primeira checagem 2 min após o boot (dá tempo do backend subir), depois a
# cada 1 min. AccuracySec baixo pra não atrasar o desligamento.
OnBootSec=2min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT

  echo "-- habilitando o watchdog AGORA (backstop de custo antes de qualquer etapa de rede) --"
  systemctl daemon-reload
  systemctl enable --now simujoules-watchdog.timer
fi

# --- 1) Dependências ---------------------------------------------------------
echo "-- instalando dependências de sistema --"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  curl ca-certificates git build-essential pkg-config python3

# --- 1b) Tokens do Secret Manager --------------------------------------------
# secret NOME → o valor da versão mais nova. Tudo dentro do python: o token de
# acesso não aparece em argumento de processo, e nada disto vai pro log.
secret() {
  python3 - "$1" <<'PY'
import base64, json, sys, time, urllib.request
MD = "http://metadata.google.internal/computeMetadata/v1/"
def get(url, headers):
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=10) as r:
        return r.read().decode()
for attempt in range(5):
    try:
        md = {"Metadata-Flavor": "Google"}
        project = get(MD + "project/project-id", md)
        token = json.loads(get(MD + "instance/service-accounts/default/token", md))["access_token"]
        body = get(f"https://secretmanager.googleapis.com/v1/projects/{project}/secrets/"
                   f"{sys.argv[1]}/versions/latest:access", {"Authorization": f"Bearer {token}"})
        print(base64.b64decode(json.loads(body)["payload"]["data"]).decode().strip())
        sys.exit(0)
    except Exception as e:
        print(f"segredo {sys.argv[1]}: tentativa {attempt + 1}: {e}", file=sys.stderr)
        time.sleep(2 ** attempt)
sys.exit(1)
PY
}
# token CHAVE → o valor: do segredo que a metadata nomeia ou, numa VM criada
# antes da mudança, do valor que ainda está na metadata dela.
token() {
  local name old
  name="$(metadata "$1-secret")"
  if [[ -n "$name" ]]; then secret "$name" || true; return 0; fi
  old="$(metadata "$1")"
  [[ -z "$old" ]] || echo "AVISO: $1 veio da METADATA (VM antiga). Apague esta VM, deixe o app recriar e troque o token." >&2
  printf '%s' "$old"
}
CLOUD_AUTH_TOKEN="$(token auth-token)"
CF_API_TOKEN="$(token cf-api-token)"
# Um valor de EnvironmentFile entre aspas: escapa o que o systemd interpreta.
env_line() { printf '%s="%s"\n' "$1" "$(printf '%s' "$2" | sed 's/[\\"$`]/\\&/g')"; }
CADDY_ENV="/run/simujoules/caddy.env"      # memória: some quando a VM desliga
install -d -m 0700 /run/simujoules
( umask 077
  { env_line CF_API_TOKEN "$CF_API_TOKEN"; env_line CLOUD_AUTH_TOKEN "$CLOUD_AUTH_TOKEN"; } > "$CADDY_ENV" )

# --- 2) Obter o binário ------------------------------------------------------
# FAIL-OPEN: um BACKEND_BINARY_URL ausente/errado/404 NÃO deve abortar o script
# (estamos sob `set -e`, e o passo de build a seguir ainda é uma via legítima,
# só mais lenta). Se abortasse aqui, Caddy e o backend nunca seriam configurados
# e a VM nunca ficaria saudável, independente do timeout do cliente.
DOWNLOADED_BINARY=0
if [[ -n "$BACKEND_BINARY_URL" && -z "$BACKEND_BINARY_SHA256" ]]; then
  echo "AVISO: backend-binary-url sem backend-binary-sha256 — não executo um binário que não dá pra conferir." >&2
elif [[ -n "$BACKEND_BINARY_URL" ]]; then
  # Caminho rápido: binário pré-compilado (evita instalar a toolchain Rust).
  echo "-- baixando binário pré-compilado de: $BACKEND_BINARY_URL --"
  if fetch_verified "$BACKEND_BINARY_URL" "$BACKEND_BINARY_SHA256" "$BIN_PATH"; then
    chmod 0755 "$BIN_PATH"
    DOWNLOADED_BINARY=1
  else
    echo "AVISO: seguindo com o binário em cache ou com o build do fonte." >&2
  fi
fi

if [[ "$DOWNLOADED_BINARY" -eq 1 ]]; then
  : # binário pré-compilado já baixado e pronto acima.
elif [[ -x "$BIN_PATH" ]]; then
  # Cache do disco de boot: o binário persiste entre stop/start, então só o
  # PRIMEIRO boot compila. Sem este atalho, cada start recompilaria (~10 min) e
  # estouraria o HEALTH_WAIT_S do orquestrador a CADA run — a nuvem nunca subiria.
  echo "-- binário já compilado ($BIN_PATH) — pulando clone+build --"
else
  # Caminho do build: instala Rust e compila o backend a partir do fonte.
  # O fonte é clonado do repo público; ajuste SIMU_REPO/SIMU_REF se precisar.
  SIMU_REPO="${SIMU_REPO:-https://github.com/pedalhidro/simujaules.git}"
  SIMU_REF="${SIMU_REF:-main}"
  # Instala o Rust LIMPO. Um rustup-init interrompido de um build anterior deixa
  # o proxy `cargo` em /root/.cargo/bin SEM toolchain default — aí um guard tipo
  # `command -v cargo` pula a instalação e o build morre com "could not choose a
  # version of cargo ... no default is configured" (ou, ao reinstalar por cima,
  # "detected conflict: bin/cargo"). Como o branch de build só roda UMA vez (depois
  # o binário fica em cache no disco via o elif lá em cima), apagar e reinstalar do
  # zero é barato e à prova de corrupção. --default-toolchain stable garante um
  # toolchain instalado E setado como default.
  echo "-- instalando Rust (rustup, limpo) --"
  rm -rf /root/.rustup /root/.cargo
  fetch_verified \
    "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/x86_64-unknown-linux-gnu/rustup-init" \
    "$RUSTUP_SHA256" "${INSTALL_DIR}/rustup-init"
  chmod 0755 "${INSTALL_DIR}/rustup-init"
  "${INSTALL_DIR}/rustup-init" -y --profile minimal --default-toolchain stable
  export PATH="/root/.cargo/bin:${PATH}"

  echo "-- clonando fonte ($SIMU_REPO @ $SIMU_REF) --"
  rm -rf "$SRC_DIR"
  git clone --depth 1 --branch "$SIMU_REF" "$SIMU_REPO" "$SRC_DIR"

  echo "-- compilando (cargo build --release) --"
  ( cd "${SRC_DIR}/backend" && cargo build --release --locked )
  cp "${SRC_DIR}/backend/target/release/simujoules-backend" "$BIN_PATH"
  chmod +x "$BIN_PATH"
fi

# --- 3) Dimensionar --max-mem-gb e escrever o systemd unit -------------------
# Matemática do orçamento de memória (round mode é o pior caso):
#   per_slice = 2·Scratch + Acc + include = 2·(17·N) + 20·N + 1·N = 55·N bytes,
#   onde N = nº de células do DEM (ver density_mem_budget_bytes / compute_density
#   em backend/src/main.rs). O nº de slices concorrentes é
#     n_slices = min(refs, cores, orçamento / per_slice).
#   density_mem_budget_bytes() usa orçamento_efetivo = max_mem_gb · 1e9 · 0.8.
#
#   A n2-standard-128 tem 128 vCPUs e 512 GB de RAM. Pra dar cores-many (128)
#   slices num DEM grande sem OOM, reservamos ~50 GB pro corpo da requisição +
#   cópias do DEM + buffers de saída e damos o resto ao orçamento:
#     --max-mem-gb 460  →  orçamento_efetivo = 460·0.8e9 = 368e9 bytes.
#   Aí cabem 128 slices enquanto  N ≤ 368e9 / (55·128) ≈ 52 M células
#   (~7200×7200) — confortável pros DEMs do app. DEMs maiores rodam menos
#   slices (mais refs em série por slice): a saída é a MESMA, só o tempo cresce.
# Precedência: metadata `max-mem-gb` (do bake-instance.sh) > default 460. Não há
# MAX_MEM_GB no ambiente da VM; o valor chega só via metadata.
MAX_MEM_GB="${MAX_MEM_GB_META:-460}"

echo "-- escrevendo systemd unit simujoules-backend.service (porta $VM_PORT, --max-mem-gb $MAX_MEM_GB) --"
cat > /etc/systemd/system/simujoules-backend.service <<UNIT
[Unit]
Description=Simujoules native compute backend
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
# Bind em 127.0.0.1: o backend NÃO é mais exposto direto. O Caddy (porta 443,
# TLS + token + CORS) é a única porta pública e faz proxy pra cá. O firewall só
# libera a 443 pro /32 do navegador. Defesa em profundidade: mesmo com firewall
# mal configurado, o backend não escuta externamente.
ExecStart=${BIN_PATH} 127.0.0.1:${VM_PORT} --max-mem-gb ${MAX_MEM_GB}
Restart=on-failure
RestartSec=2
# Lê grades enviadas pelo navegador: se um dia uma delas o dominar, ele é um
# usuário descartável que só fala com o localhost — inclusive sem o servidor de
# metadata, de onde sairia a identidade da VM.
DynamicUser=yes
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
IPAddressDeny=any
IPAddressAllow=localhost

[Install]
WantedBy=multi-user.target
UNIT

# --- 3b) Caddy: TLS (DNS-01) + auth (token) + CORS pro plano de dados --------
# O navegador (página HTTPS) não pode falar com http://IP:8077 (conteúdo misto),
# então o Caddy termina TLS em https://DATA_HOST e faz proxy pro backend local.
# Ele exige o Bearer token (mesmo do app) e injeta os headers de CORS pra origem
# do app; o preflight OPTIONS passa SEM token. O cert é emitido por DNS-01 via
# Cloudflare (não precisa de porta 80 aberta) e fica em cache no disco (sobrevive
# stop/start — não re-emite a cada boot, evitando rate-limit do Let's Encrypt).
# O nome leva as versões: atualizar aqui recompila, e um caddy de antes (baixado
# sem conferência) nunca é reaproveitado.
CADDY_BIN="${INSTALL_DIR}/caddy-${CADDY_VERSION}-cloudflare-${CADDY_CLOUDFLARE_VERSION}"
if [[ ! -x "$CADDY_BIN" ]]; then
  # A stable padrão não traz o módulo DNS da Cloudflare, e o build sob medida do
  # caddyserver.com não publica hash. Compila daqui: o Go é conferido pelo sha256
  # acima, e cada módulo, pelo registro público de hashes (sum.golang.org).
  # Só no 1º boot (~2 min); depois fica em cache no disco, como o backend.
  echo "-- compilando Caddy ${CADDY_VERSION} (com caddy-dns/cloudflare ${CADDY_CLOUDFLARE_VERSION}) --"
  BUILD="${INSTALL_DIR}/caddy-build"
  rm -rf "$BUILD"
  mkdir -p "$BUILD/src"
  fetch_verified "https://go.dev/dl/go${GO_VERSION}.linux-amd64.tar.gz" "$GO_SHA256" "$BUILD/go.tgz"
  tar -xzf "$BUILD/go.tgz" -C "$BUILD"
  cat > "$BUILD/src/main.go" <<'GO'
package main

import (
	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	_ "github.com/caddy-dns/cloudflare"
	_ "github.com/caddyserver/caddy/v2/modules/standard"
)

func main() { caddycmd.Main() }
GO
  (
    cd "$BUILD/src"
    export GOROOT="$BUILD/go" GOPATH="$BUILD/gopath" GOCACHE="$BUILD/gocache" HOME="$BUILD"
    export GOTOOLCHAIN=local CGO_ENABLED=0 GOFLAGS=-mod=mod
    export GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org
    "$GOROOT/bin/go" mod init simujaules/caddy
    "$GOROOT/bin/go" get "github.com/caddyserver/caddy/v2@${CADDY_VERSION}" \
      "github.com/caddy-dns/cloudflare@${CADDY_CLOUDFLARE_VERSION}"
    "$GOROOT/bin/go" build -trimpath -ldflags="-s -w" -o "$BUILD/caddy" .
  )
  install -m 0755 "$BUILD/caddy" "$CADDY_BIN"
  rm -rf "$BUILD"
fi

echo "-- escrevendo /etc/caddy/Caddyfile ($DATA_HOST → 127.0.0.1:$VM_PORT) --"
mkdir -p /etc/caddy
if [[ -z "$CLOUD_AUTH_TOKEN" ]]; then
  # Fail-closed: sem token de auth configurado, o plano de dados não deve servir
  # NADA — não dá pra confiar num matcher Caddy comparando "Bearer " (token
  # vazio) contra o header (trivia de parsing OWS). Mantém o wrapper de TLS
  # (o cert continua sendo emitido normalmente por DNS-01, sem retry-storm no
  # Let's Encrypt), mas o corpo interno vira um 401 incondicional — nem o
  # preflight OPTIONS passa (não há nada legítimo a proteger atrás dele).
  echo "AVISO: sem token de auth (Secret Manager inacessível?) — plano de dados NEGADO (fail-closed, 401 incondicional)." >&2
  cat > /etc/caddy/Caddyfile <<'CADDY'
{
	email admin@pedalhidrografi.co
	admin off
}

__DATA_HOST__:__DATA_PORT__ {
	tls {
		dns cloudflare {env.CF_API_TOKEN}
	}

	# CLOUD_AUTH_TOKEN vazio: sem token pra proteger nada, então negamos tudo.
	respond "unauthorized" 401
}
CADDY
else
  # Heredoc QUOTED: nada de expansão do shell — os {env.*} ficam literais pro
  # Caddy resolver em runtime. Os placeholders __X__ são trocados por sed depois.
  cat > /etc/caddy/Caddyfile <<'CADDY'
{
	email admin@pedalhidrografi.co
	admin off
}

__DATA_HOST__:__DATA_PORT__ {
	tls {
		dns cloudflare {env.CF_API_TOKEN}
	}

	# CORS por ALLOWLIST: a origem do app em produção (__APP_ORIGIN__) MAIS
	# localhost/127.0.0.1 em qualquer porta — desenvolvimento local contra a
	# mesma VM é fluxo esperado. O header ecoa a Origin da requisição (só
	# quando ela casa com a allowlist); fora dela não há header CORS e o
	# navegador bloqueia. A auth por token continua valendo pra TODAS as
	# origens — o CORS aqui é só a camada navegador.
	@allowedOrigin header_regexp Origin ^(__APP_ORIGIN_RE__|http://localhost(:[0-9]+)?|http://127\.0\.0\.1(:[0-9]+)?)$

	# Preflight CORS: responde OPTIONS sem exigir token (o navegador não manda
	# Authorization no preflight).
	@preflight method OPTIONS
	handle @preflight {
		header @allowedOrigin Access-Control-Allow-Origin "{http.request.header.Origin}"
		header Access-Control-Allow-Methods "GET, POST, OPTIONS"
		header Access-Control-Allow-Headers "Authorization, Content-Type, X-Simu-Gzip"
		header Access-Control-Max-Age "3600"
		respond 204
	}

	# Auth: tudo que não for preflight precisa do Bearer token exato.
	@unauth not header Authorization "Bearer {env.CLOUD_AUTH_TOKEN}"
	handle @unauth {
		respond "unauthorized" 401
	}

	# Autorizado: injeta CORS (se a origem está na allowlist) e faz proxy pro
	# backend local. Remove o Access-Control-Allow-Origin "*" do backend pra
	# não duplicar (dois valores quebram o CORS no navegador).
	handle {
		header @allowedOrigin Access-Control-Allow-Origin "{http.request.header.Origin}"
		header Vary Origin
		reverse_proxy 127.0.0.1:__VM_PORT__ {
			header_down -Access-Control-Allow-Origin
			header_down -Access-Control-Allow-Methods
			header_down -Access-Control-Allow-Headers
		}
	}
}
CADDY
fi
# __APP_ORIGIN_RE__ entra dentro de um regex do Caddy: escapa os metacaracteres
# do valor (na prática só os pontos do hostname) e depois re-escapa as barras
# invertidas pro replacement do sed (senão o sed as consome).
APP_ORIGIN_RE=$(printf '%s' "$APP_ORIGIN" | sed 's/[.[\*^$()+?{}|]/\\&/g' | sed 's/\\/\\\\/g')
sed -i \
  -e "s|__DATA_HOST__|${DATA_HOST}|g" \
  -e "s|__DATA_PORT__|${DATA_PORT}|g" \
  -e "s|__APP_ORIGIN_RE__|${APP_ORIGIN_RE}|g" \
  -e "s|__APP_ORIGIN__|${APP_ORIGIN}|g" \
  -e "s|__VM_PORT__|${VM_PORT}|g" \
  /etc/caddy/Caddyfile

echo "-- escrevendo caddy.service (tokens em ${CADDY_ENV}; certs em /var/lib/caddy) --"
id caddy >/dev/null 2>&1 \
  || useradd --system --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
install -d -m 0700 /var/lib/caddy
chown -R caddy: /var/lib/caddy        # certs de quando o Caddy rodava como root
cat > /etc/systemd/system/caddy.service <<UNIT
[Unit]
Description=Caddy TLS/auth/CORS para o plano de dados do Simujaules
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
# O token DNS da Cloudflare (DNS-01) e o de auth do plano de dados (o @unauth
# compara com ele). Quem lê o arquivo é o systemd, como root.
EnvironmentFile=${CADDY_ENV}
# Cert/estado no disco (persiste entre stop/start → não re-emite o cert).
Environment=XDG_DATA_HOME=/var/lib/caddy
Environment=XDG_CONFIG_HOME=/var/lib/caddy
ExecStart=${CADDY_BIN} run --config /etc/caddy/Caddyfile --adapter caddyfile
Restart=on-failure
RestartSec=2
LimitNOFILE=1048576
User=caddy
Group=caddy
# A única coisa de root que ele precisa: abrir a porta 443.
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/caddy
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
UNIT

# --- 4) Habilitar + iniciar (watchdog já habilitado no passo 0) --------------
echo "-- habilitando e iniciando serviços --"
systemctl daemon-reload
# enable + RESTART (não `enable --now`): num REBOOT o systemd já subiu as
# units habilitadas com a config antiga do disco ANTES deste script rodar —
# `enable --now` seria no-op numa unit ativa e a Caddyfile/unit recém-escritas
# nunca carregariam (visto na prática: allowlist de CORS ignorada até restart).
# O Caddy NÃO fica habilitado: no boot o arquivo dos tokens (em /run) ainda não
# existe, e ele falharia até este script rodar. Quem o inicia é sempre este script.
systemctl disable caddy.service 2>/dev/null || true
rm -f /etc/systemd/system/multi-user.target.wants/caddy.service
systemctl enable simujoules-backend.service
systemctl restart simujoules-backend.service caddy.service

echo "== startup-script concluída :: backend 127.0.0.1:${VM_PORT}, Caddy ${DATA_HOST}:${DATA_PORT} =="
