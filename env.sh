#!/bin/bash

# ==========================================
# Ranxin Dimension - Env Vault Wrapper
# ==========================================

ACTION=$1
PASSWORD=$2

if [ -z "$ACTION" ]; then
    echo "============= Ranxin Env Vault ============="
    echo "用法: ./env.sh <lock|unlock|rm> <你的密码>"
    echo "示例: ./env.sh lock mySecret123"
    echo "      ./env.sh unlock mySecret123"
    echo "      ./env.sh rm"
    echo "说明: lock/unlock 用于一键加密/解密所有微服务的 .env 文件"
    echo "      rm 用于删除所有明文 .env（保留 .env.enc），需二次确认"
    echo "============================================"
    exit 1
fi

if [ "$ACTION" = "rm" ]; then
    echo "⚠️  警告: 即将删除所有明文 .env 文件（保留 .env.enc）"
    echo "    搜索范围: 当前仓库下除 .git/node_modules 外的所有 .env / .env.*"
    echo "    此操作不可恢复，请确认你已经执行过 lock 或已备份。"
    read -r -p "确定继续? [y/N] " confirm
    if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
        echo "❌ 已取消删除"
        exit 0
    fi

    echo "🗑️  正在删除明文 .env 文件..."
    find . -type f \( -name ".env" -o -name ".env.*" \) ! -name ".env*.enc" \
        -not -path "*/node_modules/*" -not -path "*/.git/*" -print -delete
    echo "✅ 删除完成"
    exit 0
fi

if [ -z "$PASSWORD" ]; then
    echo "❌ 错误: lock/unlock 需要提供密码"
    exit 1
fi

if [ "$ACTION" != "lock" ] && [ "$ACTION" != "unlock" ]; then
    echo "❌ 错误: 动作只能是 'lock'、'unlock' 或 'rm'"
    exit 1
fi

# 调用我们写好的 Node.js 核心脚本
node scripts/env-vault.js "$ACTION" "$PASSWORD"
