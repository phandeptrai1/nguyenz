const http = require("http")
const fs = require("fs")
const fsp = require("fs/promises")
const path = require("path")
const { URL } = require("url")

const PORT = Number(process.env.PORT || 8787)
const ADMIN_TOKEN = String(process.env.ADMIN_TOKEN || "")
const STORE_FULL_IP = process.env.STORE_FULL_IP === "1"

const STATIC_ROOT = __dirname
const DATA_DIR = path.join(__dirname, "data")
const DATA_PATH = path.join(DATA_DIR, "visits.json")

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
}

function json(res, status, body) {
  const data = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": data.length,
    "Cache-Control": "no-store",
  })
  res.end(data)
}

function getIp(req) {
  const xf = req.headers["x-forwarded-for"]
  if (typeof xf === "string" && xf.trim()) return xf.split(",")[0].trim()
  const xr = req.headers["x-real-ip"]
  if (typeof xr === "string" && xr.trim()) return xr.trim()
  return req.socket.remoteAddress || ""
}

function maskIp(ip) {
  if (!ip) return ""
  if (ip.startsWith("::ffff:")) return maskIp(ip.slice("::ffff:".length))
  // IPv4
  const m4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (m4) return `${m4[1]}.${m4[2]}.${m4[3]}.0`
  // IPv6: keep /64-ish
  if (ip.includes(":")) {
    const parts = ip.split(":").filter(Boolean)
    return parts.slice(0, 4).join(":") + "::"
  }
  return ip
}

function shortUa(ua) {
  if (!ua) return ""
  const s = String(ua)
  return s.length > 160 ? s.slice(0, 160) + "..." : s
}

function isAuthorized(req) {
  if (!ADMIN_TOKEN) return false
  const tokenHeader = req.headers["x-admin-token"]
  if (typeof tokenHeader === "string" && tokenHeader.trim() === ADMIN_TOKEN) return true
  const auth = req.headers.authorization || ""
  const m = String(auth).match(/^Bearer\s+(.+)$/i)
  if (m && m[1].trim() === ADMIN_TOKEN) return true
  return false
}

async function ensureDataFile() {
  await fsp.mkdir(DATA_DIR, { recursive: true })
  try {
    await fsp.access(DATA_PATH, fs.constants.F_OK)
  } catch {
    await fsp.writeFile(DATA_PATH, JSON.stringify({ items: [] }, null, 2))
  }
}

async function readVisits() {
  await ensureDataFile()
  try {
    const raw = await fsp.readFile(DATA_PATH, "utf8")
    const parsed = JSON.parse(raw)
    if (parsed && Array.isArray(parsed.items)) return parsed.items
  } catch { }
  return []
}

let writeQueue = Promise.resolve()
async function appendVisit(entry) {
  writeQueue = writeQueue.then(async () => {
    const items = await readVisits()
    items.push(entry)
    // keep file bounded
    const trimmed = items.length > 5000 ? items.slice(items.length - 5000) : items
    const tmp = DATA_PATH + ".tmp"
    await fsp.writeFile(tmp, JSON.stringify({ items: trimmed }, null, 2))
    await fsp.rename(tmp, DATA_PATH)
  })
  return writeQueue
}

const lastSeen = new Map()
function shouldLog(ipKey, eventName) {
  const now = Date.now()
  const key = `${eventName}:${ipKey}`
  const last = lastSeen.get(key) || 0
  const gap = eventName === "view" ? 30000 : 5000
  if (now - last < gap) return false
  lastSeen.set(key, now)
  return true
}

async function readBodyJson(req, maxBytes = 8192) {
  return await new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on("data", (c) => {
      size += c.length
      if (size > maxBytes) {
        resolve(null)
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on("end", () => {
      try {
        const buf = Buffer.concat(chunks)
        if (!buf.length) return resolve({})
        resolve(JSON.parse(buf.toString("utf8")))
      } catch {
        resolve(null)
      }
    })
    req.on("error", () => resolve(null))
  })
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/track" && req.method === "POST") {
    const body = await readBodyJson(req)
    if (!body || typeof body !== "object") return json(res, 400, { ok: false })

    const eventName = String(body.event || "view").slice(0, 32)
    const ip = getIp(req)
    const ipStored = STORE_FULL_IP ? ip : maskIp(ip)
    const ipKey = maskIp(ip) || "unknown"
    if (!shouldLog(ipKey, eventName)) return json(res, 200, { ok: true, skipped: true })

    const entry = {
      ts: new Date().toISOString(),
      event: eventName,
      path: String(body.path || url.searchParams.get("path") || "/").slice(0, 200),
      ref: String(body.ref || "").slice(0, 300),
      ip: ipStored,
      ua: shortUa(req.headers["user-agent"] || ""),
    }

    await appendVisit(entry)
    return json(res, 200, { ok: true })
  }

  if (url.pathname === "/api/visits" && req.method === "GET") {
    const items = await readVisits()
    const total = items.length
    const limit = Math.max(0, Math.min(200, Number(url.searchParams.get("limit") || 25) || 25))

    if (!isAuthorized(req)) {
      return json(res, 200, { ok: true, total })
    }

    const sliced = items.slice(Math.max(0, total - limit)).reverse()
    const safe = sliced.map((it) => ({
      ts: it.ts,
      event: it.event,
      path: it.path,
      ip: STORE_FULL_IP ? maskIp(it.ip) : it.ip, // never return full ip
      ua: it.ua,
    }))
    return json(res, 200, { ok: true, total, items: safe })
  }

  return json(res, 404, { ok: false })
}

function safeJoin(root, p) {
  const decoded = decodeURIComponent(p)
  const clean = decoded.replace(/\\/g, "/")
  const full = path.join(root, clean)
  const rel = path.relative(root, full)
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null
  return full
}

async function serveStatic(req, res, url) {
  let pathname = url.pathname
  if (pathname === "/") pathname = "/index.html"
  const fp = safeJoin(STATIC_ROOT, pathname)
  if (!fp) return json(res, 403, { ok: false })

  try {
    const st = await fsp.stat(fp)
    if (!st.isFile()) throw new Error("not-file")
    const ext = path.extname(fp).toLowerCase()
    const type = MIME[ext] || "application/octet-stream"
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": st.size,
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    })
    fs.createReadStream(fp).pipe(res)
  } catch {
    json(res, 404, { ok: false })
  }
}

async function main() {
  await ensureDataFile()

  const server = createServer()

  server.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`server listening on http://localhost:${PORT}`)
    if (!ADMIN_TOKEN) {
      console.log("set ADMIN_TOKEN env var to enable visitors list")
    }
  })
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`)
    if (url.pathname.startsWith("/api/")) return handleApi(req, res, url)
    return serveStatic(req, res, url)
  })
}

module.exports = { createServer }

if (require.main === module) {
  main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err)
    process.exit(1)
  })
}
