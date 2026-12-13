# MTool 翻译文件互操作规范 (MTool Trs Interop)

> 本文档定义 YouGuan 与 MTool 翻译文件的双向互操作契约，所有涉及
> `src/views/tools/cirno-mod/utils/mtoolTrs.ts` 与
> `src/views/games/class/cirno-trs-core.js` 的改动**必须**遵守本规范。
>
> 证据标记：**[实]** = 在真实游戏文件上实测得到；**[推]** = 由结构/字节推断；**[未]** = 未知。
> 实测样本：`E:\EroGame\UT1768324239775\Game`（60 个 data json）、
> `E:\EroGame\UT1768324239669\Game`、`E:\EroGame\RJ386773\Game`（204 个 Map）。

---

## 1. 为什么需要这份规范

MTool 在游戏进程里**原地改写文本缓冲区**：它拿页面上的字符串去查表，key 必须与内存里的
字符串**逐字节相等**才能命中。YouGuan 是"导出 → 人工/机翻 → 导入 → 回写"，key 由自己生成。

因此互操作成功的唯一标准不是"文件能读"，而是**key 能命中**。实测：
一键 `trsNdata.json`（7550 条）与游戏 `data/*.json` 的可翻译 key 集合做逐字节比对，
命中 **6219 条 = 82.4%**；若把 JSON 里所有字符串（含 note/params）都算进去，命中
**6979 条 = 92.4%**。**[实]**

> 结论：MTool 的 key 就是"游戏里的原始字符串 + 首尾空白清理"，中间没有额外的编码/压缩层。
> 只要两边共用同一份 `normalizeKey`，命中率就是 94% 量级（按 YouGuan key 集合口径）。

---

## 2. 文件族与判定

MTool 把翻译文件放在**游戏根目录**（与 `Game.exe` 同级），共 4 类：

| 文件 | 形态 | 内容 | 支持 |
|---|---|---|---|
| `trsNdata.json` | 明文 JSON | 名字 / 术语 / 短句（本样本 7550 条） | ✅ 读 + 写 |
| `TrsData.bin` | 编码二进制 | 正文对话 | ❌ 见 §6 |
| `TrsData_<引擎>_<时间>.bin` | 编码二进制 | 同上，机翻缓存副本（`TrsData_Bing_2023106 101850P.bin`） | ❌ |
| `TrsData.json` | 编码二进制（老版本后缀仍是 .json） | 正文对话 | ❌ |
| `ManualTransFile.json` | 明文 JSON | MTool 手工翻译导出（`{原文: 译文}`，15433 条） | ✅ 读 + 写 |

### 2.1 导入优先级 **[实]**

同一游戏目录可能同时存在多个文件。**按下列顺序尝试，命中即止**：

| 优先级 | 文件 | 实测覆盖率 | 乱码率 | 说明 |
|---|---|---|---|---|
| 1 | `ManualTransFile_translated.json` | **91.8%**（8678/9452） | **0** | 翻译后的导出，质量最好 |
| 2 | `ManualTransFile.json` | 38.3%–91.8%（取决于完成度） | 0 | 待翻译模板或已完成态 |
| 3 | `trsNdata.json` | 577 条（默认）/ 4325 条（开乱码剔除） | 79.9% | 仅作补充，**必须**开「乱码剔除」 |
| — | `TrsData.bin` / `TrsData.json` | 不支持 | — | 见 §5 |

> 依据：`you-guan-diag/INTEROP-REPORT.md` §10.1。`ManualTransFile` 是明文，
> 无需破解 `.bin` 即可拿到正文语料 —— 这是本项目互操作的主路径。

**判定算法**（`detectMtoolFileKind`）**[实]**：

```
首 4 字节 == 99 99 99 98        → 编码容器（后缀 .bin → trsDataBin，否则 trsDataJson）
首字节 == 7B ('{') 或 EF BB BF  → 明文 JSON
  └ 含 "hackVer"   → trsNdata
  └ 文件名含 manualtransfile → manualTransFile
  └ 其它           → plainMap（YouGuan 旧格式 / 手写文件）
```

⚠️ **扁平 map 里可能恰有原文为 `"data"` 的条目**（`ManualTransFile.json` 实测 19893 条中有一个）。
因此 `fromParsed()` 判定「MTool 容器」时不能只看 `typeof o.data === 'string'`，
必须同时满足「有元数据字段（`hackVer`/`gameTitle`/`oriFileName`）」或「`data` 内容以 `{` / `[` 开头」，
否则整个文件会因 `parseDataString` 抛错而导入失败。**[实，已修]**

---

## 3. 明文格式（trsNdata.json）

### 3.1 外层字段表 **[实]**

