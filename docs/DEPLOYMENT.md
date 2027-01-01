# Deployment & LAN Operations Guide

This guide covers production Docker deployment and day-to-day operations for the **WPTC-SC Quiz Portal** on a college LAN.

For a full step-by-step **Ubuntu Server 26.04 LTS** walkthrough (Docker installation, HTTP/HTTPS modes, firewall, troubleshooting), see [UBUNTU_26_04_DOCKER_LAN.md](UBUNTU_26_04_DOCKER_LAN.md).

For **public HTTPS access without port forwarding**, see [TAILSCALE_FUNNEL.md](TAILSCALE_FUNNEL.md) (permanent free `*.ts.net` URL) or [CLOUDFLARE_TUNNEL.md](CLOUDFLARE_TUNNEL.md) (Cloudflare Tunnel in Docker).

---

## 1. Prerequisites

- Docker Engine + Docker Compose v2 (tested on Ubuntu 26.04.1 LTS, Docker `29.10.2`, Compose `v5.8.1`)
- A static LAN IP / DHCP reservation (e.g., `10.197.3.32`) or internal DNS entry (e.g., `quiz.wptc.local`)
- Strong URL-safe **hex** secrets in `.env` (never commit `.env` or TLS private keys)

```bash
cp .env.example .env
openssl rand -hex 24   # use for POSTGRES_PASSWORD (avoid base64 — '/' and '+' break DATABASE_URL)
openssl rand -hex 32   # use for SESSION_SECRET
chmod 600 .env
```

Make sure the backup script is executable on the host (it is bind-mounted read-only into the `backup` container):

```bash
chmod +x scripts/backup.sh
```

> **Security & build hygiene:** `.dockerignore` excludes `.env`, `docker/nginx/certs/`, `.git/`, `backups/`, and `*.pptx` so secrets and presentation files are never copied into Docker image layers. `Dockerfile` passes a build-time placeholder `DATABASE_URL` to `pnpm db:generate` and `pnpm build` (and to `pnpm db:generate` in `worker`); runtime connections always use `.env` via `docker-compose.yml`.

---

## 2. Choose HTTP (Local LAN) or HTTPS (Recommended for Production)

`src/lib/auth/session.ts` automatically toggles the `Secure` cookie flag from `X-Forwarded-Proto` (with `APP_URL` as fallback), and `src/lib/auth/csrf.ts` verifies same-origin requests against `Host` / `APP_URL`.

### Option A — HTTP Only (Current Default in `docker/nginx/default.conf`)

Use this on an isolated local LAN when you do not want browser self-signed certificate warnings:

- Set `APP_URL=http://<SERVER_IP>` in `.env` (example: `APP_URL=http://10.197.3.32`).
- `docker/nginx/default.conf` serves port `80` directly with `X-Forwarded-Proto $forwarded_proto` (preserving incoming `https` from reverse proxies/tunnels like Cloudflare Tunnel, falling back to `$scheme` on plain HTTP LAN; no `301` redirect to HTTPS, no `Strict-Transport-Security` header).
- Keep `TRUST_PROXY="true"` on the `app` container (already configured in `docker-compose.yml`). Never set `TRUST_PROXY="true"` if Node is exposed directly without nginx.
- Open `http://<SERVER_IP>/login` (e.g., `http://10.197.3.32/login`).

> **Switching from HTTPS back to HTTP?** Browsers cache `Strict-Transport-Security` (HSTS) for up to 1 year and will silently rewrite `http://` to `https://` (`ERR_CONNECTION_REFUSED` when port `443` is closed). Clear it once per browser:
> - **Chrome / Edge / Brave:** `chrome://net-internals/#hsts` → **Delete domain security policies** → enter `<SERVER_IP>` → **Delete**
> - **Firefox:** History (`Ctrl+Shift+H`) → right-click the site → **Forget About This Site**

### Option B — HTTPS with TLS Certificates

1. Generate a certificate with a **Subject Alternative Name (SAN)** matching your LAN IP or DNS name (or use a local Root CA / `mkcert` trusted on lab PCs).
2. Save the exact filenames expected by nginx inside `docker/nginx/certs/` (gitignored):
   - `docker/nginx/certs/server.crt`
   - `docker/nginx/certs/server.key`

