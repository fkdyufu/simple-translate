// 判断给定 URL 是否命中用户的站点匹配规则。
// 支持三种直观写法：
// 1. 正则表达式："/^https:\\/\\/arxiv\\.org\\/html\\//"
// 2. 域名/子域名通配："news.ycombinator.com"、"*.reddit.com"
// 3. URL 路径通配："github.com/*/issues/*"、"https://docs.python.org/3/*"
export function matchUrlPattern(pattern: string, url: URL): boolean {
  const raw = pattern.trim();
  if (!raw) return false;

  // 1. Regex literal: /.../ or /.../i
  if (raw.startsWith('/')) {
    const lastSlash = raw.lastIndexOf('/');
    if (lastSlash > 0) {
      const body = raw.slice(1, lastSlash);
      const flags = raw.slice(lastSlash + 1) || 'i';
      try {
        return new RegExp(body, flags).test(url.href);
      } catch {
        return false;
      }
    }
  }

  const normalized = raw.toLowerCase();
  const hostname = url.hostname.toLowerCase();

  // 2. Pure host / wildcard host pattern (no slash and no protocol)
  if (!normalized.includes('/') && !normalized.includes('://')) {
    if (normalized.startsWith('*.')) {
      const suffix = normalized.slice(2);
      return hostname === suffix || hostname.endsWith(`.${suffix}`);
    }
    if (normalized.includes('*')) {
      return globToRegExp(normalized).test(hostname);
    }
    return hostname === normalized || hostname.endsWith(`.${normalized}`);
  }

  // 3. Path/full-URL glob pattern
  const target = normalized.includes('://')
    ? url.href.toLowerCase()
    : `${hostname}${url.pathname}${url.search}`.toLowerCase();

  return globToRegExp(normalized).test(target);
}

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

export function normalizeHostname(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).hostname.toLowerCase();
    }
    return trimmed.split('/')[0] ?? '';
  } catch {
    return trimmed;
  }
}
