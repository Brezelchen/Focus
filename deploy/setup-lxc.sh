#!/bin/bash
# One-time setup of a Debian LXC (amd64) for Focus. Run as root; safe to run again.
#
#   ./setup-lxc.sh --repo <owner>/<repo> --runner-token <token> [--tunnel-token <token>]
#
#   --runner-token  GitHub → repo Settings → Actions → Runners → New self-hosted runner (valid for 1 hour).
#                   Can be left out when the runner is already registered.
#   --tunnel-token  Cloudflare Zero Trust → Networks → Tunnels → Create tunnel (cloudflared) → the token
#                   from the install command. Leave out to skip installing cloudflared.
#
# What it sets up:
#   - user "focus" running the app as the systemd service "focus" on http://127.0.0.1:5080
#     app in /opt/focus/releases/<timestamp> (/opt/focus/current points at the live one)
#     data in /var/lib/focus (focus.db, keys/, backups/), extra settings in /etc/focus/focus.env
#   - /usr/local/bin/focus-deploy, which the deploy job runs through sudo
#   - user "github-runner" running a GitHub Actions runner (label: focus-prod) in /opt/actions-runner
#   - optionally cloudflared, connecting the tunnel to Cloudflare
set -euo pipefail

REPO=""
RUNNER_TOKEN=""
TUNNEL_TOKEN=""
RUNNER_LABELS="focus-prod"
RUNNER_USER="github-runner"
RUNNER_DIR="/opt/actions-runner"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo) REPO="$2"; shift 2 ;;
    --runner-token) RUNNER_TOKEN="$2"; shift 2 ;;
    --tunnel-token) TUNNEL_TOKEN="$2"; shift 2 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

[[ $EUID -eq 0 ]] || { echo "Run this as root." >&2; exit 1; }
[[ "$(dpkg --print-architecture)" == "amd64" ]] || {
  echo "This expects an amd64 container (the workflow publishes linux-x64)." >&2; exit 1; }

step() { echo; echo "==> $*"; }

step "Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q curl ca-certificates sudo tar gzip
# .NET needs ICU; the package name carries the version (libicu72 on bookworm, libicu76 on trixie).
icu_pkg="$(apt-cache pkgnames libicu | grep -E '^libicu[0-9]+$' | sort -V | tail -1)"
apt-get install -y -q "$icu_pkg"

step "Creating the focus user and directories"
id focus &>/dev/null || useradd --system --home-dir /var/lib/focus --shell /usr/sbin/nologin focus
install -d -o root -g root -m 755 /opt/focus /opt/focus/releases
install -d -o focus -g focus -m 750 /var/lib/focus /var/lib/focus/keys /var/lib/focus/backups
install -d -o root -g focus -m 750 /etc/focus
if [[ ! -f /etc/focus/focus.env ]]; then
  cat > /etc/focus/focus.env <<'EOF'
# Extra settings for Focus (environment variables, read by the focus service).
# After changing this file: systemctl restart focus
#
# Optional GitHub sign-in (callback URL: https://<your domain>/api/auth/github/callback):
# Authentication__GitHub__ClientId=
# Authentication__GitHub__ClientSecret=
EOF
  chown root:focus /etc/focus/focus.env
  chmod 640 /etc/focus/focus.env
fi

step "Installing the focus service"
cat > /etc/systemd/system/focus.service <<'EOF'
[Unit]
Description=Focus
After=network-online.target
Wants=network-online.target

[Service]
User=focus
Group=focus
WorkingDirectory=/opt/focus/current
ExecStart=/opt/focus/current/Focus.Api
Environment=ASPNETCORE_ENVIRONMENT=Production
# Only reachable from inside the container: Cloudflare's tunnel (cloudflared) connects locally.
Environment=ASPNETCORE_URLS=http://127.0.0.1:5080
# Take the client address and https from X-Forwarded-For/-Proto set by Cloudflare, so the sign-in
# rate limit is per visitor and redirects (GitHub sign-in) use https.
Environment=ASPNETCORE_FORWARDEDHEADERS_ENABLED=true
Environment="ConnectionStrings__Focus=Data Source=/var/lib/focus/focus.db"
Environment=DataProtection__KeysPath=/var/lib/focus/keys
EnvironmentFile=-/etc/focus/focus.env
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
# Started by the first deploy (there's nothing to run yet).
systemctl enable focus

step "Installing focus-deploy"
cat > /usr/local/bin/focus-deploy <<'EOF'
#!/bin/bash
# Deploys a Focus release: focus-deploy <focus.tar.gz>
# Backs up the database, switches /opt/focus/current to the new release and restarts the service.
# If the app doesn't answer within a minute, restores the database and the previous release.
set -euo pipefail

ARCHIVE="${1:?usage: focus-deploy <focus.tar.gz>}"
APP_ROOT=/opt/focus
DATA_DIR=/var/lib/focus
SERVICE=focus
HEALTH_URL=http://127.0.0.1:5080/
KEEP_RELEASES=5
KEEP_BACKUPS=10

[[ -f "$ARCHIVE" ]] || { echo "No such file: $ARCHIVE" >&2; exit 1; }

stamp="$(date +%Y%m%d-%H%M%S)"
release="$APP_ROOT/releases/$stamp"
backup="$DATA_DIR/backups/$stamp"

