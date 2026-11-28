#!/usr/bin/env bash
# 通过 SSH 签名调用 ranxin-skill 的 HTTP 能力接口。
# 用法：agent-call.sh --list
#       agent-call.sh --register   # 已有密钥时重新登记并获取认领链接
#       agent-call.sh <能力名> ['{"json":"body"}']
#       agent-call.sh export_skill '{"name":"x","version":"1.0.0"}' > x.skill
#       agent-call.sh upload_skill <文件> <版本> <标签> <folder_id>
#       agent-call.sh upload_skill <文件> <版本> <标签> create:项目名
set -euo pipefail

BASE="${RANXIN_SKILL_URL:-https://skill.ranxin.cc}"
# 公钥登记在 Control，不在技能库域名下。
CONTROL="${RANXIN_CONTROL_URL:-https://control.ranxin.cc}"
KEY="${RANXIN_SKILL_KEY:-$HOME/.ranxin/identity}"
KEY_DIR="$(dirname "$KEY")"
PRINCIPAL="${RANXIN_SKILL_PRINCIPAL:-}"
if [ -z "$PRINCIPAL" ] && [ -f "$KEY_DIR/principal" ]; then
  PRINCIPAL="$(tr -d '[:space:]' < "$KEY_DIR/principal")"
fi
NAMESPACE="${RANXIN_SKILL_NAMESPACE:-ranxin-skill}"

b64() { base64 | tr -d '\n'; }
b64url() { base64 | tr '+/' '-_' | tr -d '=\n'; }

if [ "${1-}" = "--list" ]; then
  curl -sS "$BASE/api/agent/openapi.json"
  exit 0
fi

json_field() {
  printf '%s' "$1" | sed -n 's/.*"'"$2"'":"\([^"]*\)".*/\1/p'
}

register_key() {
  if [ ! -f "$KEY" ]; then
    mkdir -p "$KEY_DIR"
    chmod 700 "$KEY_DIR" 2>/dev/null || true
    ssh-keygen -t ed25519 -N "" -C ranxin-agent -q -f "$KEY"
    echo "已在本机生成密钥：$KEY" >&2
  fi
  local pub host os body response keyid principal claim_url
  if [ ! -f "$KEY.pub" ]; then
    ssh-keygen -y -f "$KEY" > "$KEY.pub" 2>/dev/null || true
  fi
  pub="$(cat "$KEY.pub" 2>/dev/null || true)"
  if [ -z "$pub" ]; then
    echo "无法读取公钥：$KEY.pub（私钥可能带口令）" >&2
    exit 1
  fi
  host="$(hostname 2>/dev/null | tr -cd 'A-Za-z0-9._-')"
  os="$(uname -srm 2>/dev/null | tr -cd 'A-Za-z0-9._ -')"
  body="$(printf '{"public_key":"%s","device":{"hostname":"%s","os":"%s"}}' "$pub" "${host:-unknown}" "${os:-unknown}")"
  if ! response="$(curl -sS -X POST "$CONTROL/api/signers/register" \
    -H 'content-type: application/json' -d "$body")"; then
    echo "注册失败：无法连接 $CONTROL" >&2
    exit 1
  fi
  keyid="$(json_field "$response" keyid)"
  principal="$(json_field "$response" principal)"
  claim_url="$(json_field "$response" claim_url)"
  if [ -z "$keyid" ] || [ -z "$principal" ] || [ -z "$claim_url" ]; then
    echo "注册失败（$CONTROL）：$(printf '%s' "$response" | head -c 300)" >&2
    exit 1
  fi
  printf '%s' "$principal" > "$KEY_DIR/principal"
  printf '%s' "$keyid" > "$KEY_DIR/claim"
  PRINCIPAL="$principal"
  cat >&2 <<EOF
已登记本机公钥，等待认领。

  principal: $principal
  认领链接：$claim_url

链接 5 分钟内有效。请打开链接登录并点「确认启用」，
完成后重新运行本命令。私钥只保存在本机，不会上传。
EOF
  exit 1
}

