#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

repo="drlight17/mta-log-parser"
latest="example.env.latest"
trap 'rm -f "$latest" .env.new' EXIT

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

docker-compose down || true
docker rmi drlight17/mta-log-parser -f || true
docker-compose up -d
