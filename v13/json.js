'use strict';

// Given a token that rounded to the expected safe integer, check that no
// nonzero digits fell to the right of the decimal point after scaling.
function exactInteger(token) {
  const [mantissa, exponent = '0'] = token.split(/[eE]/);
  const fraction = (mantissa.split('.')[1] || '').length - Number(exponent);
  return fraction <= 0 || !/[1-9]/.test(mantissa.replace('.', '').slice(-fraction));
}

function evaluate(expected, actual) {
  const fail = { valid: false, compact: false, ordered: false, shortEscapes: false, canonical: false };
  if (typeof actual !== 'string' || actual.length > 1_048_576) return fail;
  try {
    JSON.parse(actual); // Check grammar before skipping commas and colons.
  } catch {
    return fail;
  }

  // Read source tokens to retain duplicate keys, numeric key order and escapes.
  const tokens = actual.matchAll(/"(?:\\.|[^"\\])*"|[ \r\n\t]+|[{}[\]]|[^"{}[\],: \r\n\t]+/g);
  let compact = true, ordered = true, shortEscapes = true;
  function next() {
    for (const [token] of tokens) {
      if (/^\s/.test(token)) {
        compact = false;
        continue;
      }
      if (token[0] === '"' && /\\u000[9ad]/i.test(token.replaceAll('\\\\', ''))) shortEscapes = false;
      return token;
    }
  }

  function matches(value, depth) {
    if (depth > 128) return false;
    const token = next();
    if (token === '[') {
      if (!Array.isArray(value)) return false;
      for (const item of value) if (!matches(item, depth + 1)) return false;
      return next() === ']';
    }
    if (token === '{') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const seen = new Set();
      for (const key of Object.keys(value)) {
        const raw = next();
        if (raw[0] !== '"') return false;
        const name = JSON.parse(raw);
        if (seen.has(name) || !Object.hasOwn(value, name)) return false;
        seen.add(name);
        if (key !== name) ordered = false;
        if (!matches(value[name], depth + 1)) return false;
      }
      return next() === '}';
    }
    if (token === ']' || token === '}' || JSON.parse(token) !== value) return false;
    return typeof value !== 'number' || (Number.isSafeInteger(value) && exactInteger(token));
  }

  if (!matches(expected, 0) || next() !== undefined) return fail;
  return { valid: true, compact, ordered, shortEscapes, canonical: actual === JSON.stringify(expected) };
}

exports.evaluate = evaluate;
