# Public HTTPS Access via Cloudflare Tunnel (Docker)

This guide documents how to expose the existing **WPTC-SC Quiz Portal** Docker stack over public HTTPS using **Cloudflare Tunnel (`cloudflared`)** — with **no `sudo`**, **no router port forwarding**, **no domain required** for testing, and **no database or file migration**.

For standard LAN deployment and maintenance, see [DEPLOYMENT.md](DEPLOYMENT.md) and [UBUNTU_26_04_DOCKER_LAN.md](UBUNTU_26_04_DOCKER_LAN.md).

---

## 1. Architecture Overview

```text
Internet User (HTTPS)
        │
        ▼
Cloudflare Edge (automatic TLS certificate)
        │  QUIC / HTTP2 outbound tunnel (no open router ports)
        ▼
wpcsc-cloudflared (Docker container on wpc-sc-quiz-portal_internal)
        │  http://nginx:80  (sends X-Forwarded-Proto: https)
        ▼
nginx (preserves X-Forwarded-Proto via map)
        │  http://app:3000
        ▼
app (Next.js 16) ──► postgres (PostgreSQL 17)
worker (pg-boss) ──► postgres
```

- **Zero data move:** `postgres`, `worker`, `uploads_data`, and `backup` stay exactly where they are.
- **Dual access:** Local LAN (`http://10.197.3.32`) and public HTTPS (`https://*.trycloudflare.com`) both work at the same time.
- **No permanent `.env` change required for quick tunnels:** `APP_URL` stays `http://10.197.3.32` for LAN use.

---

## 2. Current Live Quick Tunnel (Snapshot)

| Access Method | URL | Notes |
|---|---|---|
| **Public HTTPS** | `https://finder-triple-farms-thou.trycloudflare.com` | Temporary URL — changes if container is recreated/restarted |
| **Public Login** | `https://finder-triple-farms-thou.trycloudflare.com/login` | Uses `Secure` `HttpOnly` session cookies |
| **Local LAN** | `http://10.197.3.32` | Unchanged |

> Always confirm the active URL after any restart using `docker logs wpcsc-cloudflared 2>&1 | grep trycloudflare.com`.

---

## 3. Nginx Configuration (`X-Forwarded-Proto`)

`docker/nginx/default.conf` preserves the incoming `X-Forwarded-Proto` header from Cloudflare Tunnel so `src/lib/auth/session.ts` sets the `Secure` flag on HTTPS session cookies while leaving plain HTTP LAN logins working:

```nginx
map $http_x_forwarded_proto $forwarded_proto {
    default $http_x_forwarded_proto;
    ""      $scheme;
}
```

Both `location /api/v1/quizzes` and `location /` pass:

```nginx
proxy_set_header X-Forwarded-Proto $forwarded_proto;
```

How this behaves in the application:
- **Over Cloudflare Tunnel (`https://`):** `X-Forwarded-Proto: https` is preserved → `shouldUseSecureCookie()` sets `Secure` on `wpcsc_session`.
- **Over local LAN (`http://`):** No incoming `X-Forwarded-Proto` → falls back to `$scheme` (`http`) → cookies work on HTTP LAN.
- **CSRF protection (`src/lib/auth/csrf.ts`):** `verifyCsrfOrigin()` checks the incoming `Origin` / `Referer` against `X-Forwarded-Host` / `Host` (as well as `APP_URL`), so state-changing requests over both the tunnel domain and LAN IP pass automatically.

After editing `docker/nginx/default.conf`, test and reload nginx:

```bash
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
```

> **Security note on untrusted LANs:** Because `map` trusts an incoming `X-Forwarded-Proto` header, only use this setting when traffic enters through nginx on a trusted LAN or through Cloudflare Tunnel.

---

## 4. Running the Quick Tunnel Container

Confirm the Compose network name first (default for this repo directory is `wpc-sc-quiz-portal_internal`):

```bash
docker network ls --format '{{.Name}}' | grep wpc
```

Start the detached Cloudflare Tunnel container on the same Docker network:

```bash
docker run -d \
  --name wpcsc-cloudflared \
  --network wpc-sc-quiz-portal_internal \
  --restart unless-stopped \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate --url http://nginx:80
```

Read the generated public HTTPS URL:

```bash
docker logs wpcsc-cloudflared 2>&1 | grep trycloudflare.com
```

---

## 5. Verification Checklist

Replace `<TUNNEL_URL>` with the URL printed by `docker logs wpcsc-cloudflared`:

```bash
# 1. Public HTTPS health check (expect HTTP 200 and database: "connected")
curl -sS -w "\nHTTP %{http_code}\n" <TUNNEL_URL>/api/v1/health

# 2. Public login page (expect HTTP 200)
curl -sS -o /dev/null -w "LOGIN HTTP %{http_code}\n" <TUNNEL_URL>/login

# 3. Public CSRF origin check (expect HTTP 401 UNAUTHORIZED, NOT 403 Invalid request origin)
curl -sS -X POST \
  -H "Origin: <TUNNEL_URL>" \
  -H "Content-Type: application/json" \
  -d '{}' \
  <TUNNEL_URL>/api/v1/quizzes \
  -w "\nHTTP %{http_code}\n"

# 4. Local LAN health check (expect HTTP 200)
curl -sS -w "\nLAN HTTP %{http_code}\n" http://10.197.3.32/api/v1/health
```

