const DEFAULT_SITE_URL = "https://shiyangzhou.com"

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
function resolveSiteUrl(env = process.env) {
  const raw = (env.SITE_URL ?? env.NEXT_PUBLIC_SITE_URL ?? "").trim()
  const candidate = raw || DEFAULT_SITE_URL

  let parsed
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error(`Invalid SITE_URL "${candidate}": expected an absolute http(s) URL`)
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid SITE_URL "${candidate}": protocol must be http: or https:`)
  }
  if (parsed.search || parsed.hash) {
    throw new Error(`Invalid SITE_URL "${candidate}": query strings and fragments are not allowed`)
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, "")
  return `${parsed.origin}${normalizedPath}`
}

module.exports = {
  DEFAULT_SITE_URL,
  resolveSiteUrl,
}
