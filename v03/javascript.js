'use strict';

// Parse one declaration into a tree of pure operations. Source text is never
// passed to the JS runtime as code, even for a single expression.
const comparisons = new Map([
  ['<', (a, b) => a < b], ['>', (a, b) => a > b],
  ['<=', (a, b) => a <= b], ['>=', (a, b) => a >= b],
  ['===', (a, b) => a === b], ['!==', (a, b) => a !== b],
]);
const reserved = new Set((
  'arguments await break case catch class const continue debugger default delete do else enum ' +
  'eval export extends false finally for function if implements import in instanceof interface ' +
  'let new null package private protected public return static super switch this throw true try ' +
  'typeof var void while with yield'
).split(' '));
const isByte = n => Number.isInteger(n) && n >= 0 && n <= 255;

function tokenize(source) {
  if (typeof source !== 'string' || source.length > 65536) {
    throw new Error('Expected source text of at most 65536 characters');
  }
  const text = source.replace(/\r\n?|[\u2028\u2029]/g, '\n');
  const token = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_$][\w$]*|[0-9]+|===|!==|<=|>=|[<>(){}?:;,]/y;
  const tokens = [];
  let line = 1;
  while (token.lastIndex < text.length) {
    const match = token.exec(text);
    if (!match) throw new Error(`Line ${line}: unsupported token or unterminated comment`);
    const raw = match[0];
    if (/^[\s/]/.test(raw)) {
      line += raw.split('\n').length - 1;
    } else {
      if (tokens.length >= 4096) throw new Error('Source exceeds 4096 tokens');
      tokens.push({ raw, line });
    }
  }
  tokens.push({ raw: '', line });
  return tokens;
}

function readJavaScript(source, name, params, language) {
  if (language !== 'js' && language !== 'ts') throw new Error('Expected js or ts');
  if (!Array.isArray(params) || params.length !== 2 || params[0] === params[1]) {
    throw new Error('Expected two distinct parameter names');
  }
  const [first, second] = params;
  for (const id of [name, first, second]) {
    if (typeof id !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(id) || reserved.has(id)) {
      throw new Error('Expected a valid, non-reserved ASCII identifier');
    }
  }
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos].raw;
  const fail = message => { throw new Error(`Line ${tokens[pos].line}: ${message}`); };
  function take(raw) {
    if (peek() !== raw) return false;
    pos++;
    return true;
  }
  function expect(raw) {
    if (!take(raw)) fail(`expected "${raw}", found "${peek() || 'end of source'}"`);
  }
  function annotation() {
    if (language === 'ts' && take(':')) expect('number');
  }
  function limit(depth) {
    if (depth > 64) fail('nesting exceeds 64 levels');
  }
  function check(expr, type) {
    if (expr.type !== type) fail(`expected ${type} expression`);
    return expr.run;
  }

  function atom(depth) {
    if (take('(')) {
      const inner = expression(depth + 1);
      expect(')');
      return inner;
    }
    if (take(first)) return { type: 'byte', run: (a, b) => a };
    if (take(second)) return { type: 'byte', run: (a, b) => b };
    const raw = peek();
    if (!/^(0|[1-9][0-9]{0,2})$/.test(raw) || !isByte(Number(raw))) {
      fail('expected a parameter, a decimal byte literal or a parenthesized expression');
    }
    const value = Number(raw);
    pos++;
    return { type: 'byte', run: () => value };
  }

  function expression(depth) {
    limit(depth);
    let expr = atom(depth);
    const compare = comparisons.get(peek());
    if (compare) {
      pos++;
      const left = check(expr, 'byte');
      const right = check(atom(depth), 'byte');
      expr = { type: 'boolean', run: (a, b) => compare(left(a, b), right(a, b)) };
    }
    if (!take('?')) return expr;
    const test = check(expr, 'boolean');
    const yes = check(expression(depth + 1), 'byte');
    expect(':');
    const no = check(expression(depth + 1), 'byte');
    return { type: 'byte', run: (a, b) => (test(a, b) ? yes : no)(a, b) };
  }

  function block(depth) {
    expect('{');
    const run = statement(depth);
    expect('}');
    return run;
  }
  function statement(depth) {
    limit(depth);
    const { line } = tokens[pos];
    if (take('return')) {
      if (tokens[pos].line !== line) fail('line break immediately after return');
      const value = check(expression(depth), 'byte');
      expect(';');
      return (a, b) => ({ value: value(a, b), line });
    }
    expect('if');
    expect('(');
    const test = check(expression(depth), 'boolean');
    expect(')');
    const yes = block(depth + 1);
    // Without an else, the next statement must handle every remaining path.
    const no = take('else') ? block(depth + 1) : statement(depth + 1);
    return (a, b, path) => {
      const taken = test(a, b);
      if (path) path.push({line, taken});
      return (taken ? yes : no)(a, b, path);
    };
  }

  take('export');
  expect('function');
  expect(name);
  expect('(');
  expect(first);
  annotation();
  expect(',');
  expect(second);
  annotation();
  expect(')');
  annotation();
  const run = block(0);
  if (peek()) fail('unexpected code after the declaration');
  return (a, b, path) => {
    if (!isByte(a) || !isByte(b)) throw new Error('Expected two unsigned bytes');
    return run(a, b, path);
  };
}

module.exports = { readJavaScript };
