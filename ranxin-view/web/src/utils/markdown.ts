import { marked } from 'marked';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import markdown from 'highlight.js/lib/languages/markdown';
import yaml from 'js-yaml';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('css', css);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);

marked.use({
  renderer: {
    code({ text, lang }: { text: string; lang?: string }) {
      const validLang = lang && hljs.getLanguage(lang);
      const highlighted = validLang
        ? hljs.highlight(text, { language: lang }).value
        : hljs.highlightAuto(text).value;
      return `<pre><code class="hljs language-${lang || 'plaintext'}">${highlighted}</code></pre>`;
    },
  },
});

/**
 * Resolve relative image/src paths in rendered HTML.
 * - "assets/photo.jpg" → "/api/files/{docSlug}/assets/photo.jpg"
 * - "/raw/ai-docs/xxx/assets/SKILL.md" → "/api/files/ai-docs/xxx/assets/SKILL.md"
 */
export function resolveHtmlAssetPaths(html: string, docSlug: string): string {
  if (!docSlug) return html;
  let result = html;
  // 1. Convert /raw/ paths to /api/files/
  result = result.replace(
    /\/(raw)\/([^"\s]+)/g,
    '/api/files/$2'
  );
  // 2. Convert relative asset paths to /api/files/{docSlug}/...
  result = result.replace(
    /(src|href)="(assets\/[^"]+)"/g,
    `$1="/api/files/${docSlug}/$2"`
  );
  return result;
}

function parseFrontmatter(content: string): { data: Record<string, unknown>; body: string } {
  // Normalize \r\n → \n
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { data: {}, body: content };

  const yamlStr = match[1];
  const body = match[2];

  let data: Record<string, unknown> = {};
  try {
    data = yaml.load(yamlStr) as Record<string, unknown>;
    if (!data) data = {};
  } catch {
    data = {};
  }

  return { data, body };
}

export function parseMarkdown(content: string): { data: Record<string, unknown>; content: string } {
  const { data, body } = parseFrontmatter(content);
  const html = marked(body) as string;
  return { data, content: html };
}

export function parseFrontmatterData(content: string): Record<string, unknown> {
  return parseFrontmatter(content).data;
}