| 字段 | 样本值 | 说明 |
|---|---|---|
| `hackVer` | `60` | 格式版本 |
| `gameTitle` | `""` | 游戏标题（样本为空） |
| `gameTitleTrs` | `"NoName"` | 标题译文 |
| `versionId` | `30964079` | 版本号（来源 **[未]**） |
| `locale` | `"ja_JP"` | **源**语言 |
| `engine` | `"Baidu"` | 译文引擎（Baidu / Bing / …） |
| `from` / `to` | `0` / `1` | **[未]**，疑似"引擎/语言"方向索引 |
| `oriFileName` | `"b097e36dff97d2a8af8865365bc38c93.json"` | 提取时的原文文件名 |
| `strLength` / `cacheHitLength` | `0` / `0` | **[未]**，样本恒为 0，**不要**当作条数使用 |
| `data` | 长字符串 | **二次序列化**的 `{原文: 译文}` |

### 3.2 二次序列化 **[实]**

`data` 不是对象，是**字符串**，内容是 `JSON.stringify(dict, null, 4)`（4 空格缩进）。
示例（`repr` 化）：

```
"{\n    \"シズク\": \"紫荆\",\n    \"イベント\u3000立ち絵あり\": \"有活动立绘\",\n    ...}"
```

外层同样 4 空格缩进。写回时必须保持这一层嵌套，否则 MTool 读不到。

### 3.3 不是平行数组 **[实]**

`{ori:[...], dst:[...]}` 是**运行时内存**结构（`mvmz.js` 里的 `var trsObj={ori:[],dst:[]}`），
落盘时转成 Map。解析器两种都收（兼容旧导出），写回只写 Map。

### 3.4 key 统计 **[实]**

- 条数 7550；key 长度 min 2 / p50 18 / p90 28 / max 93
- 含 `\n` 的 key：**36 条**（全是道具/装备 `description` 的多行描述）
- 含 `\N[1]` `\V[1]` `\C[1]` 的 key：**0 条**
- 游戏侧字符串含控制码的有 15 个（如 `\C[1]青\C[0]・・・味方のHP、MPを全回復。`），
  MTool **没有**收录它们 → 控制码行属于 MTool 的覆盖盲区 **[实]**

> ⚠️ **重要更正**：对话 key 是**逐行**的，不是"连续 401 合并后用 `\n` 连接"。
> 早期假设不成立：`\n` key 只有 36 条，且都是 description。
> MTool 在 RGSS（RMXP/VX/VX Ace）里确实 `join('\n')`，但在 MV/MZ 走的是按行通道。
> 这直接影响 §7 的命中阶梯设计。

---

## 4. 乱码判定规则

MTool 的译文有大量条目混入 **CJK 扩展A（U+3400–U+4DBF）** 字符（编码/字库转换 bug），
实测 **6035/7550 = 79.9%** 的条目中招，字符全部落在扩展A，**没有**私用区（U+E000–U+F8FF）字符。**[实]**

```
"・・・"                                  → "・䰆㐦㚩㤂㙜・・㟬㹪㐷㴹䐉"
"鉄っぽく加工した木の盾。\nそこまで頑丈ではない。"  → "铁㾤䓏䓗盾不那么结实。\n㖀䮼"
```

**比例分布**（乱码字符数 / 译文长度）**[实]**：

| 区间 | 条目数 |
|---|---|
| 0% | 1515 |
| 0–5% | **0** |
| 5–10% | 44 |
| 10–20% | 571 |
| 20–40% | 2896 |
| ≥40% | 2524 |

**0% 与 ≥5% 之间有干净空隙**，因此阈值取 **2%** 即可，不会误杀正常译文。

规则：

- `detectGarbled(s)` 返回 `{ ratio, garbled }`，`garbled = ratio >= 0.02`
- 默认策略 **skip**：整条丢弃，绝不写回游戏（硬约束）
- 可选策略 **strip**：剔除乱码字符后使用（会丢字，需用户显式勾选，UI 标注"实验"）
- 写回路径（`trApplyCommands`）不感知乱码——乱码在**导入解析阶段**就已经被拦掉

---

## 5. 编码容器（TrsData.bin / TrsData.json）

### 5.1 结构 **[实]**

```
offset 0   99 99 99 98          4 字节魔数
offset 4   04                    版本/类型
offset 5   30 ×32                32 字节 0x30（ASCII '0'）
offset 37  05
offset 38  7B ('{')              疑似明文起点的第一个字节
offset 39+ <高熵字节流>
```

两个**不同游戏、不同年份**的文件（2023 的 `TrsData.bin` 与 2022 的 `TrsData.json`）
前 **69 字节完全一致**，之后分叉。**[实]**

### 5.2 已证明的结论 **[实]**

