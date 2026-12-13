/**
 * MiniMax 余额查询：Host 侧工具 + 桌宠状态路由 + 上一轮花费统计。
 *
 * 数据源 `/account/query_balance`（按量付费钱包），复用 DSH 凭据库里已存的
 * MiniMax Key，不要求用户重新输入，也不让 Key 进入配置或前端。
 *
 * 这个包不依赖任何 @deepseek-ai 包：本地目录安装时这些包不会从 profile 解析，
 * 因此工具定义按注册表接受的 JSON Schema 形状直接书写。
 * @module @local/minimax-balance
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'
import { join } from 'node:path'

export const name = 'minimax-balance'
export const inject = ['tools', 'credentials']

const DEFAULTS = {
  credential: 'MINIMAX_CN_API_KEY',
  region: 'auto',
  cacheSeconds: 60,
  alertBelow: 10,
  /** 单价：CNY / 百万 token。键是模型名的子串（不区分大小写）。 */
  prices: {
    'MiniMax-M4': { input: 5, cacheRead: 0.3, output: 20 },
    'deepseek-flash': { input: 1, cacheRead: 0.02, output: 4 },
  },
}

const REGIONS = [
  { key: 'cn', base: 'https://api.minimaxi.com', currency: 'CNY' },
  { key: 'global', base: 'https://api.minimax.io', currency: 'USD' },
]
const TIMEOUT_MS = 8000
const STATE_PATH = '/minimax-balance/state'
const ART_DIR = fileURLToPath(new URL('../assets/art/', import.meta.url))
const SFX_DIR = fileURLToPath(new URL('../assets/sfx/', import.meta.url))
const PACKS_DIR = fileURLToPath(new URL('../packs/', new URL('./assets/art/', import.meta.url)))
const SESSIONS_ROOT = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')

/** 本地日期键，跨天时今日用量自然归零。 */
function todayKey() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return now.getFullYear() + '-' + month + '-' + day
}

function emptyUsage() {
  return { date: todayKey(), cost: 0, tokens: 0, turns: 0 }
}

/** 解压一个会话文件（多个 zstd 帧拼接）。 */
function sessionLines(buffer) {
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const offsets = []
  let from = 0
  for (;;) {
    const at = buffer.indexOf(magic, from)
    if (at === -1) break
    offsets.push(at)
    from = at + 4
  }
  const chunks = []
  for (let index = 0; index < offsets.length; index += 1) {
    const start = offsets[index]
    const end = index + 1 < offsets.length ? offsets[index + 1] : buffer.length
    try {
      chunks.push(zstdDecompressSync(buffer.subarray(start, end)).toString('utf8'))
    } catch {
      // 单帧损坏就跳过
    }
  }
  return chunks.join('\n').split('\n')
}

