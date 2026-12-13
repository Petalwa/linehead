// 零依赖的 JSON Schema 子集校验器。
// 只实现 schema/ 目录实际用到的关键字；未知关键字直接忽略（不静默通过已知关键字）。
// 支持的：$ref(本地指针)、type、enum、const、required、properties、additionalProperties、
// items、minItems、maxItems、minLength、maxLength、pattern、minimum、maximum、
// uniqueItems、allOf、anyOf、oneOf、if/then/else、not。

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeMatches(value, expected) {
  switch (expected) {
    case 'object':
      return isPlainObject(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    default:
      return true;
  }
}

export function displayPath(path) {
  return path === '' ? '(根)' : path;
}

export function showValue(value) {
  const raw = JSON.stringify(value);
  if (raw === undefined) return String(value);
  return raw.length > 60 ? `${raw.slice(0, 57)}...` : raw;
}

function resolveRef(ref, root) {
  if (typeof ref !== 'string' || !ref.startsWith('#')) {
    throw new Error(`不支持的外部 $ref: ${ref}`);
  }
  const pointer = ref.slice(1);
  if (pointer === '' || pointer === '/') return root;
  let node = root;
  for (const rawPart of pointer.split('/').slice(1)) {
    const part = rawPart.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !(part in node)) {
      throw new Error(`$ref 指向不存在的路径: ${ref}`);
    }
    node = node[part];
  }
  return node;
}

/**
 * @returns {{path: string, message: string}[]}
 */
export function validate(value, schema, root = schema) {
  const errors = [];
  walk(value, schema, '', root, errors);
  return errors;
}

function walk(value, schema, path, root, errors) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push({ path, message: '这里不允许出现任何值' });
    return;
  }
  if (!isPlainObject(schema)) return;

  if (schema.$ref) {
    walk(value, resolveRef(schema.$ref, root), path, root, errors);
  }

  if (hasOwn(schema, 'const') && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push({
      path,
      message: `必须是 ${showValue(schema.const)}，实际是 ${showValue(value)}`,
    });
  }

  if (Array.isArray(schema.enum)) {
    const hit = schema.enum.some((item) => JSON.stringify(item) === JSON.stringify(value));
    if (!hit) {
      errors.push({
        path,
        message: `值 ${showValue(value)} 不在允许值 [${schema.enum.map(showValue).join(', ')}] 中`,
      });
    }
  }

  if (schema.type !== undefined) {
    const expected = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expected.some((item) => typeMatches(value, item))) {
      errors.push({
        path,
        message: `类型应为 ${expected.join(' 或 ')}，实际是 ${typeOf(value)}`,
      });
      return;
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push({ path, message: `长度不能小于 ${schema.minLength}（实际 ${value.length}）` });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push({ path, message: `长度不能大于 ${schema.maxLength}（实际 ${value.length}）` });
    }
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      errors.push({
        path,
        message: `格式不匹配 ${schema.pattern}（实际 ${showValue(value)}）`,
      });
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push({ path, message: `不能小于 ${schema.minimum}（实际 ${value}）` });
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push({ path, message: `不能大于 ${schema.maximum}（实际 ${value}）` });
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push({ path, message: `至少需要 ${schema.minItems} 项（实际 ${value.length}）` });
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push({ path, message: `最多允许 ${schema.maxItems} 项（实际 ${value.length}）` });
    }
    if (schema.uniqueItems === true) {
      const seen = new Map();
      value.forEach((item, index) => {
        const key = JSON.stringify(item);
        if (seen.has(key)) {
          errors.push({ path: `${path}[${index}]`, message: `与第 ${seen.get(key)} 项重复` });
        } else {
          seen.set(key, index);
        }
      });
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => {
        walk(item, schema.items, `${path}[${index}]`, root, errors);
      });
    }
  }

  if (isPlainObject(value)) {
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!hasOwn(value, key)) {
        errors.push({ path: path ? `${path}.${key}` : key, message: '缺少必填字段' });
      }
    }

    if (isPlainObject(schema.properties)) {
      for (const [key, subSchema] of Object.entries(schema.properties)) {
        if (hasOwn(value, key)) {
          walk(value[key], subSchema, path ? `${path}.${key}` : key, root, errors);
        }
      }
    }

    if (schema.additionalProperties === false) {
      const known = isPlainObject(schema.properties) ? Object.keys(schema.properties) : [];
      for (const key of Object.keys(value)) {
        if (!known.includes(key) && !required.includes(key)) {
          errors.push({
            path: path ? `${path}.${key}` : key,
            message: '不允许的字段（schema 未定义）',
          });
        }
      }
    } else if (isPlainObject(schema.additionalProperties)) {
      const known = isPlainObject(schema.properties) ? Object.keys(schema.properties) : [];
      for (const [key, item] of Object.entries(value)) {
        if (!known.includes(key)) {
          walk(item, schema.additionalProperties, path ? `${path}.${key}` : key, root, errors);
        }
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) walk(value, sub, path, root, errors);
  }

  if (Array.isArray(schema.anyOf)) {
    const results = schema.anyOf.map((sub) => {
      const local = [];
      walk(value, sub, path, root, local);
      return local;
    });
    if (!results.some((local) => local.length === 0)) {
      // 报错时选分支最少的那条，避免把整个 schema 抖出来
      const best = results.reduce((a, b) => (a.length <= b.length ? a : b));
      errors.push(...(best.length ? best : [{ path, message: '不满足 anyOf 中任何一个分支' }]));
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const results = schema.oneOf.map((sub) => {
      const local = [];
      walk(value, sub, path, root, local);
      return local;
    });
    const passing = results.filter((local) => local.length === 0).length;
    if (passing === 0) {
      const best = results.reduce((a, b) => (a.length <= b.length ? a : b));
      errors.push(...(best.length ? best : [{ path, message: '不满足 oneOf 中任何一个分支' }]));
    } else if (passing > 1) {
      errors.push({ path, message: `同时匹配了 ${passing} 个 oneOf 分支，只能匹配一个` });
    }
  }

  if (schema.if !== undefined) {
    const cond = [];
    walk(value, schema.if, path, root, cond);
    if (cond.length === 0) {
      if (schema.then !== undefined) walk(value, schema.then, path, root, errors);
    } else if (schema.else !== undefined) {
      walk(value, schema.else, path, root, errors);
    }
  }

  if (schema.not !== undefined) {
    const local = [];
    walk(value, schema.not, path, root, local);
    if (local.length === 0) {
      errors.push({ path, message: '命中了 schema 明确排除的情况' });
    }
  }
}
