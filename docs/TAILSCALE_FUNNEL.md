# Permanent Public HTTPS via Tailscale Funnel (Docker)

This guide documents how the **WPTC-SC Quiz Portal** is exposed publicly on a **permanent, free HTTPS URL** using **Tailscale Funnel** in Docker — with **no `sudo`**, **no domain purchase**, **no router port forwarding**, and **no database or file migration**.

For LAN deployment, see [DEPLOYMENT.md](DEPLOYMENT.md) and [UBUNTU_26_04_DOCKER_LAN.md](UBUNTU_26_04_DOCKER_LAN.md). For the temporary Cloudflare Quick Tunnel alternative, see [CLOUDFLARE_TUNNEL.md](CLOUDFLARE_TUNNEL.md).

---

## 1. Architecture Overview

```text
Internet User (HTTPS)
        │
        ▼
Tailscale Funnel Relay (automatic Let's Encrypt TLS certificate)
        │  encrypted WireGuard/DERP tunnel (no open router ports)
        ▼
wpcsc-tailscale (Docker container on wpc-sc-quiz-portal_internal)
        │  http://nginx:80  (sends X-Forwarded-Proto: https)
        ▼
nginx (preserves X-Forwarded-Proto via map)
        │  http://app:3000
        ▼
app (Next.js 16) ──► postgres (PostgreSQL 17)
worker (pg-boss) ──► postgres
backup (cron)    ──► postgres
```

- **Permanent URL:** Unlike `*.trycloudflare.com` Quick Tunnels, your `*.ts.net` hostname stays identical across container restarts and server reboots (persisted in Docker volume `wpcsc_tailscale_state`).
- **Zero host changes:** Runs in userspace networking mode (`TS_USERSPACE=true`) — no `/dev/net/tun` or `sudo` required.
- **Dual access:** Public HTTPS (`https://wpc-quiz-portal.taile04526.ts.net`) and local campus LAN (`http://10.197.3.32`) work simultaneously.
- **No `.env` changes required:** `APP_URL` stays `http://10.197.3.32` so LAN access continues working. CSRF origin checks in `src/lib/auth/csrf.ts` automatically match incoming `X-Forwarded-Host` / `Host`.

---

## 2. Live Permanent Endpoints

