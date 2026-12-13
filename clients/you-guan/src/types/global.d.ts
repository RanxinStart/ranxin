// 全局类型定义文件

// 定义全局可用的类型
declare global {
  // 通用对象类型
  type AnyObject = Record<string, any>;
}

// 这个空导出是必需的，以确保TypeScript将此文件视为模块
export {};
