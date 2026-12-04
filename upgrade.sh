#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

repo="drlight17/mta-log-parser"
latest="example.env.latest"
self="$(pwd)/$(basename "$0")"
self_latest=".upgrade.sh.latest"
trap 'rm -f "$latest" "$self_latest" .env.new' EXIT

# Update this script first so upgrades always use the latest logic
if [[ "${MLP_UPGRADE_SELF_UPDATE:-1}" != "0" ]]; then
    if curl -fsSL "https://raw.githubusercontent.com/$repo/master/upgrade.sh" -o "$self_latest"; then
        if ! cmp -s "$self_latest" "$self"; then
            chmod +x "$self_latest"
            if mv -f "$self_latest" "$self"; then
                echo "upgrade.sh updated, re-running..."
                exec "$self" "$@"
            fi
            echo "Cannot replace upgrade.sh, running the downloaded update instead..."
            exec env MLP_UPGRADE_SELF_UPDATE=0 bash "$self_latest" "$@"
        fi
    fi
    rm -f "$self_latest"
fi

compose() {
    if command -v docker-compose >/dev/null 2>&1; then
        docker-compose "$@"
    else
        docker compose "$@"
    fi
}

tag=$(git ls-remote --tags --refs "https://github.com/$repo.git" | sed 's#.*refs/tags/##' | sort -V | tail -n1)
[[ -n "$tag" ]] || { echo "Cannot determine the latest tag" >&2; exit 1; }
curl -fsSL "https://raw.githubusercontent.com/$repo/$tag/example.env" -o "$latest"

if [[ -f .env ]]; then
    backup=".env.bak"
    cp -p .env "$backup"
    awk -v envfile=.env '
        FILENAME == envfile {
            sub(/\r$/, "")
            if ($0 !~ /^[[:space:]]*#/ && $0 ~ /^[[:space:]]*(export[[:space:]]+)?[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=/) {
                key = $0
                sub(/^[[:space:]]*(export[[:space:]]+)?/, "", key)
                sub(/[[:space:]]*=.*/, "", key)
                value = $0
                sub(/^[^=]*=/, "", value)
                if (!(key in seen)) {
                    order[++count] = key
                    seen[key] = 1
                }
                active[key] = 1
                current[key] = value
            }
            next
        }
        {
            sub(/\r$/, "")
            if ($0 ~ /^[[:space:]]*#?[[:space:]]*[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=/) {
                key = $0
                sub(/^[[:space:]]*#?[[:space:]]*/, "", key)
                sub(/[[:space:]]*=.*/, "", key)
                used[key] = 1
                if (key in active) {
                    print key "=" current[key]
                    next
                }
            }
            print
        }
        END {
            for (i = 1; i <= count; i++) {
                key = order[i]
                if (!(key in used)) print key "=" current[key]
            }
        }
    ' .env "$latest" > .env.new
    cat .env.new > .env
    echo "Merged .env with $tag example.env (backup: $backup)"
else
    cp "$latest" .env
    echo "Created .env from $tag example.env; review it before starting."
fi

compose down || true
docker rmi drlight17/mta-log-parser -f || true
compose up -d
