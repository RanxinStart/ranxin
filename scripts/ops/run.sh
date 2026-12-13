#!/bin/bash
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." || exit 1

# Ranxin Dimension 微服务管理脚本 - 美化版

PROJECTS=(
    "."                     # 总网关
    "infra/ranxin-data"            # 数据基础设施中枢（须先于业务服务启动）
    "apps/ranxin-control"         # 统一控制面
    "apps/ranxin-view"            # 视觉展示舱
    "apps/ranxin-agent-memory"   # 记忆中枢
    "apps/ranxin-skill"
    "apps/ranxin-tools"          # 效率工具百宝箱
)

PROJECT_NAMES=(
    "总网关 (Gateway)"
    "数据基础设施中枢 (ranxin-data)"
    "统一控制面 (ranxin-control)"
    "视觉展示舱 (ranxin-view)"
    "记忆中枢 (ranxin-agent-memory)"
    "技能管理 (ranxin-skill)"
    "效率工具百宝箱 (ranxin-tools)"
)

# 颜色与样式定义
RESET='\033[0m'
BOLD='\033[1m'
DIM='\033[2m'

# 前景色
RED='\033[38;5;196m'
GREEN='\033[38;5;46m'
YELLOW='\033[38;5;226m'
BLUE='\033[38;5;39m'
MAGENTA='\033[38;5;201m'
CYAN='\033[38;5;51m'
WHITE='\033[38;5;231m'
GRAY='\033[38;5;244m'

# 边框字符
T_L="╭"
T_R="╮"
B_L="╰"
B_R="╯"
H_L="─"
V_L="│"

draw_header() {
    clear
    echo -e "${CYAN}${BOLD}"
    echo -e "      ____                  _         __  __      _                     "
    echo -e "     |  _ \ __ _ _ __ __  _(_)_ __   |  \/  | ___| |_ __ _              "
    echo -e "     | |_) / _\` | '_ \\\\ \/ / | '_ \  | |\/| |/ _ \ __/ _\` |             "
    echo -e "     |  _ < (_| | | | |>  <| | | | | | |  | |  __/ || (_| |             "
    echo -e "     |_| \_\__,_|_| |_/_/\_\_|_| |_| |_|  |_|\___|\__\__,_|             "
    echo -e "${RESET}"
    echo -e " ${CYAN}${T_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${T_R}${RESET}"
    echo -e " ${CYAN}${V_L}${RESET}         ${BOLD}${WHITE}Ranxin Dimension - 微服务管理控制台${RESET}          ${CYAN}${V_L}${RESET}"
    echo -e " ${CYAN}${B_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${B_R}${RESET}"
    echo ""
}

print_info() { echo -e "${BLUE}[ INFO ]${RESET} $1"; }
print_success() { echo -e "${GREEN}[  OK  ]${RESET} $1"; }
print_warn() { echo -e "${YELLOW}[ WARN ]${RESET} $1"; }

pause() {
    echo ""
    read -p "$(echo -e ${GRAY}按任意键返回主菜单...${RESET})" -n 1 -r
}

# 功能1：一键启动所有服务
start_all() {
    draw_header
    echo -e " ${BOLD}${YELLOW}>>> 启动序列初始化...${RESET}\n"
    
    for i in "${!PROJECTS[@]}"; do
        dir="${PROJECTS[$i]}"
        name="${PROJECT_NAMES[$i]}"
        
        echo -e " ${CYAN}${T_L}${H_L} 正在启动: ${WHITE}${name} ${CYAN}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${RESET}"
        if [ -d "$dir" ] && { [ -f "$dir/docker-compose.yml" ] || [ -f "$dir/docker-compose.yaml" ]; }; then
            cd "$dir" || exit
            # 暴力清理该项目下声明过的旧容器，防止改文件夹名导致的 conflict
            containers=$(grep "container_name:" docker-compose.y* 2>/dev/null | awk '{print $2}')
            if [ -n "$containers" ]; then
                docker rm -f $containers 2>/dev/null
            fi
            
            docker compose down 2>/dev/null
            docker compose up -d --build
            cd - > /dev/null
            echo -e " ${CYAN}${B_L}${H_L} ${GREEN}启动指令已下发${RESET}\n"
        else
            echo -e " ${CYAN}${B_L}${H_L} ${RED}失败: 未找到目录或配置${RESET}\n"
        fi
    done
    print_success "所有可用服务启动流程执行完毕！"
    pause
}

