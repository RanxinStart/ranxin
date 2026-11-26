#!/usr/bin/env bash
# 通过 SSH 签名调用 ranxin-skill 的 HTTP 能力接口。
# 用法：capability-call.sh --list
#       capability-call.sh <能力名> ['{"json":"body"}']
#       capability-call.sh export_skill '{"name":"x","version":"1.0.0"}' > x.skill
#       capability-call.sh upload_skill <文件> <版本> <标签> <folder_id>
#       capability-call.sh upload_skill <文件> <版本> <标签> create:项目名
set -euo pipefail

BASE="${RANXIN_SKILL_URL:-https://skill.ranxin.cc}"
KEY="${RANXIN_SKILL_KEY:-$HOME/.ranxin/identity}"
KEY_DIR="$(dirname "$KEY")"
if [ -z "${RANXIN_SKILL_PRINCIPAL:-}" ] && [ -f "$KEY_DIR/principal" ]; then
  RANXIN_SKILL_PRINCIPAL="$(tr -d '[:space:]' < "$KEY_DIR/principal")"
fi
PRINCIPAL="${RANXIN_SKILL_PRINCIPAL:-ranxin}"
NAMESPACE="${RANXIN_SKILL_NAMESPACE:-ranxin-skill}"

b64() { base64 | tr -d '\n'; }
b64url() { base64 | tr '+/' '-_' | tr -d '=\n'; }

if [ "${1-}" = "--list" ]; then
  curl -sS "$BASE/api/capability"
  exit 0
fi

if [ ! -f "$KEY" ]; then
  cat >&2 <<EOF
未找到签名密钥：$KEY

  1. 打开 Ranxin Control（能力签名者页面）
     https://control.ranxin.cc/capability-signers
  2. 右侧表单选「由 Control 生成」，principal 填 "${PRINCIPAL}"，
     映射账号选自己的管理员账号，点「生成并下载」
  3. 把下载到的 ${PRINCIPAL}-identity 放到 $KEY
     （交给我保存也行，告诉我文件下载到哪了）
  4. 重新运行本条命令

私钥只在生成时返回一次，Control 不保存副本。
密钥已在别处时，设置 RANXIN_SKILL_KEY 指向它。
EOF
  exit 1
fi

if [ "${1-}" = "upload_skill" ]; then
  FILE="${2:?用法: capability-call.sh upload_skill <文件> <版本> <标签> <folder_id|create:项目名>}"
  VERSION="${3:?缺少版本号}"
  TAGS="${4:?缺少标签}"
  FOLDER="${5:?缺少 folder_id 或 create:项目名}"
  case "$FOLDER" in
    create:*)
      TARGET="/api/capability/upload_skill?version=$VERSION&tags=$TAGS&create_folder=$(printf '%s' "${FOLDER#create:}" | b64url)"
      ;;
    *)
      TARGET="/api/capability/upload_skill?version=$VERSION&tags=$TAGS&folder_id=$FOLDER"
      ;;
  esac
  DIGEST=$(sha256sum "$FILE" | cut -d' ' -f1)
  TYPE='application/octet-stream'
  SOURCE="@$FILE"
else
  NAME="${1:?用法: capability-call.sh <能力名> [JSON 请求体]}"
  BODY="${2-}"
  [ -z "$BODY" ] && BODY='{}'
  TARGET="/api/capability/$NAME"
  DIGEST=$(printf '%s' "$BODY" | sha256sum | cut -d' ' -f1)
  TYPE='application/json'
  SOURCE="$BODY"
fi

CANON="v1|POST|$TARGET|$DIGEST|$(date +%s)"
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

curl -sS -X POST "$BASE$TARGET" \
  -H "content-type: $TYPE" \
  -H "x-rx-principal: $PRINCIPAL" \
  -H "x-rx-canon: $CANON_B64" \
  -H "x-rx-sig: $SIG_B64" \
  --data-binary "$SOURCE"
echo
