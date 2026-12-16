// JSON layout for files the tools write.  Anything that fits on a line stays on one line
// (points, boxes, small objects), so level diffs stay readable; solutions keep one input
// per line.

const WIDTH = 100;

function inline(v) {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  if (v && typeof v === 'object') {
    const parts = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`);
    return parts.length ? `{ ${parts.join(', ')} }` : '{}';
  }
  return JSON.stringify(v);
}

function pretty(v, indent) {
  const one = inline(v);
  if (indent.length + one.length <= WIDTH || !v || typeof v !== 'object') return one;
  const inner = indent + '  ';
  if (Array.isArray(v)) {
    // long lists of points wrap like text rather than one per line
    if (v.every((x) => Array.isArray(x) && x.every((n) => typeof n === 'number'))) {
      const lines = [];
      let line = '';
      for (const x of v.map(inline)) {
        if (line && inner.length + line.length + x.length + 2 > WIDTH) {
          lines.push(line + ',');
          line = '';
        }
        line += (line ? ', ' : '') + x;
      }
      lines.push(line);
      return `[\n${lines.map((l) => inner + l).join('\n')}\n${indent}]`;
    }
    return `[\n${v.map((x) => inner + pretty(x, inner)).join(',\n')}\n${indent}]`;
  }
  const parts = Object.entries(v).filter(([, x]) => x !== undefined);
  return `{\n${parts.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${pretty(x, inner)}`).join(',\n')}\n${indent}}`;
}

export function formatLevel(level) {
  return pretty(level, '') + '\n';
}

export function compactSolution(s) {
  const { inputs = [], ...head } = s;
  const lines = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const ins = inputs.map((e) => `    ${JSON.stringify(e)}`).join(',\n');
  return `{\n${lines.join(',\n')},\n  "inputs": [${inputs.length ? `\n${ins}\n  ` : ''}]\n}\n`;
}
