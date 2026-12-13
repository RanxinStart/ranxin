// 琪露诺修改器 — 针对 RPG Maker MV/MZ 引擎
// 通过 Chrome DevTools Protocol (CDP) 接入游戏的 nw.js 进程，
// 执行任意 JS 表达式读写游戏内部对象（$gameParty / $gamePlayer / $gameVariables / $gameSwitches）。
pub mod cdp;
pub mod commands;
