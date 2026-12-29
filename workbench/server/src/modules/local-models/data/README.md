# WD SwinV2 Tagger V3 简体中文标签

只保留当前登记的 `selected_tags.csv` 使用的词条。离线运行加载 `wd-tags-zh.json`。标签 ID 始终采用原模型的 Danbooru 名称。

| 顺序 | 来源                                                                                                | 固定版本                                   |
| ---- | --------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1    | [人工补充与分级中文名](wd-tags-zh-overrides.json)                                                   | 随本目录版本                               |
| 2    | [ffdkj 中英标签词典](https://github.com/ffdkj/ffdkj-Danbooru_Tag-Chinese-English-Translation-Table) | `bcbe2defd1f29b6ef825d49affea95a3214bf8f0` |
| 3    | [ChinaGPT 中文标签词典](https://github.com/ChinaGPT/a1111-sd-webui-tagcomplete-10w)                 | `b963eedf2582ce6404b5a9c368043eb26fa155b0` |

两份上游词典均标注 MIT 许可，原项目授权声明随文件保留。社区译名可能包含别名、作品原名或机器翻译，角色和专有名词保留常用拼法。升级权重词表时，应重新提取并检查全量覆盖。

更新方法见同模块的 `generate-wd-zh.ts`。提取过程只读取固定版本的标签表文本与上游映射，运行时无需联网。