| Access Method | URL | Notes |
|---|---|---|
| **Public HTTPS** | `https://wpc-quiz-portal.taile04526.ts.net` | Permanent free HTTPS URL (Let's Encrypt TLS) |
| **Public Login** | `https://wpc-quiz-portal.taile04526.ts.net/login` | Uses `Secure` `HttpOnly` session cookies |
| **Health Endpoint** | `https://wpc-quiz-portal.taile04526.ts.net/api/v1/health` | JSON DB connectivity check |
| **Local LAN** | `http://10.197.3.32` | Internal campus network access (unchanged) |

---

## 3. Nginx Requirement (`X-Forwarded-Proto`)

`docker/nginx/default.conf` preserves the incoming `X-Forwarded-Proto: https` header sent by Tailscale Funnel while falling back to `$scheme` (`http`) on plain LAN connections:

```nginx
map $http_x_forwarded_proto $forwarded_proto {
    default $http_x_forwarded_proto;
    ""      $scheme;
}
```

Both `location /api/v1/quizzes` and `location /` use:

```nginx
proxy_set_header X-Forwarded-Proto $forwarded_proto;
```

This ensures `shouldUseSecureCookie()` in `src/lib/auth/session.ts` sets `Secure` on session cookies over HTTPS without breaking HTTP LAN logins.

After changing `default.conf`, test and reload nginx:

```bash
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
```

---

## 4. Setup Summary (Reproducible from Scratch)

### Step 1 — Create Funnel Config (outside the Git repository)

```bash
mkdir -p /home/mi/.tailscale-wpcsc/config
cat <<'EOF' > /home/mi/.tailscale-wpcsc/config/serve.json
{
  "TCP": {
    "443": {
      "HTTPS": true
    }
  },
  "Web": {
    "${TS_CERT_DOMAIN}:443": {
      "Handlers": {
        "/": {
          "Proxy": "http://nginx:80"
        }
      }
    }
  },
  "AllowFunnel": {
    "${TS_CERT_DOMAIN}:443": true
  }
}
EOF
chmod -R a+rX /home/mi/.tailscale-wpcsc/config
```

### Step 2 — Launch the Persistent Tailscale Container

Confirm the Compose network name first (`wpc-sc-quiz-portal_internal`):

```bash
docker network ls --format '{{.Name}}' | grep wpc
```

Start `wpcsc-tailscale` attached to that network:

```bash
docker run -d \
  --name wpcsc-tailscale \
  --hostname wpc-quiz-portal \
  --network wpc-sc-quiz-portal_internal \
  --restart unless-stopped \
  -e TS_USERSPACE=true \
  -e TS_STATE_DIR=/var/lib/tailscale \
  -e TS_SERVE_CONFIG=/config/serve.json \
  -v wpcsc_tailscale_state:/var/lib/tailscale \
  -v /home/mi/.tailscale-wpcsc/config:/config:ro \
  tailscale/tailscale:stable
```

### Step 3 — One-Time Account Authorization & Enable Funnel

1. Get the login link from container logs and approve it in your browser:
   ```bash
   docker logs wpcsc-tailscale 2>&1 | grep "login.tailscale.com"
   ```
2. Enable Funnel (first time only; approve the URL printed by Tailscale):
   ```bash
   docker exec wpcsc-tailscale tailscale funnel --bg http://nginx:80
   ```
3. Check the assigned permanent hostname:
   ```bash
   docker exec wpcsc-tailscale tailscale serve status
   ```

---

## 5. Verification Checklist

```bash
# 1. Confirm Funnel status
docker exec wpcsc-tailscale tailscale serve status

# 2. Public HTTPS health check (expect HTTP 200 and database: "connected")
curl -sS --max-time 60 -w "\nHEALTH HTTP %{http_code}\n" https://wpc-quiz-portal.taile04526.ts.net/api/v1/health

# 3. Public login page (expect HTTP 200)
curl -sS --max-time 30 -o /dev/null -w "LOGIN HTTP %{http_code}\n" https://wpc-quiz-portal.taile04526.ts.net/login

# 4. Public CSRF origin check (expect HTTP 401 UNAUTHORIZED, NOT 403)
curl -sS --max-time 30 -X POST \
  -H "Origin: https://wpc-quiz-portal.taile04526.ts.net" \
  -H "Content-Type: application/json" \
  -d '{}' \
  https://wpc-quiz-portal.taile04526.ts.net/api/v1/quizzes \
  -w "\nCSRF HTTP %{http_code}\n"

# 5. Local LAN health check (expect HTTP 200)
curl -sS --max-time 10 -w "\nLAN HTTP %{http_code}\n" http://10.197.3.32/api/v1/health
```

Verified results (2027-01-01):
- `GET https://wpc-quiz-portal.taile04526.ts.net/api/v1/health` → `HTTP 200` (`database: connected`, `latencyMs: 1`)
- `GET https://wpc-quiz-portal.taile04526.ts.net/login` → `HTTP 200`
- `POST https://wpc-quiz-portal.taile04526.ts.net/api/v1/quizzes` (matching `Origin`) → `HTTP 401 UNAUTHORIZED`
- `GET http://10.197.3.32/api/v1/health` → `HTTP 200`

---

## 6. Day-to-Day Operations

```bash
# Check Funnel status and public URL
docker exec wpcsc-tailscale tailscale serve status

# Check Tailscale device status
docker exec wpcsc-tailscale tailscale status

# View logs (TLS cert issuance, connection health)
docker logs -f wpcsc-tailscale

# Temporarily disable / re-enable public Funnel exposure
docker exec wpcsc-tailscale tailscale funnel --https=443 off
docker exec wpcsc-tailscale tailscale funnel --bg http://nginx:80

# Stop / start the container (keeps the same *.ts.net URL)
docker stop wpcsc-tailscale
docker start wpcsc-tailscale

# Fully remove container (add `docker volume rm wpcsc_tailscale_state` only if you want to delete node identity)
docker rm -f wpcsc-tailscale
```

> Rebuilding `app` or `worker` does **not** interrupt or change the Tailscale Funnel URL because it proxies by Docker service name (`http://nginx:80`).

---

## 7. Troubleshooting

| Symptom | Check / Fix |
|---|---|
| `Could not resolve host: *.ts.net` right after enabling Funnel | New Funnel DNS records take 1–2 minutes to propagate. Verify with `getent hosts wpc-quiz-portal.taile04526.ts.net`. |
| First HTTPS request takes 15–40 seconds | Tailscale requests a Let's Encrypt certificate via DNS-01 on first activation (`docker logs wpcsc-tailscale`). Subsequent requests are fast. |
| `502 Bad Gateway` | Confirm `app` and `nginx` are healthy via `docker compose ps`, and `wpcsc-tailscale` is on `wpc-sc-quiz-portal_internal`. |
| Logged out immediately after signing in over HTTPS | Verify `docker/nginx/default.conf` preserves `X-Forwarded-Proto $forwarded_proto` and reload nginx. |
| `403 Invalid request origin` on forms/API | Confirm nginx sends `Host` and `X-Forwarded-Host` (already set in `default.conf`). |
| Node disappears or asks to re-login after restart | Ensure Docker volume `wpcsc_tailscale_state` is mounted to `/var/lib/tailscale` (`TS_STATE_DIR`). |

---

## 8. Security & Operations Checklist

- Keep your Ubuntu machine powered on and connected to the internet during exams.
- Never share or commit the `wpcsc_tailscale_state` Docker volume (it holds the node's private keys).
- Disable **Student Self-Registration** under **Settings → Access & Registration** when not actively enrolling students.
- Enforce strong passwords on all `SUPERADMIN`, `ADMIN`, `DEPT_HEAD`, and `INSTRUCTOR` accounts.
- Avoid running redundant public tunnels at the same time (if you previously started a Cloudflare Quick Tunnel such as `wptc-sc-cloudflared`, stop or remove it when Tailscale Funnel is your primary public URL).
- Check Tailscale **Machine Key Expiry** in `https://login.tailscale.com/admin/machines` and disable expiry for the `wpc-quiz-portal` server node so it never disconnects silently before an exam.
