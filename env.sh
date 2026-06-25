#!/bin/bash

# ==========================================
# Ranxin Dimension - Env Vault Wrapper
# ==========================================

ACTION=$1
PASSWORD=$2

if [ -z "$ACTION" ] || [ -z "$PASSWORD" ]; then
    echo "============= Ranxin Env Vault ============="
    echo "用法: ./env.sh <lock|unlock> <你的密码>"
    echo "示例: ./env.sh lock mySecret123"
    echo "说明: 用于一键加密/解密所有微服务的 .env 文件"
    echo "============================================"
    exit 1
fi

if [ "$ACTION" != "lock" ] && [ "$ACTION" != "unlock" ]; then
    echo "❌ 错误: 动作只能是 'lock' 或 'unlock'"
    exit 1
fi

# 调用我们写好的 Node.js 核心脚本
node scripts/env-vault.js "$ACTION" "$PASSWORD"
