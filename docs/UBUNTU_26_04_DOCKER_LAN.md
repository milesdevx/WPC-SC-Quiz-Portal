# WPTC-SC Quiz Portal — Manual Docker Deployment Guide (Ubuntu 26.04 LTS, Local LAN)

This guide deploys the **WPTC-SC Quiz Portal** manually on **Ubuntu 26.04 LTS (`resolute`)** using **Docker Engine + Docker Compose v2**, accessed by clients on the college LAN via the server's static IP address (examples below use **`10.197.3.32`**).

---

## 1. Check the Server IP Address

```bash
ip -4 addr show
```

Look for your active LAN interface (for example, `enp1s0` with `inet 10.197.3.32/24`).
If it is labeled `dynamic`, configure a **static IP** or **DHCP reservation** on your router so students always use the same address.

---

## 2. Install Docker Engine & Docker Compose v2

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y ca-certificates curl gnupg git openssl

# Add Docker's official GPG key and repository
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Allow your user to run docker without sudo (takes effect after logging out and back in)
sudo usermod -aG docker $USER

# Verify installation
docker --version
docker compose version
```

> **Note (zsh / current session):** If `newgrp docker` is unavailable in your shell or you haven't logged out and back in yet, prefix Docker commands with `sudo` (e.g., `sudo docker compose ...`).

---

## 3. Clone the Repository & Prepare Permissions

```bash
git clone https://github.com/milesdevx/WPC-SC-Quiz-Portal.git
cd WPC-SC-Quiz-Portal

# Required: docker-compose.yml mounts scripts/backup.sh read-only (:ro)
chmod +x scripts/backup.sh
```

*(For a system-wide server location, clone into `/opt/wptc-quiz` with `sudo chown -R $USER:$USER /opt/wptc-quiz`. If deploying offline without internet, copy the folder via USB or `scp`.)*

Verify `.dockerignore` is present so `.env`, `docker/nginx/certs/`, `.git/`, and `*.pptx` are excluded from Docker build layers.

---

## 4. Create the `.env` File

Generate **URL-safe hex secrets** (do **not** use `openssl rand -base64` for `POSTGRES_PASSWORD`, because `/`, `+`, and `=` break the `DATABASE_URL` URI in `docker-compose.yml`):

```bash
cp .env.example .env
openssl rand -hex 24   # copy into POSTGRES_PASSWORD
openssl rand -hex 32   # copy into SESSION_SECRET
nano .env
```

Minimum required values (replace `10.197.3.32` with your LAN IP and paste your generated hex secrets):

```env
DATABASE_URL="postgresql://wpcsc:PASTE_HEX_PASSWORD_HERE@localhost:5432/wpcsc_quiz?schema=public"
POSTGRES_DB=wpcsc_quiz
POSTGRES_USER=wpcsc
POSTGRES_PASSWORD=PASTE_HEX_PASSWORD_HERE

APP_URL=http://10.197.3.32
NODE_ENV=production
TRUST_PROXY=true

SESSION_SECRET=PASTE_HEX_SECRET_HERE
SESSION_COOKIE_NAME=wpcsc_session
SESSION_TTL_HOURS=12

UPLOAD_DIR=/app/storage/uploads
MAX_UPLOAD_MB=10

WORKER_AUTO_SUBMIT_INTERVAL_SEC=15
DEFAULT_TIMEZONE=Africa/Addis_Ababa
BACKUP_RETENTION_DAYS=14
```

Lock down permissions and validate the Compose file:

```bash
chmod 600 .env
docker compose config --quiet
```

---

## 5. Choose Web Protocol: HTTP (Local LAN) or HTTPS

### Option A — HTTP Mode (Default, No Certificate Warnings)

The active `docker/nginx/default.conf` serves directly on **port `80` (HTTP)** with:
- No `301` redirect to HTTPS
- No `Strict-Transport-Security` (HSTS) header
- `X-Forwarded-Proto $scheme` (sends `http`, so `src/lib/auth/session.ts` automatically issues non-`Secure` session cookies over HTTP)
- SSE buffering disabled for `/api/v1/quizzes/` live monitoring

Keep `APP_URL=http://10.197.3.32` in `.env` and proceed to Step 6.

### Option B — HTTPS Mode (with Self-Signed or Local CA Certificate)

`docker/nginx/default.conf` expects `/etc/nginx/certs/server.crt` and `/etc/nginx/certs/server.key` (mounted from `./docker/nginx/certs`).

1. Generate certificates with a **Subject Alternative Name (SAN)** matching your LAN IP:

```bash
mkdir -p docker/nginx/certs
SERVER_IP="10.197.3.32"

openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout docker/nginx/certs/server.key \
  -out docker/nginx/certs/server.crt \
  -subj "/C=ET/ST=Central Ethiopia/L=Wolkite/O=WPTC-SC/CN=${SERVER_IP}" \
  -addext "subjectAltName=IP:${SERVER_IP},DNS:localhost"
```

2. Set `APP_URL=https://10.197.3.32` in `.env`.
3. Update `docker/nginx/default.conf` to redirect port `80` → `443` and terminate TLS using `/etc/nginx/certs/server.crt` and `/etc/nginx/certs/server.key`:

