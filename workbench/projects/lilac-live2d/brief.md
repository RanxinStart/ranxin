# 银发金瞳 · Live2D 全身模型

## 主线与去噪试验

已选定[第八版 PixiJS](html/v8/index.html)作为后续开发主线，保留第五版的脸型、神态和小幅动作。第八版文件未修改。

第十一版为[银发保色试验](html/v11/index.html)。[拖动对比](html/v11/compare.html)左侧固定为原图，右侧可选第十版的轻柔档、[90% 预缩](images/v11/soft90.png)和[90% 保色](images/v11/locked.png)。本轮 L0 为 0.0003。保色版只把局部明暗变化加回原图，保留 RGB 通道间的差值。动态预览默认使用保色版，混合比例 100%，开启五官保护。[透明版](html/v11/transparent.html)和[素材源码与检查说明](attachments/v11/Lilac-color-v11.zip)一并保留。

第十版使用 [gpt-anime-denoise](https://github.com/CXP-2024/gpt-anime-denoise) 处理第八版底图和酒红衣装，保留原蒙版。打开[动态预览](html/v10/index.html)、[原图去噪对照](html/v10/compare.html)或[透明版](html/v10/transparent.html)。动态预览默认使用轻柔档 72% 混合，开启五官保护。对照页使用未混合的[轻柔](images/v10/gentle.png)和[标准](images/v10/standard.png)结果。另有[对照截图](images/v10/compare.png)与[完整包和处理说明](attachments/v10/Lilac-denoise-v10.zip)。标准档削弱了部分脸颊明暗和服装高光。两档输出均为 1024 × 1536。本机 Chrome 已检查原图切回、动态换装、透明与窄屏。

第九版曾尝试用 SVG 重画前后发与两套衣装，改变了原画笔触和阴影，停止沿此方向迭代。[试验稿](html/v9/index.html)和[矢量素材与源码](attachments/v9/Lilac-SVG-v9.zip)按废稿保存。

## 第八版 · 第五版的 PixiJS 保真试验

以第五版为唯一视觉基准，旧版均保留。打开[交互预览](html/v8/index.html)、[拖动对照](html/v8/compare.html)或[透明版](html/v8/transparent.html)。[制作与测试说明](attachments/v8/README.md)中的文件路径按[源码及复测包](attachments/v8/Lilac-PixiJS-v8.zip)内目录编排。

由 PixiJS 8.24.0 的 WebGL 渲染器绘制原网格，保留第五版原画、着色器形变、表情、动作和换装。未修线。本机 Chrome 离线对比 13 组定姿和 96 帧同步动画，双方透明角色画布导出的每对 PNG 均一致。对照页可复核其中 6 个定姿。未验证跨设备一致性和实时性能。

## 第七版 · 双衣装试用

[离线交互预览](html/v7/index.html) · [十秒动作演示](attachments/v7/Lilac-v7-turn.mp4) · [第五版与第七版对照](images/v7/compare.png) · [动作对照](images/v7/actions.png) · [双衣装](images/v7/outfits.png) · [制作源及审核报告](attachments/v7/Lilac-source-v7.zip) · [运行包](attachments/v7/Lilac-runtime-v7.zip)

基于既有 V4 分层和原画修整，使用 EasyVtuberLive2D 和 THA4 采样制作；酒红以藏蓝分层为基础替换四个服装角色层，两套分别采样与编译。视频前五秒为藏蓝左右转头与眨眼，后五秒为酒红说话与点头。仅供非商业评审试用，非终验。离线预览已验证反复换装及 390 像素宽度。

硬性未通过：藏蓝 P1.5 精修尝试后长后发 back_hair_00 仍有 75 处封闭空隙；全部填满影响飘发观感，保留原发缝。两套编译使用未通过边缘精修验收的 PSD，构建报告 edge_stage=null；酒红未做独立边缘验收。两套运行审核的双侧笑眼睫毛面积门限未通过，扩展审核报告 base_audit、双侧 lash、THA4 mismatch 未通过；VTS 模拟通过。视觉终验、完整复现及实际面捕仍待验证。详细报告和限制见制作源包。新作品登记为待评议废稿，既有版本状态保持不变。

## 当前候选与试作

- 保留历史候选 A [第一版 · Live2D](html/v1/index.html) 和候选 B [第五版 · WebGL](html/v5/index.html)。两版按草稿保留。18 个文件另有已核对 SHA-256 的副本，位于 F:/Live2D-Backups/Lilac-v1-v5-candidates-20261221。
- [第六版 · 转面与光影](html/v6/index.html) 待评议。建议先选择「特写」和「转面」，再切到「半身」查看两侧长发回摆。另有[透明版](html/v6/transparent.html)、[16 秒演示](attachments/v6/Lilac-v6.mp4)、[第五版与第六版对照](images/v6/compare.png)和[转头与俯仰九宫格](images/v6/grid.png)。
- 第六版从 THA4 提取 81 组姿态，另用 64 组验证，在第五版的原图和 WebGL 网格上校准鼻尖、眼睛、面颊与下巴。中立静帧与第五版同机位输出一致。新增动态光影和两条五段发丝弹簧链，保留换装。适合轻侧转。THA4 权重为 CC BY-NC 4.0，按非商业评审使用。参见[控制参数与制作说明](attachments/v6/README.md)和[网页、源码与动作数据](attachments/v6/Lilac-v6.zip)。

## 第一版用途和选型

依照用户提供的银发金瞳全身立绘，交付可调整的纯 Live2D 模型。沿用白花发饰、海军蓝连衣裙、金色纹样及原图构图。预览使用 PSD2Live 导出的本地播放器，中文控件可切换全身和半身。

## 交付与复现

- [交互预览](html/v1/index.html) · [问候短片](attachments/v1/Lilac.mp4) · [六姿态](images/poses-v1.png)
- [完整交付包](attachments/v1/Lilac.zip) · [运行包](attachments/v1/Lilac-runtime.zip) · [可编辑源工程](attachments/v1/Lilac.psd2live)
- [流程、版本与验证限制](attachments/v1/README.md)

以原图、补画的后发、着装底层与透明人物为输入，按锚点拆分并保留 28 个源图层。在 PSD2Live 4.0.0 通过本机 MCP 建模、返修，回读工程后渲染。完整交付包中的 Recipe 可在空白副本内复跑。独立复跑的 PSD 和默认姿态 PNG 与首次交付哈希一致。全包解压后校验 47 个文件，运行包引用完整。导出器存在 ID 缩写、图集和姿态校验提示，未用官方 Cubism Editor、Core 或 VTube Studio 验收。

本轮生成产物按工作台规则登记为待评议废稿，保留实际文件。图片和附件默认不入 Git，未进行外部备份。

## 第一版封存和动作研究

第一版的工作台项目已整体备份到 F:/Live2D-Backups/Lilac-v1-20261221/，18 个文件解压后逐个核对哈希。保留原版作品。v2 目录仅收录新做的实验，不替换第一版。参见[同参视频](attachments/v2/compare.mp4)、[实验工程](attachments/v2/Lilac-Study.psd2live)、[研究记录和教程索引](attachments/v2/motion-study.md)。工程使用固定发饰及局部前倾校正，仍需精修领口发丝。B 站字幕工具缺少凭据路径，本轮未使用字幕逐字稿。

## 第二版 · 双衣装与大动作

[离线交互预览](html/v2/index.html) · [同机位双衣装短片](attachments/v2-release/Lilac-v2.mp4) · [六姿态](images/v2-release/angles.png) · [全身对照](images/v2-release/duo.png)

[完整包](attachments/v2-release/Lilac-v2.zip) · [运行包](attachments/v2-release/Lilac-runtime-v2.zip) · [PSD2Live 源工程](attachments/v2-release/Lilac.psd2live) · [操作及换装说明](attachments/v2-release/README.md)

前倾局部调整头肩与腰线，补画垂发和被手臂遮挡的衣身。沿用使用者原图的角色设计，增加酒红礼服验证换装。ParamOutfit 在 0 和 1 间切换。完整包附四部件模板与新增档位脚本，第三套混搭用独立副本验证。已提取并参考 BV15x4y127Gp 的前倾与头发蒙皮字幕。第一版备份哈希复核通过，研究工程单独保留。

完整包 69 个文件、运行包 20 个文件已逐个校验。干净目录复跑得到一致的 PSD 和默认渲染。官方编辑器、Core 及 VTube Studio 尚未验证，导出提示和回读对照见完整包 Report。第二版作品按本机规则登记为待评议废稿，文件保留在上述位置。

## 前倾研究 · 头肩分开控制

[第二版与实验对照](attachments/lean-study/LeanCompare.mp4) · [研究工程](attachments/lean-study/Lilac-LeanStudy.psd2live) · [动作](attachments/lean-study/LeanStudy.motion3.json) · [参考工程及字幕时间点](attachments/lean-study/research.md)

实验新增独立探头参数，错开身体、头、视线和微笑的时序。工程回读和正面前倾帧复核通过。研究副本单独保留，未替换第二版。VirtuaReal 对应源工程未能核实，参考的是公开教学资料。尚需实测面捕和发尾物理。

## 三条视频对应的姿态检查

本次使用前倾研究副本静态渲染，模型、动作和面捕设置均保持原样。图中数值为模型参数。视频未收录到项目。

- [前倾和探头的组合](images/lean-study/qa-lean.png) 对照 [卡米雷特 00:58](https://www.bilibili.com/video/BV1ztWp6dESf/?t=58) 和 [01:58](https://www.bilibili.com/video/BV1ztWp6dESf/?t=118)。A 为默认，B 只开 ParamBodyLean 8.7，C 加上 ParamLeanFollow 0.93。D 只低头 Y −20。E、F 在 C 的基础上同时给头 X ±30 和 Y −20。比较 B、C 可见探头对下巴与衣领间距的影响。建议用 FacePositionZ 驱动前倾，保留身体 Y 的上下起伏。演示中的 ParamBodyDistance 为作者自定义命名。
- [参数分离](images/lean-study/qa-isolate.png) 对照 [小布朗尼 02:19](https://www.bilibili.com/video/BV1vJ4m1E7wm/?t=139) 和 [03:48](https://www.bilibili.com/video/BV1vJ4m1E7wm/?t=228)。A、B、C 的 ParamBodyAngleY 为 −10、0、10。D、E 的 ParamProportion 为 −5、5。F 单独开探头 1。头身比留给风格切换，日常前倾维持 0。第二版导出的物理配置中前后发纵向运动和裙摆纵向运动均引用身体 Y。
- [头部九宫格](images/lean-study/qa-grid.png) 对照 [逐尾鲨 08:45 四角合成](https://www.bilibili.com/video/BV18BVa6CEct/?t=525) 和 [09:52 组合调整](https://www.bilibili.com/video/BV18BVa6CEct/?t=592)。三列头 X −30、0、30，三行头 Y 20、0、−20，身体前倾和探头均关闭。H 已有头顶轮廓变平的现象，G、I 更明显。先修头顶、下颌和远眼透视，然后复验前倾组合下的颈部、衣领与鬓发。四角需要分别处理，白花固定在画面右侧。

第一条核对画面和中文讲解。第二条自动字幕与内容不符，改读画面文字。第三条无接口字幕，检查了分章、编辑器操作和成品展示。这三条均未用于推断特定社团的内部工程结构。

## 第三版 · 九宫格、前倾与换装

第二版工作台快照保存在 F:/Live2D-Backups/Lilac-v2-20261221/Lilac-v2-workbench.zip。已逐项校验 39 份文件。第二版源工程保持原位。

- 打开[交互预览](html/v3/index.html)可手动调节转头、俯仰、歪头、前倾和探头，或看[固定机位动作](attachments/v3/Lilac-v3.mp4)。6.06 秒肩胸前倾，6.19 秒头部跟随，7.45 秒检查下巴到领口的间距。衣装独立于动作。
- [低头对照](images/v3/compare-down.png)与[前倾对照](images/v3/compare-lean.png)均用第二版正式工程与第三版同机位渲染。前倾两排为 8.7，第三版另开探头 0.93。补画发顶和颈部，校正四角的眼口位置、下颌、两侧长发与两套领口。
- [头部九宫格](images/v3/grid.png)、[前倾分解](images/v3/lean.png)、[歪头和长发](images/v3/tilt.png)、[大角度组合](images/v3/extreme.png)、[双衣装](images/v3/duo.png)、[换装动作](images/v3/look.png)。
- [源工程](attachments/v3/Lilac.psd2live)和[完整包](attachments/v3/Lilac-v3.zip)优先用于修改。[运行包](attachments/v3/Lilac-runtime-v3.zip)保留 model3 的全部引用。[制作说明](attachments/v3/README.md)中的相对链接按完整包目录编排。ParamOutfit 取 0 或 1，新增服装可使用四槽模板。
- 已用 PSD2Live 4.0.0 回读源工程和 CMO3，核对 19 项运行引用，检查浏览器预览和新增第三槽的独立副本。仍有 ID 转换、张嘴图层、方向检查、绘制顺序及图集相关导出提示。官方编辑器、Core、VTube Studio 实时面捕尚未验证。

## 第四版 · 脸型和转面光影

独立另存，前三版保持原位。[打开特写](html/v4/index.html) 或看 [8 秒转头视频](attachments/v4/Lilac-v4.mp4)。默认 FaceSweep 只控制转头和视线。第 2 秒为 X −30，第 6 秒为 X +30。选择回眸与前倾可检查复合姿态。

- [三四版同机位](images/v4/compare.png)、[细节](images/v4/detail.png)、[九宫格](images/v4/grid.png)、[前倾](images/v4/lean.png)和[双衣装](images/v4/duo.png)。在原画布 y=235 一行，PSD 脸底透明度达到 128 的宽度由 112 px 调整为 99 px。收窄下颌，修正双眼、鼻尖和嘴的位置，拆分双耳，清理刘海里旧睫毛的残影。
- 增加两侧面颊明暗、鼻影、刘海投影和颈部投影。光影和耳朵绑定头 X 与 Y，脸和颈部分别限制投影范围。[制作说明](attachments/v4/README.md)含游戏动作的抽样分析，文件链接按完整包内目录组织。参考了 Fox Hime Zero 和 BanG Dream! 的动作通道与幅度，未导入游戏素材。
- [原生工程](attachments/v4/Lilac.psd2live)、[完整包](attachments/v4/Lilac-v4.zip)和[运行包](attachments/v4/Lilac-runtime-v4.zip)。PSD2Live 回读了原生工程及 CMO3，已检查 20 项引用、浏览器预览和压缩文件指纹。导出器有 93 条提示，含默认眼部偏移、远耳隐藏、ID 转换及方向校验等。官方 Cubism 和实时面捕尚未实测。

## 第五版 · 原画轻动作

本次改用独立 WebGL 网页。打开[角色控制台](html/v5/index.html)或[透明半身待机](html/v5/transparent.html)。前三版和第四版仍是独立的 Live2D 工程，均已保留。第五版只需支持 WebGL 的浏览器，可离线打开。

- [10 秒无声演示](attachments/v5/Lilac-motion.mp4)和[表情与双衣装画面](images/v5/movement.png)。藏蓝保留最初的五官和面部明暗，酒红使用已有礼服素材。转头幅度约 ±6°，局部绘制眨眼和口型。
- 通过 11 个滑杆或 window.Lilac 控制姿态、眼神、呼吸和发丝。可用跟随鼠标、微笑、点头、模拟说话与透明截图。没有接入麦克风或面捕。[参数说明](attachments/v5/README.md)和[源码包](attachments/v5/Lilac-web-v5.zip)。
- 已用本机 Chrome 检查桌面和窄屏、全身半身特写、衣装切换、半闭眼与闭眼、暂停定姿、透明背景和参数边界。用于小幅正面动作，特写放大及酒红细发遮挡仍受原始贴图分辨率和衣装叠合限制。
