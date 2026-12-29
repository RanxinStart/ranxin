<script setup lang="ts">
import { ref } from "vue";
import type { RuleDesign } from "@/types/rules";

defineProps<{ design: RuleDesign }>();
const selected = ref(0);
const errors = ref(false);
const instant = ref(false);
const steps = ["接收文件", "验证格式", "生成摘要"];
const outputs = ["收到 12 份输入", "11 份通过，1 份缺少字段", "生成 11 份可读摘要"];
</script>
<template>
  <div id="design-preview" class="report" :class="{ instant }">
    <b>RESEARCH / {{ design.title }}</b>
    <h2>批处理任务 · 本机排查清单</h2>
    <p id="design-reference">{{ design.usage?.summary }} {{ design.subtitle }}</p>
    <section v-for="(s, i) in design.gallery?.samples" :id="'design-sample-' + s.id" :key="s.id">
      <h3>0{{ i + 1 }}　{{ s.title }}</h3>
      <p>{{ s.basis }}　{{ s.description }}</p>
      <div v-if="i === 0" class="row">
        <strong>12 <small>总任务</small></strong><strong class="pass">11 <small>完成</small></strong
        ><strong class="fail">1 <small>需补充</small></strong>
      </div>
      <div v-if="i === 0" class="composition"><span>完成 11</span><span>1</span></div>
      <div v-else-if="i === 1">
        <p>接收 12 份　→　校验通过 11 份　→　输出 11 份摘要</p>
        <div class="row">
          <button
            type="button"
            v-for="(step, j) in steps"
            :key="step"
            :aria-pressed="selected === j"
            @click="selected = j"
          >
            0{{ j + 1 }} · {{ step }}
          </button>
        </div>
        <p aria-live="polite">节点 {{ selected + 1 }}　{{ outputs[selected] }}</p>
      </div>
      <div v-else-if="i === 2">
        <div v-for="(n, k) in [120, 75]" :key="n" class="bar">
          {{ k ? "并行" : "串行" }} <span :style="{ width: (n / 120) * 100 + '%' }"></span>
          {{ n }} ms
        </div>
      </div>
      <ol v-else-if="i === 3">
        <li v-for="(step, j) in steps" :key="step">
          <code>+{{ [0, 15, 75][j] }} ms</code>　{{ step }} · {{ outputs[j] }}
        </li>
      </ol>
      <div v-else>
        <label><input v-model="errors" type="checkbox"> 仅看异常</label>
        <table>
          <thead>
            <tr>
              <th>范围</th>
              <th>状态</th>
              <th>证据</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!errors">
              <td>01–11</td>
              <td class="pass">通过</td>
              <td>已生成摘要</td>
            </tr>
            <tr>
              <td>12</td>
              <td class="fail">需补充</td>
              <td>缺少标题</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section id="design-motion">
      <label><input v-model="instant" type="checkbox"> 关闭过渡</label>　{{
        design.gallery?.motion.description
      }} <button type="button" @click="selected = (selected + 1) % 3">切换节点</button>
      {{ steps[selected] }}
    </section>
    <section id="palette">
      <h3>色板</h3>
      <div class="row">
        <code v-for="p in design.palette" :key="p.value"
          ><i :style="{ background: p.value }"></i>{{ p.label }} {{ p.value }}</code
        >
      </div>
    </section>
    <section id="typography">
      <h3>字体层次</h3>
      <p v-for="t in design.typography" :key="t.label">
        <span :class="t.role">{{ t.sample }}</span>　{{ t.reason }}
      </p>
    </section>
  </div>
</template>
<style scoped>
.report {
  background: #0f1115;
  color: #e6e9ee;
  font:
    14px / 1.6 "Segoe UI",
    "Microsoft YaHei",
    sans-serif;
  padding: clamp(14px, 3vw, 32px);
  border-radius: 12px;
}
h2,
#typography p:first-of-type span {
  font-size: 28px;
  font-weight: 600;
}
h3 {
  font-size: 18px;
  font-weight: 600;
}
p,
small {
  color: #a9b2c0;
  margin: 8px 0 14px;
}
b,
code {
  color: #5b9dff;
  font:
    12px Consolas,
    monospace;
}
section {
  border-top: 1px solid #313741;
  margin-top: 20px;
  padding-top: 16px;
  scroll-margin-top: 80px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
strong,
button {
  padding: 12px 16px;
  border-radius: 12px;
  background: #181b21;
  border: 1px solid #313741;
}
strong,
.row button {
  flex: 1;
  min-width: min(9rem, 100%);
  max-width: 24rem;
}
strong {
  font-size: 30px;
  color: #5b9dff;
  border-left: 3px solid currentColor;
}
small {
  font-size: 13px;
}
.pass {
  color: #3fb88a;
}
.fail {
  color: #e8a33d;
}
button {
  cursor: pointer;
  transition:
    background 150ms,
    border-color 150ms;
}
button[aria-pressed="true"] {
  background: #202c40;
  border-color: #5b9dff;
}
button:hover,
tr:hover {
  background: #272c36;
}
.bar {
  display: grid;
  grid-template-columns: 3em 1fr 5em;
  gap: 10px;
  align-items: center;
  margin: 10px 0;
}
.bar span {
  height: 12px;
  background: #a78bfa;
  border-radius: 4px;
}
.bar + .bar span {
  background: #3fb88a;
}
li {
  border-left: 1px solid #313741;
  padding: 8px 12px;
}
li:before {
  content: "●";
  color: #5b9dff;
  margin: 0 10px 0 -17px;
}
table {
  width: 100%;
  text-align: left;
}
th,
td {
  padding: 8px;
  border-bottom: 1px solid #313741;
}
i {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 5px;
  border: 1px solid #313741;
}
.mono {
  font:
    12px Consolas,
    monospace;
}
.instant button {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  button {
    transition: none;
  }
}
.composition {
  display: flex;
  margin-top: 14px;
  color: #0f1115;
  font-weight: 600;
  text-align: center;
}
.composition span {
  flex: 11;
  background: #3fb88a;
  border-radius: 6px 0 0 6px;
}
.composition span + span {
  flex: 1;
  background: #e8a33d;
  border-radius: 0 6px 6px 0;
}
</style>
