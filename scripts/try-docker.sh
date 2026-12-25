#!/bin/sh
# Builds the image and checks its limits, like compose.yaml sets them, but without Tailscale. Used by the automatic tests on GitHub.
set -eu
cd "$(dirname "$0")/.."
docker compose config --quiet
docker compose -f compose.yaml -f compose.gpu.yaml config --quiet
docker build -t local-ai-agent .
trap 'docker logs ai-test; docker rm -f ai-test >/dev/null' EXIT
docker run -d --name ai-test --init --read-only --cap-drop ALL --security-opt no-new-privileges:true --pids-limit 512 \
  --tmpfs /tmp:mode=1777 --tmpfs /home/node:uid=1000,gid=1000,mode=0700 \
  -v /app/.harness -v /app/models -v /app/vendor -v /app/creations -v /projects local-ai-agent
for _ in $(seq 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' ai-test)" = healthy ] && break; sleep 2; done
ask() { docker exec ai-test node -e "fetch('http://127.0.0.1:4317$1',{headers:{'x-harness':'1',$2}}).then(r=>console.log(r.status))"; }
check() { [ "$2" = "$3" ] && echo "OK   $1" || { echo "FAIL $1: $2 instead of $3"; exit 1; }; }
check 'the app is healthy' "$(docker inspect -f '{{.State.Health.Status}}' ai-test)" healthy
check 'it does not run as root' "$(docker exec ai-test id -u)" 1000
check 'the page opens inside' "$(ask / '')" 200
check 'strangers get nothing without a password' "$(ask /api/chats "'x-forwarded-for':'203.0.113.5'")" 403
check 'the app cannot change itself' "$(docker exec ai-test sh -c 'touch /app/dist/x 2>/dev/null && echo yes || echo no')" no
check 'it can write its data' "$(docker exec ai-test sh -c 'touch /app/.harness/x /projects/x /app/models/x && echo yes')" yes
check 'the network of the server cannot reach it' "$(docker port ai-test | wc -l)" 0