/** 从今天的会话日志回填已结算轮次的估算花费。 */
function backfillUsage(prices) {
  const total = { cost: 0, tokens: 0, turns: 0 }
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  const sinceMs = since.getTime()
  let workspaces = []
  try {
    workspaces = readdirSync(SESSIONS_ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return total
  }
  for (const workspace of workspaces) {
    const workspaceDir = join(SESSIONS_ROOT, workspace.name)
    let sessions = []
    try {
      sessions = readdirSync(workspaceDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    } catch {
      continue
    }
    for (const session of sessions) {
      const file = join(workspaceDir, session.name, 'session.v4.jsonl.zstd')
      try {
        if (statSync(file).mtimeMs < sinceMs) continue
      } catch {
        continue
      }
      let lines
      try {
        lines = sessionLines(readFileSync(file))
      } catch {
        continue
      }
      let agg = null
      for (const line of lines) {
        if (line === '') continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (event === null || typeof event !== 'object' || typeof event.time !== 'number' || event.time < sinceMs) continue
        if (event.type === 'assistant/message') {
          const data = event.data
          const usage = data && data.usage
          if (usage === null || typeof usage !== 'object') continue
          const turn = Number(data.turn)
          if (!Number.isFinite(turn)) continue
          if (agg === null || agg.turn !== turn) agg = { turn, input: 0, cacheRead: 0, output: 0, model: '' }
          agg.input += Number(usage.inputTokens) || 0
          agg.cacheRead += Number(usage.cacheReadTokens) || 0
          agg.output += Number(usage.outputTokens) || 0
          const model = data.message && data.message.source ? String(data.message.source.model || '') : ''
          if (model !== '') agg.model = model
        } else if (event.type === 'turn/end' && agg !== null) {
          if (!isMiniMaxModel(agg.model)) {
            agg = null
            continue
          }
          const price = priceForModel(prices, agg.model)
          total.tokens += agg.input + agg.cacheRead + agg.output
          total.turns += 1
          if (price !== undefined) {
            total.cost += (agg.input * price.input + agg.cacheRead * price.cacheRead + agg.output * price.output) / 1e6
          }
          agg = null
        }
      }
    }
  }
  return total
}

/** 最近一次成功查询的快照，进程内缓存。 */
let cache

function money(currency, value) {
  const symbol = currency === 'CNY' ? '¥' : '$'
  return symbol + value.toFixed(2)
}

function toNumber(source, field) {
  if (source === undefined || source === null) return undefined
  const raw = source[field]
  if (raw === undefined || raw === null || raw === '') return undefined
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) ? value : undefined
}

function regionOrder(region) {
  if (region === 'cn') return REGIONS.slice(0, 1)
  if (region === 'global') return REGIONS.slice(1)
  return REGIONS
}

async function fetchBalance(settings, key, signal) {
  const failures = []
  for (const region of regionOrder(settings.region)) {
    const url = region.base + '/account/query_balance'
    let response
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
        signal,
      })
    } catch (error) {
      failures.push(region.base + '：' + (error && error.message ? error.message : String(error)))
      continue
    }
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      failures.push(url + '：返回的不是 JSON')
      continue
    }
    const code = body && body.base_resp ? body.base_resp.status_code : undefined
    if (code !== undefined && code !== 0) {
      const message = body.base_resp.status_msg || 'status_code ' + code
      failures.push(url + '：' + message)
      continue
    }
    if (!response.ok) {
      failures.push(url + '：HTTP ' + response.status)
      continue
    }
    const data = body && body.data && typeof body.data === 'object' ? body.data : body
    const available = toNumber(data, 'available_amount')
    if (available === undefined) {
      failures.push(url + '：响应里没有 available_amount')
      continue
    }
    return {
      region: region.key,
      base: region.base,
      currency: region.currency,
      available,
      cash: toNumber(data, 'cash_balance'),
      voucher: toNumber(data, 'voucher_balance'),
      credit: toNumber(data, 'credit_balance'),
      owed: toNumber(data, 'owed_amount'),
      at: Date.now(),
    }
  }
  throw new Error('MiniMax 余额查询失败：' + failures.join('；'))
}

async function resolveKey(ctx, settings) {
  const resolved = await ctx.credentials.resolve(settings.credential)
  if (resolved === undefined || resolved.value === undefined || resolved.value === '') {
    throw new Error(
      '未找到凭据 ' + settings.credential
      + '：请先在 DSH 里为 MiniMax 配置 API Key，或在插件配置里把 credential 改成你使用的凭据名。',
    )
  }
  return resolved.value
}

async function getSnapshot(ctx, settings, force, signal) {
  if (!force && cache !== undefined && Date.now() - cache.at < settings.cacheSeconds * 1000) {
    return cache.snapshot
  }
  const key = await resolveKey(ctx, settings)
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const timeoutSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  const snapshot = await fetchBalance(settings, key, timeoutSignal)
  cache = { at: snapshot.at, snapshot }
  return snapshot
}

function format(snapshot, alertBelow) {
  const currency = snapshot.currency
  const parts = [
    '现金 ' + money(currency, snapshot.cash ?? 0),
    '代金券 ' + money(currency, snapshot.voucher ?? 0),
    '授信 ' + money(currency, snapshot.credit ?? 0),
  ]
  if (snapshot.owed !== undefined && snapshot.owed > 0) {
    parts.push('欠费 ' + money(currency, snapshot.owed))
  }
  const lines = [
    'MiniMax 钱包余额（按量付费）：' + money(currency, snapshot.available) + '（' + currency + '，' + snapshot.base + '）',
    parts.join(' · '),
    '数据时间 ' + new Date(snapshot.at).toLocaleString('zh-CN', { hour12: false }),
  ]
  if (snapshot.available < 0) {
    lines.push('注意：可用余额为负，账户已处于欠费状态。')
  } else if (snapshot.available < alertBelow) {
    lines.push('提醒：可用余额已低于 ' + money(currency, alertBelow) + '。')
  }
  return lines.join('\n')
}