# 功能2：检查所有服务状态
check_status() {
    draw_header
    echo -e " ${BOLD}${YELLOW}>>> 获取全节点运行状态...${RESET}\n"
    
    for i in "${!PROJECTS[@]}"; do
        dir="${PROJECTS[$i]}"
        name="${PROJECT_NAMES[$i]}"
        
        # 格式化名称居中
        name_pad=$(printf "%-35s" "$name")
        
        echo -e " ${MAGENTA}${T_L}${H_L}${H_L}${H_L} 节点: ${WHITE}${name_pad} ${MAGENTA}${H_L}${H_L}${H_L}${T_R}${RESET}"
        
        if [ -d "$dir" ] && { [ -f "$dir/docker-compose.yml" ] || [ -f "$dir/docker-compose.yaml" ]; }; then
            cd "$dir" || exit
            # 获取 docker compose ps 输出并缩进处理
            OUTPUT=$(docker compose ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}\t{{.Ports}}" 2>&1)
            
            if [[ -z "$OUTPUT" || "$OUTPUT" == *"No such file or directory"* || $(echo "$OUTPUT" | wc -l) -le 1 ]]; then
                 echo -e " ${MAGENTA}${V_L}${RESET}  ${GRAY}(此节点暂无运行中的容器)${RESET}"
            else
                 # 给 ps 输出加上漂亮的侧边框
                 echo "$OUTPUT" | awk -v v_l="${MAGENTA}${V_L}${RESET}" -v c_t="${WHITE}" -v c_r="${RESET}" '{
                     if(NR==1) {
                         print " " v_l "  " c_t $0 c_r
                     } else {
                         # 简单的颜色区分: Up -> Green, Exit -> Red
                         if ($0 ~ /Up/) {
                             gsub(/Up/, "\033[38;5;46m&\033[0m")
                         }
                         if ($0 ~ /Exit|Exited/) {
                             gsub(/Exit[a-z]*/, "\033[38;5;196m&\033[0m")
                         }
                         print " " v_l "  " $0
                     }
                 }'
            fi
            cd - > /dev/null
        else
            echo -e " ${MAGENTA}${V_L}${RESET}  ${RED}节点离线或配置缺失${RESET}"
        fi
        echo -e " ${MAGENTA}${B_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${H_L}${B_R}${RESET}\n"
    done
    
    pause
}

# 功能3：选择项目重启
restart_project() {
    draw_header
    echo -e " ${BOLD}${YELLOW}>>> 节点控制台 - 重启/重建${RESET}\n"
    
    echo -e "    ${WHITE}请选择需要操作的节点：${RESET}"
    echo ""
    for i in "${!PROJECT_NAMES[@]}"; do
        printf "    ${CYAN}[%d]${RESET} %s\n" $((i+1)) "${PROJECT_NAMES[$i]}"
    done
    echo ""
    printf "    ${RED}[0]${RESET} %s\n" "返回主菜单"
    echo ""
    
    read -p "  => 你的选择: " choice
    echo ""
    
    if [[ "$choice" =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "${#PROJECT_NAMES[@]}" ]; then
        idx=$((choice-1))
        dir="${PROJECTS[$idx]}"
        name="${PROJECT_NAMES[$idx]}"
        
        if [ -d "$dir" ] && { [ -f "$dir/docker-compose.yml" ] || [ -f "$dir/docker-compose.yaml" ]; }; then
            echo -e " ${CYAN}${T_L}${H_L} 正在重启: ${WHITE}${name} ${CYAN}${H_L}${H_L}${H_L}${RESET}"
            cd "$dir" || exit
            docker compose down
            docker compose up -d --build
            cd - > /dev/null
            echo -e " ${CYAN}${B_L}${H_L} ${GREEN}操作完成！${RESET}"
        else
            echo -e " ${CYAN}${T_L}${H_L} 正在操作: ${WHITE}${name} ${CYAN}${H_L}${H_L}${H_L}${RESET}"
            echo -e " ${CYAN}${V_L} ${RED}错误: 节点文件不完整${RESET}"
            echo -e " ${CYAN}${B_L}${H_L} ${RED}操作中止${RESET}"
        fi
        pause
    elif [ "$choice" -eq 0 ]; then
        return
    else
        print_warn "无效的输入，已取消。"
        pause
    fi
}

# 主菜单循环
while true; do
    draw_header
    echo -e "  ${WHITE}请选择操作指令：${RESET}\n"
    echo -e "  ${GREEN}  1.${RESET} 🚀 启动所有服务"
    echo -e "  ${BLUE}  2.${RESET} 📊 查看服务状态"
    echo -e "  ${YELLOW}  3.${RESET} 🔄 重启单个服务"
    echo -e "  ${RED}  4.${RESET} 🚪 退出\n"
    
    read -p "  [Ranxin@Dimension] ~ $ " opt
    
    case $opt in
        1) start_all ;;
        2) check_status ;;
        3) restart_project ;;
        4) echo -e "\n  ${GREEN}连接已断开，祝你有个美好的一天！${RESET}\n"; exit 0 ;;
        *) print_warn "未识别的指令。"; sleep 1 ;;
    esac
done
