<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-4">SQL 终端</h2>
    <p class="text-gray-600 text-sm mb-4">
      仅允许 SELECT 查询。DROP/TRUNCATE/ALTER/DELETE/INSERT/UPDATE 将被拦截。
    </p>
    <!-- TODO: CodeMirror 语法高亮 + 资产选择 + 结果表格 -->
    <div class="bg-white rounded-lg shadow p-6 text-gray-400">
      阶段二实现：资产选择器 / SQL 编辑器（语法高亮） / 结果表格 / 执行耗时
    </div>
  </div>
</template>

<script setup lang="ts">
</script>
