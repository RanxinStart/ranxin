#!/usr/bin/env bash
# 通过 SSH 签名调用 ranxin-skill 的 HTTP 能力接口。
# 用法：agent-call.sh [--service skill|blog|memory] --list
#       agent-call.sh --register   # 已有密钥时重新登记并获取认领链接
#       agent-call.sh <能力名> ['{"json":"body"}']
#       agent-call.sh export_skill '{"name":"x","version":"1.0.0"}' --output x.skill
#       agent-call.sh --prepare <技能名> [版本]
#       agent-call.sh upload_skill <文件> <版本> <标签> <folder_id>
#       agent-call.sh upload_skill <文件> <版本> <标签> create:项目名 描述
#       agent-call.sh check_skill <文件>
#       agent-call.sh import_folder_bundle <ZIP 文件> <folder_id> [补用标签]
#       agent-call.sh export_folder_bundle '{"folder_id":"..."}' --output folder.zip
set -euo pipefail

SERVICE=skill
if [ "${1-}" = "--service" ]; then
  SERVICE="${2:?缺少服务标识：skill、blog 或 memory}"
  shift 2
fi
case "$SERVICE" in
  skill)
    BASE="${RANXIN_SKILL_URL:-https://skill.ranxin.cc}"
    NAMESPACE="${RANXIN_SKILL_NAMESPACE:-ranxin-skill}"
    ;;
  blog)
    BASE='https://blog.ranxin.cc'
    NAMESPACE='ranxin-view'
    ;;
  memory)
    BASE='https://memory.ranxin.cc'
    NAMESPACE='ranxin-agent-memory'
    ;;
  *)
    printf '不支持的 Ranxin 服务：%s\n' "$SERVICE" >&2
    exit 2
    ;;
esac
# 公钥登记在 Control，不在技能库域名下。
CONTROL="${RANXIN_CONTROL_URL:-https://control.ranxin.cc}"
KEY="${RANXIN_SKILL_KEY:-$HOME/.ranxin/identity}"
KEY_DIR="$(dirname "$KEY")"
PRINCIPAL="${RANXIN_SKILL_PRINCIPAL:-}"
if [ -z "$PRINCIPAL" ] && [ -f "$KEY_DIR/principal" ]; then
  PRINCIPAL="$(tr -d '[:space:]' < "$KEY_DIR/principal")"
fi

b64() { base64 | tr -d '\n'; }
b64url() { base64 | tr '+/' '-_' | tr -d '=\n'; }

find_python() {
  local candidate
  for candidate in python3 python; do
    if "$candidate" -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  echo '该操作需要可用的 Python 3.9 或更高版本。' >&2
  return 2
}

if [ "${1-}" = "--prepare" ]; then
  if [ "$SERVICE" != "skill" ]; then
    echo '只可从技能库准备技能包。' >&2
    exit 2
  fi
  shift
  PYTHON=$(find_python)
  SIGNING_SHELL="$BASH"
  if command -v cygpath >/dev/null; then
    SIGNING_SHELL=$(cygpath -w "$BASH")
  fi
  exec "$PYTHON" "$(dirname "$0")/prepare-skill.py" "$SIGNING_SHELL" "$@"
fi

if [ "${1-}" = "--list" ]; then
  curl -fsS "$BASE/api/agent/openapi.json"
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

NAME="${1:?用法: agent-call.sh [--service skill|blog|memory] <能力名> [JSON 请求体]}"
case "$NAME" in
  *[!a-z0-9_]*) echo '能力名只能包含小写字母、数字和下划线。' >&2; exit 2 ;;
esac

# 没有私钥，或私钥已存在但从未登记（缺 principal 文件），都先走登记。
if [ ! -f "$KEY" ] || [ -z "$PRINCIPAL" ]; then
  register_key
fi

if [ "$SERVICE" = "skill" ] && [ "$NAME" = "upload_skill" ]; then
  FILE="${2:?用法: agent-call.sh upload_skill <文件> <版本> <标签> <folder_id|create:项目名 描述>}"
  VERSION="${3:?缺少版本号}"
  TAGS="${4:?缺少标签}"
  FOLDER="${5:?缺少 folder_id 或 create:项目名 描述}"
  case "$FOLDER" in
    create:*)
      DESCRIPTION="${6:?新建项目文件夹时必须填写收录范围}"
      TARGET="/api/agent/upload_skill?version=$VERSION&tags=$TAGS&create_folder=$(printf '%s' "${FOLDER#create:}" | b64url)&folder_description=$(printf '%s' "$DESCRIPTION" | b64url)"
      ;;
    *)
      TARGET="/api/agent/upload_skill?version=$VERSION&tags=$TAGS&folder_id=$FOLDER"
      ;;
  esac
  DIGEST=$(sha256sum "$FILE" | cut -d' ' -f1)
  TYPE='application/octet-stream'
  SOURCE="@$FILE"
