---
title: Live2D Widget 调试踩坑心得
date: 2026-04-18
tags: [Live2D, pixi.js, debug]
category: debug
summary: Live2D Widget 调试过程中遇到的问题及解决方案汇总
status: published
order: 1
---

# Live2D Widget 调试踩坑心得

## 架构规范（已固化）

1. **pixi.js 命名导入**：组件内必须用 `import { A, B } from 'pixi.js'`，禁止 `import * as PIXI`
2. **window.PIXI 全局初始化**：必须在 `src/main.tsx` 中完成，组件内禁止重复赋值
3. **类型声明**：`src/types/window.d.ts` 声明 `window.PIXI` 类型，不使用 `any`

---

## 问题一：水印参数

- 水印是一个 `exp3.json` 表达式文件，通过 `Param56` 参数控制（Add 模式叠加值 1.0）
- 在 `model.internalModel` 就绪后用 `coreModel.setParameterValueByIndex(Param56Idx, 1)` 可以隐藏
- 最终方案是删掉水印相关的文件引用

---

## 问题二：模型动画不播放

**根因**：pixi-live2d-display 需要 `window.PIXI` 全局可用才能驱动内置动画（眨眼、呼吸、Idle 等）

**正确做法**：
1. `src/main.tsx` 中 `import * as PIXI from 'pixi.js'; window.PIXI = PIXI;`
2. 插件内部自己管理 update，**无需传 `ticker` 选项**（实测不传也能跑）

---

## 问题三：获取 internalModel

**根因**：别用 `model.once('modelLoaded')` 回调，`model.internalModel` 在 `await Live2DModel.from()` 返回后**已经可以直接访问**

**踩的坑**：等 modelLoaded 事件再去读 internalModel，但此时 model.internalModel 已经有值了

**正确做法**：
```tsx
const model = await Live2DModel.from(MODEL_PATH);
const internal = model.internalModel as Cubism4InternalModel | undefined;
```

---

## 问题四：参数读写

- 调参数用 `coreModel.getParameterIndex('ParamXX')` 获取索引，再用 `setParameterValueByIndex(idx, value)` 设值
- 不要用 `setParameter("ParamXX", value)`（那是外层 wrapper 的方法，不可靠）

---

## 最终代码要点

```tsx
// src/main.tsx
import * as PIXI from 'pixi.js';
window.PIXI = PIXI;

// 组件内
import { Application, Container, ObservablePoint } from 'pixi.js';

const model = await Live2DModel.from(MODEL_PATH);
const internal = model.internalModel as Cubism4InternalModel | undefined;
const idx = internal.coreModel.getParameterIndex('Param56');
internal.coreModel.setParameterValueByIndex(idx, 1);
```

## 配置常量

- `WIDGET_MULTIPLIER = 10`：倍率，直接改这个调整大小
- `WIDGET_BASE_W = 3`：`基准比例 3`
- `WIDGET_BASE_H = 4`：`基准比例 4 (3:4)`
