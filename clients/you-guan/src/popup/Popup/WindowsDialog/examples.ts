import { usePopupWindowsDialog } from "./index";

export async function showWindowsDialogExample() {
  const result = await usePopupWindowsDialog({
    title: "Windows 对话框示例",
    width: 600,
    height: 400,
    showClose: true,
    content:
      "这是一个模拟 Windows 11 风格的对话框组件。它包含了：\n\n1. 标题栏 - 带有最小化、最大化、关闭按钮\n2. 内容区域 - 可以自定义内容\n3. 底部按钮 - 取消和确定按钮\n4. 状态栏 - 显示状态信息\n\n所有元素都按照 Windows 11 的设计风格进行了还原。",
  });

  console.log("对话框结果:", result);
  return result;
}

export async function showConfirmDialog(message: string) {
  const result = await usePopupWindowsDialog({
    title: "确认",
    width: 400,
    height: "auto",
    showClose: false,
    content: message,
  });

  return result?.confirmed;
}

export async function showInfoDialog(title: string, message: string) {
  const result = await usePopupWindowsDialog({
    title,
    width: 500,
    height: "auto",
    content: message,
  });

  return result?.confirmed;
}