elif [ "$SERVICE" = "skill" ] && [ "$NAME" = "check_skill" ]; then
  FILE="${2:?用法: agent-call.sh check_skill <文件>}"
  if [ "$#" -ne 2 ] || [ ! -f "$FILE" ]; then
    echo '请指定一个存在的 .skill 文件。' >&2
    exit 2
  fi
  TARGET="/api/agent/check_skill"
  DIGEST=$(sha256sum -- "$FILE" | cut -d' ' -f1)
  TYPE='application/octet-stream'
  SOURCE="@$FILE"
elif [ "$SERVICE" = "skill" ] && [ "$NAME" = "import_folder_bundle" ]; then
  FILE="${2:?用法: agent-call.sh import_folder_bundle <ZIP 文件> <folder_id> [补用标签]}"
  FOLDER="${3:?缺少 folder_id}"
  TAGS="${4-}"
  if [[ ! "$FOLDER" =~ ^[0-9a-fA-F-]{36}$ || ! "$TAGS" =~ ^[a-z0-9,-]*$ || "$#" -gt 4 ]]; then
    echo '文件夹 ID 或补用标签格式无效。' >&2
    exit 2
  fi
  TARGET="/api/agent/import_folder_bundle?folder_id=$FOLDER"
  [ -z "$TAGS" ] || TARGET="$TARGET&fallback_tags=$TAGS"
  DIGEST=$(sha256sum -- "$FILE" | cut -d' ' -f1)
  TYPE='application/zip'
  SOURCE="@$FILE"
else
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

# Keep the response binary until the HTTP status is known.
OUTPUT=''
BINARY_EXPORT=false
if [ "$SERVICE" = "skill" ] && { [ "$NAME" = "export_skill" ] || [ "$NAME" = "export_folder_bundle" ]; }; then
  BINARY_EXPORT=true
  case "$#" in
    1|2) ;;
    4)
      if [ "$3" != "--output" ]; then
        echo "用法：$NAME JSON [--output 文件]" >&2
        exit 2
      fi
      OUTPUT="$4"
      [ -n "$OUTPUT" ] && [ ! -e "$OUTPUT" ] && [ ! -L "$OUTPUT" ] || {
        echo '请选择一个不存在的输出文件路径。' >&2
        exit 2
      }
      ;;
    *) echo "用法：$NAME JSON [--output 文件]" >&2; exit 2 ;;
  esac
fi
if [ -n "$OUTPUT" ]; then
  PYTHON=$(find_python)
  RESPONSE=$(mktemp -- "$(dirname -- "$OUTPUT")/.rx-body.XXXXXXXX")
else
  RESPONSE=$(mktemp .rx-body.XXXXXXXX)
fi
HEADERS="$RESPONSE.headers"
trap 'rm -f "$RESPONSE" "$HEADERS"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
CURL_HEADERS=()
if "$BINARY_EXPORT"; then
  CURL_HEADERS=(-D "$HEADERS")
fi
STATUS=$(curl -sS "${CURL_HEADERS[@]}" -X POST "$BASE$TARGET" -o "$RESPONSE" -w '%{http_code}' \
  -H "content-type: $TYPE" \
  -H "x-rx-principal: $PRINCIPAL" \
  -H "x-rx-canon: $CANON_B64" \
  -H "x-rx-sig: $SIG_B64" \
  --data-binary "$SOURCE")
if [ "$STATUS" -lt 200 ] || [ "$STATUS" -ge 300 ]; then
  if [ "$STATUS" = "401" ] && grep -q "未知签名者" "$RESPONSE"; then
    echo "提示：若刚在 Control 点过「确认启用」，请等 60 秒再试；若认领链接已过期，运行 --register 重新登记。" >&2
  fi
  printf '请求失败（HTTP %s）\n' "$STATUS" >&2
  cat "$RESPONSE" >&2
  exit 1
fi
if "$BINARY_EXPORT"; then
  EXPECTED=$(awk 'tolower($1) == "x-rx-sha256:" { sub(/\r$/, "", $2); hash=$2 } END { print hash }' "$HEADERS")
  ACTUAL=$(sha256sum "$RESPONSE" | cut -d' ' -f1)
  if [[ ! "$EXPECTED" =~ ^[0-9a-f]{64}$ ]] || [ "$EXPECTED" != "$ACTUAL" ]; then
    echo '导出失败：包摘要缺失或不匹配。' >&2
    exit 1
  fi
  if [ -n "$OUTPUT" ]; then
    # 同目录 hard link 原子发布文件，也不会覆盖执行期间新出现的目标。
    "$PYTHON" -c 'import os, sys; os.link(sys.argv[1], sys.argv[2])' "$RESPONSE" "$OUTPUT" ||
      { echo '导出失败：无法创建目标文件。' >&2; exit 1; }
    printf '%s\n' "$OUTPUT"
    exit 0
  fi
  cat "$HEADERS" >&2
fi
cat "$RESPONSE"
