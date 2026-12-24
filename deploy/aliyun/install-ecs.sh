#!/usr/bin/env bash
# 仅用于拾课的首次安装。随包提供专用 Node，默认关闭注册并绑定本机。
set -Eeuo pipefail
umask 022
cd -- "$(dirname -- "$0")"
fail() { printf '停止安装：%s\n' "$*" >&2; exit 1; }
trap 'printf "检查失败，行号 %s。请保留提示信息。\n" "$LINENO" >&2' ERR

sha256sum --quiet --check SHA256SUMS || fail "文件校验失败，请重新上传完整安装包"
echo '拾课文件校验通过'
if [[ ${1:-} == --check-files ]]; then exit 0; fi
[[ $# == 0 ]] || fail '不支持此参数'
[[ $EUID == 0 && $(uname -sm) == 'Linux x86_64' ]] || fail '需要 Linux x86_64 和 root 权限'
for cmd in systemctl ss curl install getent; do
    command -v "$cmd" >/dev/null || fail "缺少 $cmd"
done
[[ -d /run/systemd/system ]] || fail '未发现运行中的 systemd'
dest=/opt/shike
unit=/etc/systemd/system/shike-sync.service
for path in "$dest" "$unit" "$unit.d" /etc/shike-sync.env /var/lib/shike-sync /var/lib/private/shike-sync; do
    [[ ! -e $path && ! -L $path ]] || fail "已存在 $path，保留原文件"
done
for kind in passwd group; do
    if getent "$kind" shike-sync >/dev/null; then fail "已存在 shike-sync 账号或组"; fi
done
state=$(systemctl show -p LoadState --value shike-sync.service) || [[ $state == not-found ]]
[[ $state == not-found ]] || fail "同名服务状态为 $state"
listeners=$(ss -H -ltn 'sport = :4173')
[[ -z $listeners ]] || fail '端口 4173 已在使用'
# 独立安装目录不依赖上传目录权限。启动前用非特权服务账户运行 Node。
[[ -d /opt ]] || mkdir -m 0755 /opt
mkdir -m 0755 "$dest"
cp -R app/. "$dest/"
chmod 0755 "$dest/node"
if command -v restorecon >/dev/null; then restorecon -R "$dest"; fi
install -m 0644 shike-sync.service "$unit"
if command -v restorecon >/dev/null; then restorecon "$unit"; fi
systemctl daemon-reload
systemctl start shike-sync.service
for ((i=0; i<20; i++)); do
    if health=$(curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:4173/api/health 2>/dev/null) &&
        [[ $health == *'"service":"shike-sync"'* && $health == *'"registration":"closed"'* ]] &&
        systemctl is-active --quiet shike-sync.service; then
        systemctl enable shike-sync.service
        echo "$health"
        echo '拾课本机启动成功，已设开机启动。仅监听 127.0.0.1:4173，尚未开放公网访问。'
        exit 0
    fi
    sleep 1
done
echo '服务健康检查未通过，未设置开机启动。'
systemctl --no-pager -l status shike-sync.service || true
exit 1
