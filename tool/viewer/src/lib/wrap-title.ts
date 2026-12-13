// 标题断行：优先在中文标点 / 斜杠 / 括号后断开，再按可见宽度硬切。
// 图表里没有真实文字测量，所以用 perLine 作为“屏幕宽度”的近似值。
const BREAK_CHARS = /([，。；：、！？,.;:!?/\\|（）()【】\[\]“”"'·—-])/;

export function wrapTitle(text: string, perLine = 9, maxLines = 2): string[] {
  const source = text.trim();
  if (!source || perLine <= 0 || maxLines <= 0) return [];

  const parts = source.split(BREAK_CHARS).filter((part) => part.length > 0);
  const lines: string[] = [];
  let current = '';
  let truncated = false;

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (/^\s+$/.test(part)) continue;

    if (current.length + part.length <= perLine) {
      current += part;
      continue;
    }

    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
    if (current) {
      lines.push(current);
      current = '';
    }

    let rest = part;
    while (rest.length > perLine) {
      lines.push(rest.slice(0, perLine));
      rest = rest.slice(perLine);
      if (lines.length >= maxLines) break;
    }
    if (lines.length >= maxLines) {
      if (rest || index < parts.length - 1) truncated = true;
      break;
    }
    current = rest;
  }

  if (!truncated && current) {
    if (lines.length < maxLines) lines.push(current);
    else truncated = true;
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    truncated = true;
  }
  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > perLine - 1 ? `${last.slice(0, perLine - 1)}…` : `${last}…`;
  }

  return lines;
}