```bash
mkdir -p docker/nginx/certs
SERVER_IP="10.197.3.32"

openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout docker/nginx/certs/server.key \
  -out docker/nginx/certs/server.crt \
  -subj "/C=ET/ST=Central Ethiopia/L=Wolkite/O=WPTC-SC/CN=${SERVER_IP}" \
  -addext "subjectAltName=IP:${SERVER_IP},DNS:localhost"
```

3. Set `APP_URL=https://<SERVER_IP>` (or `https://quiz.wptc.local`) in `.env`.
4. Configure `docker/nginx/default.conf` with a port `80` → `443` redirect and `443 ssl` block referencing `/etc/nginx/certs/server.crt` and `/etc/nginx/certs/server.key` (see [UBUNTU_26_04_DOCKER_LAN.md](UBUNTU_26_04_DOCKER_LAN.md#option-b--https-mode-with-self-signed-or-local-ca-certificate)).
5. If using a local Root CA, install it into the Trusted Root Certification Authorities store on lab PCs so browsers accept HTTPS without warnings.

---

## 3. Build, Start & Initialize the Database

```bash
docker compose up -d --build
docker compose ps
```

Wait until `postgres` shows `healthy`, then run Prisma commands against **`worker`** (not `app` — the `app` runner image only contains Next.js standalone output, whereas `worker` includes `prisma`, `tsx`, `prisma.config.ts`, and `scripts/`):

```bash
docker compose exec worker pnpm exec prisma migrate deploy
docker compose exec worker pnpm db:seed
docker compose exec worker pnpm db:create-superadmin
```

*(If your shell session doesn't have the `docker` group reloaded yet, prefix commands with `sudo`.)*

Verify health:

```bash
# HTTP mode
curl -sS http://10.197.3.32/api/v1/health

# HTTPS mode
curl -k -sS https://10.197.3.32/api/v1/health
```

Expected response: `HTTP 200` with `"status":"ok"` and `"database":{"status":"connected",...}`.

---

## 4. Applying Configuration Changes

After editing `.env` or `docker/nginx/default.conf`, recreate `app` and `nginx` so bind-mounted config changes and environment variables take effect (no image rebuild required):

```bash
docker compose up -d --force-recreate app nginx
```

After pulling new code:

```bash
git pull
chmod +x scripts/backup.sh
docker compose up -d --build
docker compose exec worker pnpm exec prisma migrate deploy
```

---

## 5. Backups & Tested Restore Procedure

The `backup` service runs `scripts/backup.sh` nightly at **02:00 `Africa/Addis_Ababa`**, compresses with `gzip -9`, verifies archive integrity via `gzip -t`, and deletes archives older than `BACKUP_RETENTION_DAYS` (`14` by default).

Run a manual backup and list archives:

```bash
docker compose exec backup /usr/local/bin/backup.sh
docker compose exec backup ls -lh /backups
```

Restore from an archive (test periodically on a scratch database first):

```bash
gunzip -c /backups/wpcsc_quiz_YYYYMMDD_HHMMSS.sql.gz | psql "$DATABASE_URL" --set ON_ERROR_STOP=1
```

Or using `scripts/restore.sh` (verifies `gzip -t` before restoring):

```bash
./scripts/restore.sh /path/to/wpcsc_quiz_YYYYMMDD_HHMMSS.sql.gz
```

---

## 6. Security Checklist

- [ ] `.env` permissions set to `600`, using URL-safe hex secrets, and excluded from Git and Docker images (`.dockerignore`).
- [ ] `scripts/backup.sh` is executable (`chmod +x scripts/backup.sh`) on the host.
- [ ] First `SUPERADMIN` created via `docker compose exec worker pnpm db:create-superadmin` with a unique 12+ character password.
- [ ] Self-registration left **off** unless explicitly enabled for a controlled intake window.
- [ ] Firewall (`ufw`) allows only SSH and required web ports (`80/tcp` for HTTP; `80/tcp` + `443/tcp` for HTTPS).
- [ ] If using HTTPS on shared labs/production, `nginx` sets `X-Forwarded-Proto: https`, `X-Forwarded-Host: $host`, and `X-Real-IP: $remote_addr`.
- [ ] Nightly backups verified and copied off-server periodically.
- [ ] Static IP or DHCP reservation configured on the college router so the portal URL never changes unexpectedly.