Verified snapshot results (2027-01-01):
- `GET https://finder-triple-farms-thou.trycloudflare.com/api/v1/health` → `HTTP 200` (`database: connected`, `latencyMs: 0`)
- `GET https://finder-triple-farms-thou.trycloudflare.com/login` → `HTTP 200`
- `POST https://finder-triple-farms-thou.trycloudflare.com/api/v1/quizzes` (matching `Origin`) → `HTTP 401 UNAUTHORIZED`
- `GET http://10.197.3.32/api/v1/health` → `HTTP 200`

---

## 6. Day-to-Day Operations

```bash
# View the current public URL
docker logs wpcsc-cloudflared 2>&1 | grep trycloudflare.com

# Follow live tunnel logs
docker logs -f wpcsc-cloudflared

# Check tunnel container status
docker ps --filter name=wpcsc-cloudflared

# Temporarily stop / start the public tunnel
docker stop wpcsc-cloudflared
docker start wpcsc-cloudflared

# Permanently remove the public tunnel
docker rm -f wpcsc-cloudflared
```

> Quick tunnels use `--url http://nginx:80` via Docker DNS, so rebuilding `app` or `worker` does **not** break the tunnel container.

---

## 7. Limitations & Upgrading to a Permanent Domain

Quick tunnels (`*.trycloudflare.com`) are ideal for testing and short-term public access, with three limits:
1. **No fixed URL:** Restarting or recreating `wpcsc-cloudflared` generates a new random subdomain.
2. **No uptime SLA:** Account-less quick tunnels are intended for testing, not guaranteed production uptime.
3. **Host dependency:** Your Ubuntu server must stay powered on and connected to the internet while exams run.

### Upgrade to a Permanent Named Tunnel (Free Cloudflare Plan)

When you have a domain name (e.g., `quiz.yourdomain.com`):
1. Add the domain to a free **Cloudflare** account and switch its nameservers.
2. In **Cloudflare Zero Trust → Networks → Tunnels**, create a **Named Tunnel** and copy its tunnel token.
3. Add a **Public Hostname** route:
   - Subdomain / Domain: `quiz.yourdomain.com`
   - Service URL: `http://nginx:80`
4. Replace the quick tunnel container with the named tunnel:
   ```bash
   docker rm -f wpcsc-cloudflared
   docker run -d \
     --name wpcsc-cloudflared \
     --network wpc-sc-quiz-portal_internal \
     --restart unless-stopped \
     cloudflare/cloudflared:latest \
     tunnel --no-autoupdate run --token <YOUR_CLOUDFLARE_TUNNEL_TOKEN>
   ```
5. Update `.env` so links and canonical origin match your permanent domain, then recreate `app`:
   ```bash
   APP_URL="https://quiz.yourdomain.com"
   docker compose up -d app
   ```

*(Never commit your Cloudflare tunnel token or `.env` to Git.)*

---

## 8. Troubleshooting

| Symptom | Check / Fix |
|---|---|
| `502 Bad Gateway` on tunnel URL | Check `docker compose ps` (`app` and `nginx` must be running/healthy) and verify `wpcsc-cloudflared` is attached to `wpc-sc-quiz-portal_internal`. |
| Logged out immediately after login on HTTPS | Confirm `docker/nginx/default.conf` uses `proxy_set_header X-Forwarded-Proto $forwarded_proto;` and reload nginx. |
| `403 Invalid request origin` on forms/API | Confirm nginx forwards `Host` and `X-Forwarded-Host` (already configured in `default.conf`). |
| Old `trycloudflare.com` URL stops working | Container restarted and issued a new URL. Run `docker logs wpcsc-cloudflared 2>&1 | grep trycloudflare.com`. |
| Tunnel fails to connect | Check outbound internet access (UDP port `7844` / TCP `443` to Cloudflare) via `docker logs wpcsc-cloudflared 2>&1 | tail -n 30`. |

---

## 9. Public Exposure Security Checklist

- Use strong, unique passwords for all `SUPERADMIN`, `ADMIN`, `DEPT_HEAD`, and `INSTRUCTOR` accounts.
- Keep **Student Self-Registration** **Disabled** under **Settings → Access & Registration** unless actively enrolling students.
- Restrict which active programs appear on public registration when self-registration is enabled.
- Share quick tunnel URLs only with authorized staff and students, and run `docker stop wpcsc-cloudflared` whenever public access is not needed.
- Verify nightly database backups (`docker compose ps backup`) and keep off-machine copies of critical exam data.