echo "Unpacking into $release"
mkdir -p "$release"
tar -xzf "$ARCHIVE" -C "$release" --no-same-owner
if [[ ! -x "$release/Focus.Api" ]]; then
  echo "The archive has no Focus.Api executable." >&2
  rm -rf "$release"
  exit 1
fi
chown -R root:root "$release"
chmod -R u=rwX,go=rX "$release"

previous="$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)"

switch_to() {
  ln -sfn "$1" "$APP_ROOT/current.tmp"
  mv -T "$APP_ROOT/current.tmp" "$APP_ROOT/current"
}

healthy() {
  for _ in $(seq 60); do
    if curl -fsS -o /dev/null "$HEALTH_URL"; then return 0; fi
    sleep 1
  done
  return 1
}

systemctl stop "$SERVICE" || true

# Migrations run on startup, so keep a copy of the database from before this release.
if [[ -f "$DATA_DIR/focus.db" ]]; then
  echo "Backing up the database to $backup"
  install -d -o focus -g focus -m 750 "$backup"
  cp -a "$DATA_DIR"/focus.db* "$backup"/
fi

switch_to "$release"
systemctl start "$SERVICE"

if healthy; then
  echo "Deployed $stamp"
else
  echo "Focus didn't come up, rolling back." >&2
  journalctl -u "$SERVICE" -n 50 --no-pager >&2 || true
  systemctl stop "$SERVICE" || true
  if [[ -d "$backup" ]]; then
    rm -f "$DATA_DIR"/focus.db*
    cp -a "$backup"/focus.db* "$DATA_DIR"/
  fi
  if [[ -n "$previous" && -d "$previous" ]]; then
    switch_to "$previous"
    systemctl start "$SERVICE"
  fi
  rm -rf "$release"
  exit 1
fi

# Keep the newest releases and backups. (No backup folders yet on the first deploy: nullglob turns an
# unmatched pattern into nothing, and prune returns early when there's nothing to delete.)
prune() {
  local keep="$1"; shift
  (( $# > keep )) || return 0
  ls -1dt "$@" | tail -n +$((keep + 1)) | xargs -r rm -rf
}
shopt -s nullglob
prune "$KEEP_RELEASES" "$APP_ROOT"/releases/*/
prune "$KEEP_BACKUPS" "$DATA_DIR"/backups/*/
EOF
chmod 755 /usr/local/bin/focus-deploy

step "Setting up the GitHub Actions runner"
id "$RUNNER_USER" &>/dev/null || useradd --system --create-home --shell /bin/bash "$RUNNER_USER"

# The runner may run focus-deploy as root, nothing else.
echo "$RUNNER_USER ALL=(root) NOPASSWD: /usr/local/bin/focus-deploy" > /etc/sudoers.d/focus-deploy
chmod 440 /etc/sudoers.d/focus-deploy
visudo -cf /etc/sudoers.d/focus-deploy

if [[ -f "$RUNNER_DIR/.runner" && -z "$RUNNER_TOKEN" ]]; then
  echo "Runner already registered; skipping (pass --runner-token to register it again)."
else
  [[ -n "$REPO" && -n "$RUNNER_TOKEN" ]] || {
    echo "Registering the runner needs --repo <owner>/<repo> and --runner-token <token>." >&2; exit 1; }

  if [[ ! -x "$RUNNER_DIR/config.sh" ]]; then
    version="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest \
      | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')"
    [[ -n "$version" ]] || { echo "Couldn't find the latest runner version." >&2; exit 1; }
    echo "Downloading runner $version"
    install -d -o "$RUNNER_USER" -g "$RUNNER_USER" "$RUNNER_DIR"
    curl -fsSL "https://github.com/actions/runner/releases/download/v$version/actions-runner-linux-x64-$version.tar.gz" \
      | sudo -u "$RUNNER_USER" tar -xz -C "$RUNNER_DIR"
    "$RUNNER_DIR/bin/installdependencies.sh"
  fi

  # Re-registering: stop and remove the old service first.
  if [[ -f "$RUNNER_DIR/.service" ]]; then
    (cd "$RUNNER_DIR" && ./svc.sh stop && ./svc.sh uninstall) || true
  fi

  (cd "$RUNNER_DIR" && sudo -u "$RUNNER_USER" ./config.sh --unattended --replace \
    --url "https://github.com/$REPO" --token "$RUNNER_TOKEN" \
    --name "$(hostname)" --labels "$RUNNER_LABELS" --work _work)
  (cd "$RUNNER_DIR" && ./svc.sh install "$RUNNER_USER" && ./svc.sh start)
fi

if [[ -n "$TUNNEL_TOKEN" ]]; then
  step "Installing cloudflared"
  install -d -m 755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
    > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -q
  apt-get install -y -q cloudflared
  if systemctl cat cloudflared.service &>/dev/null; then
    echo "cloudflared service already installed; skipping. To change the token: cloudflared service uninstall, then run this again."
  else
    cloudflared service install "$TUNNEL_TOKEN"
  fi
fi

step "Done"
echo "Push to main (or run the workflow by hand) to deploy. Then check: systemctl status focus"
[[ -n "$TUNNEL_TOKEN" ]] && echo "In the tunnel's Public Hostname settings, point your domain at http://127.0.0.1:5080"
exit 0