if [ "${1-}" = "--register" ]; then
  register_key
fi

# 没有私钥，或私钥已存在但从未登记（缺 principal 文件），都先走登记。
if [ ! -f "$KEY" ] || [ -z "$PRINCIPAL" ]; then
  register_key
fi

if [ "${1-}" = "upload_skill" ]; then
  FILE="${2:?用法: agent-call.sh upload_skill <文件> <版本> <标签> <folder_id|create:项目名>}"
  VERSION="${3:?缺少版本号}"
  TAGS="${4:?缺少标签}"
  FOLDER="${5:?缺少 folder_id 或 create:项目名}"
  case "$FOLDER" in
    create:*)
      TARGET="/api/agent/upload_skill?version=$VERSION&tags=$TAGS&create_folder=$(printf '%s' "${FOLDER#create:}" | b64url)"
      ;;
    *)
      TARGET="/api/agent/upload_skill?version=$VERSION&tags=$TAGS&folder_id=$FOLDER"
      ;;
  esac
  DIGEST=$(sha256sum "$FILE" | cut -d' ' -f1)
  TYPE='application/octet-stream'
  SOURCE="@$FILE"
else
  NAME="${1:?用法: agent-call.sh <能力名> [JSON 请求体]}"
  BODY="${2-}"
  [ -z "$BODY" ] && BODY='{}'
  TARGET="/api/agent/$NAME"
  DIGEST=$(printf '%s' "$BODY" | sha256sum | cut -d' ' -f1)
  TYPE='application/json'
  SOURCE="$BODY"
fi

# 128 bit 随机 nonce：服务端在验签成功后登记，重复使用会被拒绝。
NONCE=$(openssl rand -hex 16 2>/dev/null || od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
if [ "${#NONCE}" -ne 32 ]; then
  echo "无法生成 128 bit nonce" >&2
  exit 1
fi
CANON="v1|POST|$TARGET|$DIGEST|$(date +%s)|$NONCE"
SIGNATURE=$(printf '%s' "$CANON" | ssh-keygen -Y sign -f "$KEY" -n "$NAMESPACE" - 2>/dev/null)
CANON_B64=$(printf '%s' "$CANON" | b64)
SIG_B64=$(printf '%s' "$SIGNATURE" | b64)

if [ "${1-}" = "export_skill" ]; then
  # 通过临时文件传递响应头：curl 在 Windows 下不认 /dev/stderr 这类路径。
  HEADERS=".rx-headers.$$"
  trap 'rm -f "$HEADERS"' EXIT INT TERM
  curl -sS -X POST "$BASE$TARGET" -D "$HEADERS" \
    -H "content-type: $TYPE" \
    -H "x-rx-principal: $PRINCIPAL" \
    -H "x-rx-canon: $CANON_B64" \
    -H "x-rx-sig: $SIG_B64" \
    --data-binary "$SOURCE"
  cat "$HEADERS" >&2
  exit 0
fi

RESPONSE=".rx-body.$$"
trap 'rm -f "$RESPONSE"' EXIT INT TERM
STATUS=$(curl -sS -X POST "$BASE$TARGET" -o "$RESPONSE" -w '%{http_code}' \
  -H "content-type: $TYPE" \
  -H "x-rx-principal: $PRINCIPAL" \
  -H "x-rx-canon: $CANON_B64" \
  -H "x-rx-sig: $SIG_B64" \
  --data-binary "$SOURCE")
BODY_OUT="$(cat "$RESPONSE")"
# 不自动重登记：刚认领后目录最多 60 秒才刷新，贸然重登记会产生新的 principal。
if [ "$STATUS" = "401" ] && printf '%s' "$BODY_OUT" | grep -q "未知签名者"; then
  echo "提示：若刚在 Control 点过「确认启用」，请等 60 秒再试；若认领链接已过期，运行 --register 重新登记。" >&2
fi
printf '%s\n' "$BODY_OUT"
if [ "$STATUS" -ge 400 ]; then
  exit 1
fi
