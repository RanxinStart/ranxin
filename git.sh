#!/bin/bash

# Ranxin Dimension - 批量 Git 同步工具

PROJECTS=(
    "."                     # 主仓库
    "ranxinView"            # 视觉展示舱
    "ranxin-agent-memory"   # 记忆中枢
    "ranxin-tools"          # 效率工具百宝箱
)

# 颜色定义
RESET='\033[0m'
BOLD='\033[1m'
CYAN='\033[38;5;51m'
GREEN='\033[38;5;46m'
YELLOW='\033[38;5;226m'
RED='\033[38;5;196m'
BLUE='\033[38;5;39m'
WHITE='\033[38;5;231m'
GRAY='\033[38;5;244m'

draw_header() {
    clear
    echo -e "${CYAN}${BOLD}"
    echo -e "      ____ _ _     ____                  "
    echo -e "     / ___(_) |_  / ___| _   _ _ __   ___"
    echo -e "    | |  _| | __| \___ \| | | | '_ \ / __|"
    echo -e "    | |_| | | |_   ___) | |_| | | | | (__ "
    echo -e "     \____|_|\__| |____/ \__, |_| |_|\___|"
    echo -e "                         |___/            "
    echo -e "${RESET}"
    echo -e "  ${CYAN}>>> Ranxin Dimension - 批量 Git 同步工具 <<<${RESET}\n"
}

pause() {
    echo ""
    read -p "$(echo -e ${GRAY}按任意键返回主菜单...${RESET})" -n 1 -r
}

check_status() {
    draw_header
    echo -e "${YELLOW}>>> 批量检测状态...${RESET}\n"
    for dir in "${PROJECTS[@]}"; do
        if [ -d "$dir" ]; then
            if [ "$dir" == "." ]; then
                echo -e "${CYAN}=== 节点: 主仓库 (Root) ===${RESET}"
            else
                echo -e "${CYAN}=== 节点: ${dir} ===${RESET}"
            fi
            
            # 打印简略的状态 (M, A, D 等)
            git -C "$dir" status -s
            
            # 检查是否有未 push 的 commit (对比远端追踪分支)
            LOCAL=$(git -C "$dir" rev-parse @ 2>/dev/null)
            REMOTE=$(git -C "$dir" rev-parse @{u} 2>/dev/null)
            BASE=$(git -C "$dir" merge-base @ @{u} 2>/dev/null)

            if [ -z "$REMOTE" ]; then
                echo -e "${RED}[!] 暂无远程分支关联${RESET}"
            elif [ "$LOCAL" == "$REMOTE" ]; then
                echo -e "${GREEN}[OK] 已与远程同步。${RESET}"
            elif [ "$LOCAL" == "$BASE" ]; then
                echo -e "${YELLOW}[!] 发现需要 Pull 的更新！${RESET}"
            elif [ "$REMOTE" == "$BASE" ]; then
                echo -e "${RED}[!] 发现需要 Push 的提交！${RESET}"
            else
                echo -e "${RED}[!] 发现分支分叉 (Diverged)！需要手动合并。${RESET}"
            fi
            echo ""
        fi
    done
    pause
}

pull_all() {
    draw_header
    echo -e "${YELLOW}>>> 批量拉取 (Pull) 最新代码...${RESET}\n"
    
    echo -e "${CYAN}=== 1. 拉取主仓库 ===${RESET}"
    git pull
    
    echo -e "\\n${CYAN}=== 2. 同步子模块 (Submodules) ===${RESET}"
    # 同步 .gitmodules 中配置的 URL/分支变更（如修改了 branch 字段）
    git submodule sync --recursive
    # 关键：--remote 让子模块跟踪 .gitmodules 里 branch 字段对应的分支尖端
    #          （默认不加 --remote 时，会回退到主仓库记录的 commit SHA）
    git submodule update --init --remote --recursive --merge
    
    echo -e "\\n${GREEN}批量拉取完成！${RESET}"
    pause
}

push_all() {
    draw_header
    echo -e "${YELLOW}>>> 批量推送 (Push) 代码...${RESET}\n"
    
    echo -e "${GRAY}注意：为保证依赖关系正确，将优先推送子模块。${RESET}\n"
    
    # 必须先推送子模块，再推送主仓库
    for dir in "${PROJECTS[@]}"; do
        if [ "$dir" != "." ] && [ -d "$dir" ]; then
            echo -e "${CYAN}=== 推送子模块: ${dir} ===${RESET}"
            git -C "$dir" push
            echo ""
        fi
    done
    
    echo -e "${CYAN}=== 推送主仓库 ===${RESET}"
    git push
    echo ""
    
    echo -e "${GREEN}批量推送完成！${RESET}"
    pause
}

while true; do
    draw_header
    echo -e "  ${WHITE}请选择操作指令：${RESET}\n"
    echo -e "  ${BLUE}  1.${RESET} 🔍 批量检测状态 (Status)"
    echo -e "  ${GREEN}  2.${RESET} ⬇️  批量拉取代码 (Pull)"
    echo -e "  ${YELLOW}  3.${RESET} ⬆️  批量推送代码 (Push)"
    echo -e "  ${RED}  4.${RESET} 🚪 退出\n"
    
    read -p "  [Git@Dimension] ~ $ " opt
    
    case $opt in
        1) check_status ;;
        2) pull_all ;;
        3) push_all ;;
        4) echo -e "\n  ${GREEN}连接已断开，祝你有个美好的一天！${RESET}\n"; exit 0 ;;
        *) echo -e "\n  ${RED}未识别的指令。${RESET}"; sleep 1 ;;
    esac
done
