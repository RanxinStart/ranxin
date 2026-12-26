# B 站视频下载与字幕总结

## 需求

本任务专门收纳 `bilibili-subtitle-summary` 技能（Ranxin 技能库 v1.2.2）从 B 站下载的视频正片与导出的字幕文件。用户在对话中给出 BV 号或视频链接、明确要求下载或导出字幕时，产物统一落到这里，不再临时找目录。

- 按 `attachments/<BV号>/` 聚合同一视频；正片、字幕（SRT/TXT）与总结（MD）通过名称区分。
- 文件命名保留 yt-dlp 的「标题 + BV 号」形式，便于回溯来源。

## 当前方向

已收录第一条：`attachments/BV1nHkQzMEFB/`（BV1nHkQzMEFB；《孙笑川在2026年做了哪些坏事？（年度总结）》，UP 主「带带将军」，单 P，213 秒，1080P 以内 H.264 + AAC）。

技能运行方式：脚本来自技能包 `scripts/download_video.py`，配置经 `--config` 指向本机已有配置（`credential_path` 指向本机凭据文件），输出目录用 `-o` 指向本任务对应的 `attachments/<BV号>/`，避免写入技能版本缓存。

## 存储与备份

原始图片和 attachments 默认不进入 Git；交付前确认备份。
