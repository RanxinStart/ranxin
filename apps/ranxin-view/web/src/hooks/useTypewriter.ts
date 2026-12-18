import { useEffect, useState } from 'react';

interface TypewriterState {
  text: string;
  shown: string;
}

/**
 * 逐字显示文本。用 effect 内的局部游标推进，避免把 displayed 放在依赖里
 * 反复重建定时器，也不在定时器回调里改写 ref。text 变化时先返回空串，
 * 由新定时器从零开始逐字写入；组件卸载时清理定时器，不残留旧进度。
 */
export function useTypewriter(text: string, speed = 50) {
  const [state, setState] = useState<TypewriterState>({ text, shown: '' });

  useEffect(() => {
    if (!text) return;

    let index = 0;
    const timer = setInterval(() => {
      index += 1;
      setState({ text, shown: text.slice(0, index) });
      if (index >= text.length) clearInterval(timer);
    }, speed);

    return () => clearInterval(timer);
  }, [text, speed]);

  return state.text === text ? state.shown : '';
}
