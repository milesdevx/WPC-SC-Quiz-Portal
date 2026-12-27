# Deployment & LAN Operations Guide

## 1. Prerequisites

- Docker Engine + Docker Compose v2
- Internal DNS or hosts-file entry for the college LAN (e.g., `quiz.wptc.local`)
- Strong generated secrets in `.env` (never commit `.env`):

```bash
cp .env.example .env
openssl rand -hex 32   # use for SESSION_SECRET and POSTGRES_PASSWORD
```

## 2. LAN HTTPS Certificates (Trusted on Lab Computers)

1. Generate a local Root CA and server certificate for `quiz.wptc.local` (e.g., with `mkcert` or OpenSSL).
2. Place `server.crt` and `server.key` inside `docker/nginx/certs/` (ignored by Git).
3. Install the Root CA certificate into the Trusted Root Certification Authorities store on lab PCs so browsers accept HTTPS without warnings and `Secure` session cookies work seamlessly.
4. Keep `TRUST_PROXY="true"` on the `app` container (already configured in `docker-compose.yml`). Never set `TRUST_PROXY="true"` if Node is exposed directly without nginx.

## 3. Start Services

```bash
docker compose up -d --build
docker compose exec app pnpm exec prisma migrate deploy
docker compose exec app pnpm db:seed
docker compose exec app pnpm db:create-superadmin
```

Verify health:

```bash
curl -k https://quiz.wptc.local/api/v1/health
```

## 4. Backups & Tested Restore Procedure

The `backup` service runs `scripts/backup.sh` nightly at 02:00 `Africa/Addis_Ababa`, compresses with `gzip -9`, verifies integrity via `gzip -t`, and deletes archives older than 14 days.

Manual backup:

```bash
docker compose exec backup /usr/local/bin/backup.sh
```

Restore from an archive (test periodically on a scratch database first):

```bash
gunzip -c /backups/wpcsc_quiz_YYYYMMDD_HHMMSS.sql.gz | psql "$DATABASE_URL" --set ON_ERROR_STOP=1
```

## 5. Security Checklist

- [ ] `.env` permissions restricted to deployment user and excluded from Git.
- [ ] First `SUPERADMIN` created via `pnpm db:create-superadmin` with a unique 12+ character password.
- [ ] Self-registration left **off** unless explicitly enabled for a controlled intake window.
- [ ] HTTPS enforced via nginx (`X-Forwarded-Proto: https`, `X-Forwarded-Host: $host`, `X-Real-IP: $remote_addr`).
- [ ] Nightly backups verified and copied off-server periodically.
