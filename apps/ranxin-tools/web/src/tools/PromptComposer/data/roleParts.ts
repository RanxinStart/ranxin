import type { RoleGroup, RolePart } from "../types";

/** 四组共 30 个部位，迁移自工作台原型 prompt-composer/html/v1/index.html */
export const ROLE_GROUPS: readonly RoleGroup[] = [
  {
    id: "head",
    name: "头部与面容",
    hint: "身份识别的核心",
    parts: [
      { id: "hairStyle", name: "发型", def: 1, ph: "长度 / 刘海 / 束法" },
      { id: "hairColor", name: "发色", def: 1, ph: "主色 / 渐变 / 高光" },
      { id: "faceShape", name: "脸型与轮廓", def: 1, ph: "圆润 / 尖锐 / 下颌线" },
      { id: "eyes", name: "眼睛与瞳孔", def: 1, ph: "眼型 / 瞳色 / 睫毛" },
      { id: "brows", name: "眉毛", def: 1, ph: "形状 / 粗细 / 颜色" },
      { id: "noseMouth", name: "鼻与唇", def: 1, ph: "鼻型 / 唇形 / 唇色" },
      { id: "expression", name: "表情与神态", def: 1, ph: "情绪 / 眼神 / 嘴型" },
      { id: "skin", name: "肤色与肤质", def: 1, ph: "冷暖 / 明度 / 质感" },
      { id: "makeup", name: "妆容", def: 1, ph: "眼影 / 腮红 / 唇妆" },
      { id: "ageVibe", name: "年龄感与气质", def: 1, ph: "年龄 / 气质倾向" },
    ],
  },
  {
    id: "outfit",
    name: "服装与配饰",
    hint: "换装重点",
    parts: [
      { id: "top", name: "上装", def: 1, ph: "款式 / 领型 / 长度" },
      { id: "bottom", name: "下装", def: 1, ph: "裤装 / 裙装 / 长度" },
      { id: "outer", name: "外套与披风", def: 1, ph: "有无 / 版型 / 长度" },
      { id: "shoes", name: "鞋袜", def: 1, ph: "鞋型 / 跟高 / 袜口" },
      { id: "accessories", name: "配饰", def: 1, ph: "耳饰 / 项链 / 手饰" },
      { id: "headwear", name: "头饰与发饰", def: 1, ph: "发夹 / 帽子 / 头纱" },
      { id: "fabric", name: "材质与纹理", def: 1, ph: "棉布 / 皮革 / 蕾丝" },
      { id: "palette", name: "服装配色", def: 1, ph: "主色 / 辅色 / 点缀" },
      { id: "pattern", name: "图案与纹样", def: 1, ph: "条纹 / 印花 / 刺绣" },
    ],
  },
  {
    id: "body",
    name: "身体与姿态",
    hint: "体态与镜头",
    parts: [
      { id: "body", name: "体型与比例", def: 1, ph: "身高 / 头身比 / 曲线" },
      { id: "pose", name: "姿势与动作", def: 1, ph: "站立 / 坐姿 / 动态" },
      { id: "hands", name: "手部与手势", def: 1, ph: "手势 / 持物 / 手指" },
      { id: "direction", name: "朝向与视线", def: 1, ph: "正面 / 侧身 / 回眸" },
      { id: "framing", name: "构图与景别", def: 1, ph: "全身 / 半身 / 特写" },
    ],
  },
  {
    id: "render",
    name: "画面与风格",
    hint: "画法来源",
    parts: [
      { id: "lineart", name: "线条与笔触", def: 2, ph: "粗细 / 流畅度 / 草图感" },
      { id: "coloring", name: "上色方式", def: 2, ph: "平涂 / 厚涂 / 水彩" },
      { id: "shading", name: "光影与明暗", def: 2, ph: "光源 / 对比 / 高光" },
      { id: "detail", name: "细节密度", def: 2, ph: "繁复 / 概括 / 简化方式" },
      { id: "background", name: "背景与环境", def: 1, ph: "纯色 / 场景 / 虚化" },
      { id: "props", name: "道具与手持物", def: 1, ph: "武器 / 乐器 / 无" },
    ],
  },
];

export const STYLE_PARTS: readonly string[] = ["lineart", "coloring", "shading", "detail"];

export const ALL_ROLE_PARTS: readonly RolePart[] = ROLE_GROUPS.flatMap((group) => [...group.parts]);

export const DEFAULT_TEMPLATE = [
  "照上传顺序，将两张参考图片分别称为图1、图2。",
  "以图1的角色为主体，按下面「部位归属」逐项取用参考图，把两张图的部位组合成同一个角色，生成一张独立图片。",
  "",
  "【部位归属】{{COUNT}}",
  "{{PARTS}}",
  "",
  "【取用规则】",
  "① 标注「图1」的部位：完整保留图1的形态、比例、配色、材质与辨识细节，不重新设计。",
  "② 标注「图2」的部位：只取图2中该部位的设计与画法，换到图1的角色身上；不改变图1的身份、脸型与整体辨识度，不把主体变成图2中的角色。",
  "③ 跨图组合的部位统一透视、比例、光源方向与画风，让所有部位看起来属于同一个角色，而不是拼接。",
  "④ 只替换标注为图2的部位，其余保持图1原样，不额外增删元素、不改动未被点名的部位。",
  "",
  "【输出要求】",
  "单张完整画面，不拼接、不做对比排版、不额外添加文字、水印或边框。直接依据参考图生成，无需解释或确认。",
  "{{EXTRA}}",
].join("\n");

export const ROLE_STORAGE_KEY = "ranxin.promptComposer.v1";