1. **明文是 `JSON.stringify(obj, null, 4)`**。
   依据：把已知明文假设 `{\n    "hackVer": 60,\n    "gameT` 与密文 XOR，两条文件得到的
   31 字节 keystream **完全相同**（`00 4e ed 81 37 8d 90 81 92 f7 fc 6f da 03 e4 09
   66 3f 8e 64 f6 1c b7 ec 45 17 15 99 9c 9a 7a`），且这 31 字节恰好等于
   `{\n    "hackVer": 60,\n    "gameT` 的长度（分歧点正好落在 `gameTitle` 的值上）。
2. **固定 keystream 的流加密**。同一 keystream 在两条不同文件上复用 → 密钥是硬编码的，
   与游戏无关。
3. **不是压缩 + 简单变换**。密文字节直方图接近均匀（256 个值各 ≈5840 次，
   1.46 MB / 256 ≈ 5700），任何字节双射（XOR 常量 / 加常量 / 位反转 / 单表替换）
   都会保留明文的偏斜分布，实测没有。
4. **不是重复密钥**。lag 1…1024 的等值率全部 ≈0.004（= 1/256，随机水平）。

### 5.3 试过什么（全部失败）**[实]**

| 尝试 | 结果 |
|---|---|
| 跳过 38 字节头，按 UTF-16LE 读，每字取低字节（即 `chr(b+0x3000)`） | 头部 19 字节成立（`0x30` 高字节），正文高字节立刻变成随机 → 不成立 |
| 单字节 XOR 常量 / 加常量 | 直方图仍随机，无 zlib 头 |
| 单表替换（byte bijection） | 分布不匹配（见 5.2.3） |
| 直接 zlib/deflate 解压（各偏移） | 无 `78 01/9C/DA` 头 |
| RC4 短密钥字典（`MTool` / `TrsData` / `0.52.0` 等 17 个候选） | 前 4 字节即不匹配 |
| xorshift32 / glibc LCG，种子 0 / 1 / 魔数 / 文件长度 | 不匹配 |
| 8-bit LCG 递推（穷举 a、b） | 无解 |
| 位反转 / 半字节交换 / 按位轮转 | 结果不是 UTF-8，也不以 `{` 开头 |
| 已知明文攻击（用 `ManualTransFile.json` 重建 15433 条 dict） | 需要 wrapper 全部字段（versionId / oriFileName / strLength…）字节级精确，**[未]** 完成 |

### 5.4 结论

**未破解 [未]**。缺少的是 MTool 的解码算法或密钥（在 `impl.js` 字节码里，本轮无源码）。
`parseMtoolTrsBin()` 因此**显式抛 `MtoolTrsUnsupportedError`**，不猜、不返回半成品。
可用的正文互操作路径是 `ManualTransFile.json`（明文，§3.1 同构）。

---

## 6. key 契约

### 6.1 唯一实现

`src/views/games/class/cirno-trs-core.js` 是**唯一**的 key 规范实现，两处消费：

| 消费方 | 方式 |
|---|---|
| 注入脚本 | `GameItemStart.ts` 用 `?raw` 读取后拼在 `cirno-mod.js` **之前**写入 `www/cirno-mod.js`，挂到 `globalThis.CirnoTrsCore` |
| 前端适配层 | `import '@/views/games/class/cirno-trs-core.js'`（副作用导入）后读 `globalThis.CirnoTrsCore` |

**[PROHIBITED]** 在 TS 侧再写一份 `normalizeKey` / `detectGarbled` / 剪枝规则的副本。

### 6.2 规范化（无损）

```js
normalizeKey(s):
  1. CRLF / CR → LF          （行结构不变）
  2. 去首尾 [\s \u3000 \uFEFF \xA0]
  3. 中间内容一字不改
```

**不做**的事（做了就会掉命中率）：
- 不剥 `\N[1]` `\C[1]` 控制码（游戏里带控制码的字符串就是那个样子）
- 不压缩空格、不做全角转半角、不做 Unicode 归一化（NFKC 会改字形）
- 不 trim 单行（只 trim 整条 key 的首尾）

### 6.3 多行合并

连续**同码**（401 / 405 / 105）的 `parameters[0]` 用 `'\n'` 连接成**一条** key：

```
采集：mergeLines(lines) = lines.join('\n') → normalizeKey(整条)
回写：splitToLines(dst, n)
        行数相等 → 逐行写回
        dst 行数 > n → 多出的行并入最后一行（用 '\n'，不丢字）
        dst 行数 < n → 补空串；但**原本有字的行不清空**（会丢原文）
```

### 6.4 剪枝（`isPrunableKey`）

