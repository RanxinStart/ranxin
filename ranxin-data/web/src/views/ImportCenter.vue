<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-4">导入中心</h2>
    <p class="text-gray-600 text-sm mb-4">
      支持分片上传（最大 500MB）。SQL 导入事务保护，失败全量回滚。
    </p>
    <!-- TODO: 分片上传 + 导入任务状态 -->
    <div class="bg-white rounded-lg shadow p-6 text-gray-400">
      阶段二实现：分片上传组件 / 断点续传 / 导入进度 / 事务回滚提示
    </div>
  </div>
</template>

<script setup lang="ts">
</script>
