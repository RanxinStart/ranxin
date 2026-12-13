// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/

mod tools;
mod utils;

use tools::game_session::{
    game_channel_connect, game_channel_probe, game_session_detach, game_session_prepare,
};
use tools::vxace_bridge::vxace_bridge_status;
use tools::net_activity::{
    net_activity_clear, net_activity_clear_all, net_activity_overview, net_activity_records,
    net_activity_sessions, net_block_begin, net_block_bind_state, net_block_end,
};

use tools::cirno_mod::commands::{
    cirno_backup_save, cirno_check_port, cirno_connect, cirno_disconnect, cirno_eval,
    cirno_get_actor_equips, cirno_get_actor_skills, cirno_get_actor_states, cirno_get_actors,
    cirno_get_data_armors, cirno_get_data_items, cirno_get_data_skills, cirno_get_data_weapons,
    cirno_get_gold, cirno_get_items, cirno_get_logs, cirno_get_map_blocked, cirno_get_map_grid,
    cirno_get_maps, cirno_get_player, cirno_get_switches_batch, cirno_get_system,
    cirno_get_timers, cirno_get_variables_batch, cirno_patch_actor, cirno_ping, cirno_push_log,
    cirno_restore_save, cirno_scan_ports, cirno_set_actor_equip, cirno_set_actor_skill,
    cirno_set_actor_state, cirno_set_gold, cirno_set_item, cirno_set_switch,
    cirno_set_through, cirno_set_timer, cirno_set_variable, cirno_set_volume, cirno_status,
    cirno_teleport,
    cirno_translate_clear_logs, cirno_translate_export, cirno_translate_export_detail,
    cirno_translate_get_logs,
    cirno_translate_get_rules, cirno_translate_import, cirno_translate_process,
    cirno_translate_set_rules, cirno_translate_toggle_capture, cirno_translate_get_capture_config,
    cirno_translate_clear, cirno_translate_get_status, cirno_get_game_path,
    cirno_get_shortcuts, cirno_set_shortcuts, cirno_take_screenshot,
    cirno_get_screenshots, cirno_clear_screenshots,
    cirno_set_speed, cirno_get_speed_status, cirno_speed_toggle, cirno_speed_off,
    cirno_set_auto_dialog, cirno_get_auto_dialog_status, cirno_auto_dialog_toggle,
    cirno_battle_win, cirno_battle_lose,
    cirno_erase_event, cirno_get_common_events, cirno_get_current_events, cirno_get_self_switches,
    cirno_refresh_events, cirno_set_self_switch, cirno_start_common_event, cirno_start_event,
    cirno_show_system_toast,
    CirnoState,
};
use utils::fs_utils;
use utils::locale;
// ─── 引擎插件宿主 ───
use tools::engine_plugin::commands::{
    engine_plugin_install, engine_plugin_install_plan, engine_plugin_install_state,
    engine_plugin_invoke,
    engine_plugin_list, engine_plugin_probe, engine_plugin_restore, engine_resolve,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    run_main_app();
}

fn run_main_app() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .manage(CirnoState::default())
        .invoke_handler(tauri::generate_handler![
            fs_utils::fs_add_permission,
            fs_utils::fs_copy_dir,
            fs_utils::fs_image_to_base64,
            fs_utils::fs_start_program,
            locale::fs_start_program_with_locale,
            fs_utils::fs_remove_dir,
            fs_utils::fs_clear_dir,
            fs_utils::fs_remove_file,
            fs_utils::fs_check_writable,
            fs_utils::fs_get_image_snapshot,
            fs_utils::open_path,
            fs_utils::seek_game_exe_list,
            // ─── 启动生命周期（prepare / detach / 通道） ───
            game_session_prepare,
            game_session_detach,
            game_channel_probe,
            game_channel_connect,
            // ─── 文件桥诊断（连接/探测已收进 game_session） ───
            vxace_bridge_status,
            // ─── 琪露诺修改器（RPG Maker MV/MZ） ───
            cirno_connect,
            cirno_disconnect,
            cirno_status,
            cirno_ping,
            cirno_eval,
            cirno_get_gold,
            cirno_set_gold,
            cirno_get_player,
            cirno_teleport,
            cirno_set_through,
            cirno_get_maps,
            cirno_get_actors,
            cirno_patch_actor,
            cirno_get_items,
            cirno_set_item,
            cirno_scan_ports,
            cirno_check_port,
            cirno_get_logs,
            // ─── 琪露诺修改器新增 ───
            cirno_get_timers,
            cirno_set_timer,
            cirno_get_system,
            cirno_set_volume,
            cirno_get_variables_batch,
            cirno_set_variable,
            cirno_get_switches_batch,
            cirno_set_switch,
            cirno_get_actor_skills,
            cirno_set_actor_skill,
            cirno_get_actor_equips,
            cirno_set_actor_equip,
            cirno_get_actor_states,
            cirno_set_actor_state,
            cirno_get_data_items,
            cirno_get_data_weapons,
            cirno_get_data_armors,
            cirno_get_data_skills,
            cirno_get_map_grid,
            cirno_get_map_blocked,
            cirno_backup_save,
            cirno_restore_save,
            cirno_push_log,
            // ─── 翻译（导出/导入/中间件） ───
            cirno_translate_export,
            cirno_translate_export_detail,
            cirno_translate_import,
            cirno_translate_process,
            cirno_translate_get_rules,
            cirno_translate_set_rules,
            cirno_translate_get_logs,
            cirno_translate_clear_logs,
            cirno_translate_toggle_capture,
            cirno_translate_get_capture_config,
            cirno_translate_clear,
            cirno_translate_get_status,
            cirno_get_game_path,
            cirno_get_shortcuts,
            cirno_set_shortcuts,
            cirno_take_screenshot,
            cirno_get_screenshots,
            cirno_clear_screenshots,
            cirno_set_speed,
            cirno_get_speed_status,
            cirno_speed_toggle,
            cirno_speed_off,
            cirno_set_auto_dialog,
            cirno_get_auto_dialog_status,
            cirno_auto_dialog_toggle,
            cirno_battle_win,
            cirno_battle_lose,
            // ─── 事件管理 ───
            cirno_get_current_events,
            cirno_get_common_events,
            cirno_start_event,
            cirno_start_common_event,
            cirno_erase_event,
            cirno_refresh_events,
            cirno_get_self_switches,
            cirno_set_self_switch,
            cirno_show_system_toast,
            // ─── 引擎插件（非 MV/MZ 引擎扩展） ───
            engine_plugin_list,
            engine_plugin_probe,
            engine_resolve,
            engine_plugin_invoke,
            engine_plugin_install,
            engine_plugin_install_plan,
            engine_plugin_restore,
            engine_plugin_install_state,
            // ─── 网络活动 ───
            net_block_begin,
            net_block_bind_state, net_block_end,
            net_activity_sessions,
            net_activity_overview,
            net_activity_records,
            net_activity_clear,
            net_activity_clear_all,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
