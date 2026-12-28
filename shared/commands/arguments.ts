/** Splits user-typed parameters into an argument array. Nothing is ever passed through a shell. */
export function parseArgumentString(value: string): string[] {
  const result: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (const char of value.trim()) {
    if (escaping) {
      current += char;
      escaping = false;
    } else if (char === '\\' && quote === '"') {
      escaping = true;
    } else if ((char === '"' || char === "'") && (!quote || quote === char)) {
      quote = quote ? null : char;
    } else if (/\s/.test(char) && !quote) {
      if (current) result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (escaping) current += '\\';
  if (quote) throw new Error('自定义参数包含未闭合的引号');
  if (current) result.push(current);
  return result;
}

function quoteArgument(value: string): string {
  return value === '' || /[\s"&|<>^]/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
}

/** Joins an argument array into text for display and copying. */
export function formatCommand(executable: string, args: string[]): string {
  return [executable, ...args.map(quoteArgument)].join(' ');
}