/** 只有 MiniMax 的模型才计入这台桌宠的用量。 */
function isMiniMaxModel(model) {
  return /minimax/i.test(String(model === undefined || model === null ? '' : model))
}

/** 按模型名子串找单价；找不到返回 undefined。 */
function priceForModel(prices, model) {
  const key = String(model || '').toLowerCase()
  if (key === '') return undefined
  let best
  for (const [name, price] of Object.entries(prices)) {
    if (name.startsWith('_')) continue
    if (!key.includes(name.toLowerCase())) continue
    if (best === undefined || name.length > best.name.length) best = { name, price }
  }
  return best ? best.price : undefined
}

function createTurnTracker(prices, onSettle) {
  const turns = new Map()
  let last = null

  const settle = (sessionId) => {
    const agg = turns.get(sessionId)
    if (agg === undefined) return
    turns.delete(sessionId)
    if (agg.tokens === 0) return
    if (!isMiniMaxModel(agg.model)) return
    last = {
      model: agg.model,
      tokens: agg.tokens,
      input: agg.input,
      cacheRead: agg.cacheRead,
      output: agg.output,
      cost: agg.priced ? agg.cost : undefined,
      at: agg.at,
      turn: agg.turn,
    }
    if (onSettle !== undefined) onSettle(last)
  }

  return {
    last: () => last,
    accept(session, event) {
      const data = event && event.data
      if (data === null || typeof data !== 'object') return
      const sessionId = session && session.id !== undefined ? String(session.id) : ''
      if (sessionId === '') return
      if (event.type === 'turn/end') {
        settle(sessionId)
        return
      }
      if (event.type !== 'assistant/message') return
      const usage = data.usage
      if (usage === null || typeof usage !== 'object') return
      const turn = Number(data.turn)
      if (!Number.isFinite(turn)) return
      let agg = turns.get(sessionId)
      if (agg === undefined || agg.turn !== turn) {
        if (agg !== undefined) settle(sessionId)
        agg = { turn, input: 0, cacheRead: 0, output: 0, tokens: 0, cost: 0, priced: false, model: '', at: Date.now() }
        turns.set(sessionId, agg)
      }
      const input = Number(usage.inputTokens) || 0
      const cacheRead = Number(usage.cacheReadTokens) || 0
      const output = Number(usage.outputTokens) || 0
      const model = data.message && data.message.source ? String(data.message.source.model || '') : ''
      if (model !== '') agg.model = model
      agg.input += input
      agg.cacheRead += cacheRead
      agg.output += output
      agg.tokens = agg.input + agg.cacheRead + agg.output
      agg.at = Date.now()
      const price = priceForModel(prices, agg.model)
      if (price !== undefined) {
        agg.priced = true
        agg.cost = (agg.input * price.input + agg.cacheRead * price.cacheRead + agg.output * price.output) / 1e6
      }
    },
  }
}