```nginx
upstream nextjs_upstream {
    server app:3000;
    keepalive 64;
}

server {
    listen 80;
    server_name _;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name _;

    ssl_certificate /etc/nginx/certs/server.crt;
    ssl_certificate_key /etc/nginx/certs/server.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;

    client_max_body_size 12m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Server-Sent Events (live monitor) and quizzes API — no trailing slash
    location /api/v1/quizzes {
        proxy_pass http://nextjs_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://nextjs_upstream;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

---

## 6. Configure Firewall (UFW)

Check UFW status first; if active, allow SSH and your web port(s):

```bash
sudo ufw status
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
# Only if using HTTPS (Option B):
sudo ufw allow 443/tcp
```

---

## 7. Build and Start All Containers

```bash
sudo docker compose up -d --build
sudo docker compose ps
```

Wait until `postgres` shows **`healthy`**.

> **Build note (`Dockerfile`):** Both `pnpm db:generate` and `pnpm build` (in `builder`) and `pnpm db:generate` (in `worker`) receive a build-time placeholder `DATABASE_URL` inline because Prisma 7 (`prisma.config.ts`) and Next.js route collection (`src/lib/db.ts`) require `DATABASE_URL` to be defined at build time. No database connection is opened during build, and the real `DATABASE_URL` is injected at runtime by `docker-compose.yml`.

Check logs if needed (`Ctrl+C` to exit):

```bash
sudo docker compose logs -f app
```

---

## 8. Run Database Migrations, Seed & Create `SUPERADMIN`

> **Important:** Run these against **`worker`**, **not** `app`.
> The `app` (`runner`) image only copies `.next/standalone`, `public`, `.next/static`, and `prisma/` — it does not contain `prisma` CLI, `tsx`, `prisma.config.ts`, or `scripts/create-superadmin.ts`. The `worker` container has all of them plus `DATABASE_URL`.

```bash
# 1. Apply Prisma migrations
sudo docker compose exec worker pnpm exec prisma migrate deploy

# 2. Seed initial divisions, campuses, Diploma departments, settings, and term (first install only)
sudo docker compose exec worker pnpm db:seed

# 3. Create the first SUPERADMIN account (interactive)
sudo docker compose exec worker pnpm db:create-superadmin
```

---

## 9. Verify & Open the Portal

Verify from the terminal:

```bash
# HTTP mode (Option A)
curl -sS http://10.197.3.32/api/v1/health
curl -sS -o /dev/null -w "GET /login -> HTTP %{http_code}\n" http://10.197.3.32/login

# HTTPS mode (Option B)
curl -k -sS https://10.197.3.32/api/v1/health
```

Expected health response: `HTTP 200` with `"status":"ok"` and `"database":{"status":"connected",...}`.

Open in any browser on the LAN:
- **HTTP mode:** **`http://10.197.3.32/login`**
- **HTTPS mode:** **`https://10.197.3.32/login`** (accept the self-signed certificate once via **Advanced → Proceed**)

---

## 10. Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `ERR_CONNECTION_REFUSED` when opening `http://<SERVER_IP>/` after switching from HTTPS to HTTP | Browser cached HSTS (`max-age=31536000`) and silently upgrades `http://` to `https://` while port `443` is closed. Clear it:<br>• **Chrome / Edge / Brave:** `chrome://net-internals/#hsts` → **Delete domain security policies** → enter `10.197.3.32` → **Delete** (also check `chrome://settings/security` → **Always use secure connections**).<br>• **Firefox:** History (`Ctrl+Shift+H`) → right-click the entry → **Forget About This Site**.<br>• Quick test: open `http://127.0.0.1/login` on the server or try an Incognito window. |
| `Error: DATABASE_URL is not configured` during `docker compose build` | Ensure `DATABASE_URL` placeholder is passed to **both** `pnpm db:generate` and `pnpm build` in `Dockerfile` (already fixed in this repo). |
| `chmod: /usr/local/bin/backup.sh: Read-only file system` in `backup` logs | Harmless if you ran `chmod +x scripts/backup.sh` on the host before starting containers. |
| `prisma: not found` or `npx` trying to download Prisma in `app` | Run `migrate deploy`, `db:seed`, and `db:create-superadmin` via `docker compose exec worker ...` instead of `app`. |
| Login cookie doesn't stick / redirects back to `/login` | Confirm `APP_URL` scheme (`http://` vs `https://`) and IP match the URL you open in the browser, then run `sudo docker compose up -d --force-recreate app nginx`. |
| `docker` permission denied / `newgrp: command not found` | Prefix commands with `sudo` or log out and back in so the `docker` group applies. |
| Server IP changed after router reboot | Update `APP_URL` in `.env` (and regenerate `server.crt`/`server.key` if using HTTPS), then run `sudo docker compose up -d --force-recreate app nginx`. |

---

## 11. Useful Maintenance Commands

| Action | Command |
|---|---|
| View container status | `sudo docker compose ps` |
| View live app logs | `sudo docker compose logs -f app` |
| View worker logs (auto-submit) | `sudo docker compose logs -f worker` |
| View nginx logs | `sudo docker compose logs -f nginx` |
| Apply `.env` or nginx config changes | `sudo docker compose up -d --force-recreate app nginx` |
| Restart all services | `sudo docker compose restart` |
| Stop all services | `sudo docker compose down` |
| Rebuild after code update | `git pull && chmod +x scripts/backup.sh && sudo docker compose up -d --build && sudo docker compose exec worker pnpm exec prisma migrate deploy` |
| Run manual DB backup | `sudo docker compose exec backup /usr/local/bin/backup.sh` |
| List backups | `sudo docker compose exec backup ls -lh /backups` |
| Check health endpoint (HTTP) | `curl -sS http://10.197.3.32/api/v1/health` |

*(Automatic daily backups run at **02:00 `Africa/Addis_Ababa`** via the `backup` container and retain 14 days by default.)*
