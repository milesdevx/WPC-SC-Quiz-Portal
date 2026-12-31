# WPTC-SC Quiz Portal — Manual Docker Deployment Guide (Ubuntu Server 26.04 LTS, Local LAN IP)

This guide deploys the **WPTC-SC Quiz Portal** locally on **Ubuntu Server 26.04 LTS** using **Docker Engine + Docker Compose v2**, accessed by clients on the college LAN via the server's static IP address (for example, `192.168.1.50`).

---

## 1. Check the Server IP Address

```bash
ip -4 addr show
```

Note your LAN IP (example: **`192.168.1.50`**). Set a static IP or DHCP reservation on your router so students always use the same address.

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

# Allow your user to run docker without sudo
sudo usermod -aG docker $USER
newgrp docker

# Verify installation
docker --version
docker compose version
```

---

## 3. Copy or Clone the Project

```bash
cd /opt
sudo git clone https://github.com/milesdevx/WPC-SC-Quiz-Portal.git wptc-quiz
sudo chown -R $USER:$USER /opt/wptc-quiz
cd /opt/wptc-quiz
```

*(If deploying offline without internet, copy the project folder via USB or `scp` into `/opt/wptc-quiz`.)*

---

## 4. Create the `.env` File

Replace `192.168.1.50` with your actual Ubuntu server LAN IP and set strong random secrets:

```bash
cp .env.example .env
nano .env
```

Minimum required values in `.env`:

```env
POSTGRES_DB=wpcsc_quiz
POSTGRES_USER=wpcsc
POSTGRES_PASSWORD=CHANGE_THIS_TO_A_STRONG_PASSWORD

SESSION_SECRET=GENERATE_WITH_openssl_rand_base64_48
SESSION_COOKIE_NAME=wpcsc_session
SESSION_TTL_HOURS=12

APP_URL=https://192.168.1.50
MAX_UPLOAD_MB=10
WORKER_AUTO_SUBMIT_INTERVAL_SEC=15
BACKUP_RETENTION_DAYS=14
```

Generate a strong `SESSION_SECRET` with:

```bash
openssl rand -base64 48
```

---

## 5. Generate Self-Signed HTTPS Certificates for Your LAN IP

`nginx` mounts `./docker/nginx/certs`. Generate a certificate with a **Subject Alternative Name (SAN)** matching your server IP (`192.168.1.50`):

```bash
mkdir -p docker/nginx/certs
SERVER_IP="192.168.1.50"

openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout docker/nginx/certs/privkey.pem \
  -out docker/nginx/certs/fullchain.pem \
  -subj "/C=ET/ST=Central Ethiopia/L=Wolkite/O=WPTC-SC/CN=${SERVER_IP}" \
  -addext "subjectAltName=IP:${SERVER_IP},DNS:localhost"
```

*(Check filenames expected in `docker/nginx/default.conf` — if your config references `server.crt`/`server.key`, rename or symlink them to match.)*

---

## 6. Configure Firewall (UFW)

Allow SSH, HTTP (port 80), and HTTPS (port 443):

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

---

## 7. Build and Start All Containers

```bash
cd /opt/wptc-quiz
docker compose up -d --build
```

Check container status (wait until `postgres` shows `healthy`):

```bash
docker compose ps
docker compose logs -f app
```

*(Press `Ctrl+C` to exit log streaming.)*

---

## 8. Run Database Migrations & Seed

```bash
# Apply Prisma migrations
docker compose exec app npx prisma migrate deploy

# Seed initial academic structure & settings (first install only)
docker compose exec app npx prisma db seed
```

---

## 9. Open the Portal on Any LAN Device

On any computer, tablet, or phone connected to the same college LAN:

- **`https://192.168.1.50`** *(replace with your server IP)*
- Because it uses a self-signed LAN certificate, click **Advanced → Proceed** once on each browser.

---

## 10. Useful Maintenance Commands

| Action | Command |
|---|---|
| View container status | `docker compose ps` |
| View live app logs | `docker compose logs -f app` |
| View worker logs (auto-submit) | `docker compose logs -f worker` |
| Restart after `.env` change | `docker compose up -d` |
| Stop all services | `docker compose down` |
| Rebuild after code update | `git pull && docker compose up -d --build && docker compose exec app npx prisma migrate deploy` |
| Run manual DB backup | `docker compose exec backup /usr/local/bin/backup.sh` |
| List backups | `docker compose exec backup ls -lh /backups` |
| Check health endpoint | `curl -k https://192.168.1.50/api/v1/health` |

*(Automatic daily backups run at **02:00** via the `backup` container and retain 14 days by default.)*