export function apply(ctx, config) {
  const given = config !== null && typeof config === 'object' ? config : {}
  const settings = { ...DEFAULTS, ...given }
  if (given.prices === null || typeof given.prices !== 'object') settings.prices = DEFAULTS.prices
  let usage = { ...emptyUsage(), ...backfillUsage(settings.prices) }
  const todayUsage = () => {
    if (usage.date !== todayKey()) usage = emptyUsage()
    return usage
  }
  const tracker = createTurnTracker(settings.prices, (turn) => {
    if (usage.date !== todayKey()) usage = emptyUsage()
    usage.tokens += turn.tokens
    usage.turns += 1
    if (Number.isFinite(turn.cost)) usage.cost += turn.cost
  })

  ctx.on('session/event', (session, event) => {
    try {
      tracker.accept(session, event)
    } catch {
      // 统计失败不影响余额
    }
  })

  ctx.tools.register({
    name: 'minimax_balance',
    description: '查询 MiniMax 按量付费钱包余额（可用、现金、代金券、授信、欠费）。只反映按量付费钱包，不含资源包与 Token Plan 额度。',
    parameters: {
      type: 'object',
      properties: {
        refresh: {
          type: 'boolean',
          description: '跳过缓存立即重新查询，默认 false',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render(_args, value) {
        return [{ type: 'text', text: String(value) }]
      },
    },
    async execute(args, exec) {
      const force = args !== null && typeof args === 'object' && args.refresh === true
      const snapshot = await getSnapshot(ctx, settings, force, exec && exec.signal ? exec.signal : undefined)
      return format(snapshot, settings.alertBelow)
    },
  })

  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/minimax-balance/packs',
      async handler(req, res) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        const packs = ['default']
        try {
          for (const entry of readdirSync(PACKS_DIR, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue
            if (!/^[A-Za-z0-9._-]{1,40}$/.test(entry.name)) continue
            let full = true
            for (const index of [1, 2, 3, 4]) {
              try {
                if (!statSync(join(PACKS_DIR, entry.name, `${index}.png`)).isFile()) { full = false; break }
              } catch { full = false; break }
            }
            if (full) packs.push(entry.name)
          }
        } catch {}
        res.end(JSON.stringify({ packs }))
      },
    }))

    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: '/minimax-balance/art',
      async handler(req, res) {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        const pathname = url.pathname
        const prefix = '/minimax-balance/art/'
        const name = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : ''
        const pack = url.searchParams.get('pack') ?? ''
        if (!/^[1-4]\.png$/.test(name)) {
          res.statusCode = 404
          res.end()
          return
        }
        let dir = ART_DIR
        if (pack !== '' && pack !== 'default') {
          if (!/^[A-Za-z0-9._-]{1,40}$/.test(pack)) {
            res.statusCode = 404
            res.end()
            return
          }
          dir = join(PACKS_DIR, pack)
        }
        try {
          const bytes = await readFile(join(dir, name))
          res.statusCode = 200
          res.setHeader('Content-Type', 'image/png')
          res.setHeader('Cache-Control', 'no-cache')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.end(bytes)
        } catch {
          res.statusCode = 404
          res.end()
        }
      },
    }))

    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: '/minimax-balance/sfx',
      async handler(req, res) {
        const pathname = (req.url ?? '').split('?')[0]
        const prefix = '/minimax-balance/sfx/'
        const name = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : ''
        if (name !== 'press.wav' && name !== 'release.wav') {
          res.statusCode = 404
          res.end()
          return
        }
        try {
          const bytes = await readFile(join(SFX_DIR, name))
          res.statusCode = 200
          res.setHeader('Content-Type', 'audio/wav')
          res.setHeader('Cache-Control', 'no-cache')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.end(bytes)
        } catch {
          res.statusCode = 404
          res.end()
        }
      },
    }))

    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: STATE_PATH,
      async handler(req, res) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405
          res.setHeader('Allow', 'GET, HEAD')
          res.end()
          return
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        const url = new URL(req.url ?? STATE_PATH, 'http://127.0.0.1')
        const force = url.searchParams.get('refresh') === '1'
        const lastTurn = tracker.last()
        try {
          const snapshot = await getSnapshot(scope, settings, force, undefined)
          res.statusCode = 200
          res.end(JSON.stringify({
            ok: true,
            available: snapshot.available,
            cash: snapshot.cash,
            voucher: snapshot.voucher,
            credit: snapshot.credit,
            owed: snapshot.owed,
            currency: snapshot.currency,
            base: snapshot.base,
            alertBelow: settings.alertBelow,
            today: todayUsage(),
            at: new Date(snapshot.at).toISOString(),
            lastTurn: lastTurn === null ? null : {
              model: lastTurn.model,
              tokens: lastTurn.tokens,
              cost: lastTurn.cost,
              at: new Date(lastTurn.at).toISOString(),
            },
          }))
        } catch (error) {
          res.statusCode = 200
          res.end(JSON.stringify({
            ok: false,
            error: error && error.message ? error.message : String(error),
            lastTurn: lastTurn === null ? null : { model: lastTurn.model, tokens: lastTurn.tokens, cost: lastTurn.cost, at: new Date(lastTurn.at).toISOString() },
          }))
        }
      },
    }))
  })
}
