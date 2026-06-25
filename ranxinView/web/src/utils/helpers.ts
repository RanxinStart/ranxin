/**
 * Slugify text — supports ASCII and CJK characters.
 * CJK characters are kept as-is; ASCII is lowercased and kebab-cased.
 */
export function slugify(text: string): string {
  let result = '';
  let lastWasDash = true;

  for (const c of text) {
    if (/[a-zA-Z0-9-]/.test(c)) {
      result += c.toLowerCase();
      lastWasDash = false;
    } else if (c === '_' || c === ' ') {
      if (!lastWasDash) {
        result += '-';
        lastWasDash = true;
      }
    } else if (isCJK(c)) {
      result += c;
      lastWasDash = false;
    } else if (!lastWasDash) {
      result += '-';
      lastWasDash = true;
    }
  }

  return result.replace(/-+$/, '');
}

function isCJK(c: string): boolean {
  const code = c.charCodeAt(0);
  return (code >= 0x4e00 && code <= 0x9fff) ||
         (code >= 0x3400 && code <= 0x4dbf) ||
         (code >= 0xf900 && code <= 0xfaff);
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