| 规则 | 正则 |
|---|---|
| 纯数字 | `^[0-9]+$` |
| 32 位字母数字（资源名） | `^[0-9a-zA-Z]{32}$` |
| 38+ 位 hex（GUID/hash） | `^[0-9a-fA-F]{38,}$` |
| `sprintf("` 开头 | `^sprintf\(\s*["']` |
| 无任何文字成分（纯符号/空白） | `hasTextChar()` 为 false |

`hasTextChar` 的"文字"= 拉丁字母 / 数字 / 平假名 / 片假名 / 汉字 / 扩展A / 谚文 / 全角字母数字 / 代理对。
**排除** `・`(U+30FB) `゛`(U+309B) `゜`(U+309C)，这样 `・・・` / `……` 这类纯符号行会被剪掉。

**故意与 MTool 不同的两条** **[实]**：

1. MTool 丢弃 `length < 2`；YouGuan **保留单字**（`男` / `女` / `樹` 是合法的角色名/选项）。
2. MTool 在 MV/MZ 是逐行 key；YouGuan 合并成段。这是产品取舍：合并后机翻质量更高、
   条目数更少（−42%），代价是 MTool 的逐行译文需要走 §7 的"多行拼接"阶梯才能对上。

---

## 7. 双向转换与命中阶梯

### 7.1 导入 MTool → YouGuan

`resolveEntries(gameKeys, mtoolEntries)` 按四级阶梯解析，每级独立计数：

| 级 | 条件 | 计数 |
|---|---|---|
| 1 精确 | `mtool[key]` 非空 | `exact` |
| 2 规范化 | `mtool[normalizeKey(key)]` | `normalized` |
| 3 多行拼接 | key 含 `\n` 且**每一行**都能命中 → 用各行译文 `join('\n')` | `composed` |
| 4 去括号 | key 首尾是成对括号 `（）() 「」『』【】［］[]` → 剥掉后命中 | `loose` |

第 4 级的存在依据 **[实]**：未命中的 key 里，前字符/后字符分布 top 是
`（` 100 次 / `）` 153 次 / `(` 21 次，即 MTool 把括号内的自然语言单独抽出来翻了。

乱码拦截在**命中之后**：`garbledSkipped` / `garbledStripped` 单独统计，`matched` 只算能用的。

### 7.2 导出 YouGuan → MTool

`toMtoolTrs(entries, meta)` 产出 `trsNdata.json`：外层 + `data` 都是
`JSON.stringify(x, null, 4)`，字段顺序与实测原件一致。
`toManualTransFile(entries)` 产出 MTool 手工翻译格式（扁平 `{原文:译文}`）。

**界面只暴露一个导出格式**：`ManualTransFile.json`（`TranslateTab.vue` 里的
`exportFormat` 常量固定为 `manual`）。原因：三种格式本质是同一张键值表，
多一个下拉框只是多一次犹豫；ManualTransFile 无包装层、不随版本漂移，
任何 JSON 编辑器都能改，改完走「选择 JSON」原样导回。
另外两个分支（`youguan` / `mtool`）保留在代码里，改常量的同时把下拉框放回即可恢复。

导出的键集合**固定取本次从游戏导出的原文**，译文按 key 从导入区取 —— 不直接导出导入区，
否则刚导入过别的游戏的翻译表时会产出一份 key 不属于当前游戏的文件。

### 7.3 合并

`mergeTrs(a, b, policy)`，默认 `prefer-nonempty-b`：
a 为空取 b；b 为空保留 a；两者都非空且不同 → 记入 `conflicts` 并保留 a（可切 `prefer-b`）。

---

## 8. 已知边界

| 项 | 状态 |
|---|---|
| `TrsData.bin` / `TrsData.json` 解码 | **[未]** 固定 keystream 流加密，算法/密钥不在可达产物里 |
| `versionId` / `strLength` / `cacheHitLength` 语义 | **[未]**，样本恒 0，写回时保持 0 |
| `from` / `to` 语义 | **[未]**，写回保持 0/1 |
| `TrsData_<engine>_<time>.bin` 与 `TrsData.bin` 是否逐字节相同 | **[实]** 同尺寸 1459669，头部一致；内容是否全同未逐字节比对 |
| MV 与 MZ 的取词差异 | **[推]** 事件指令码相同（401/405/105/102/301/303）；MZ 的 `System.json.terms` 少一层 `basic` 数组，代码按对象/数组双分支处理 |
| 插件自定义数据结构 | **不覆盖**（MTool 靠 7 个 `genXXX()` 逐插件适配，YouGuan 不做） |
| 控制码行（`\C[1]` 等） | MTool 不收录 → 导入时这些 key 一定 `missing`，属正常 |
| 乱码译文的正字法修复 | 只做"剔除"，不做"还原"（还原需要字库映射表，**[未]**） |
