/**
 * MiniMax 余额桌宠：Web 客户端挂件。
 *
 * 渲染在 shell.overlay（帧级浮层，默认点击穿透）。
 * 形象是四帧思考泡序列：点击后 1→2→3→4 逐帧淡入，气泡展开后文字再逐行浮现。
 */

const STATE_URL = '/minimax-balance/state'
const ART_BASE = '/minimax-balance/art/'
const POS_KEY = 'minimax-pet-pos'
const SETTINGS_KEY = 'minimax-pet-settings'
const FRAME_COUNT = 4

/** 由模块工厂注入，组件在渲染时引用。 */
let React
/** 懒创建的 WebAudio 上下文；用户点击等于手势，可直接 resume。 */
let audioContext

const DEFAULT_PET_SIZE = 250
const DEFAULT_SETTINGS = { snapPx: 100, autoHideSeconds: 5, petSize: 250, sound: true, dock: false, glass: 100, sounds: { press: '', release: '' } }

const PET_VERSION = 'v0.10.0'

const GEAR_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">'
  + '<path d="M4 6h9M17 6h3M4 12h6M14 12h6M4 18h11M19 18h1"/>'
  + '<circle cx="15" cy="6" r="2.4" fill="currentColor" stroke="none"/>'
  + '<circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/>'
  + '<circle cx="17" cy="18" r="2.4" fill="currentColor" stroke="none"/></svg>'

const SYMBOL = { CNY: '¥', USD: '$' }

/** 气泡破裂音：短促下滑的正弦 + 高频点击，全部靠 WebAudio 合成。 */
function playPop() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    if (audioContext === undefined) audioContext = new Ctx()
    if (audioContext.state === 'suspended') audioContext.resume()
    const now = audioContext.currentTime
    const master = audioContext.createGain()
    master.gain.setValueAtTime(0.0001, now)
    master.gain.exponentialRampToValueAtTime(0.32, now + 0.006)
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.17)
    master.connect(audioContext.destination)

    const body = audioContext.createOscillator()
    body.type = 'sine'
    body.frequency.setValueAtTime(760, now)
    body.frequency.exponentialRampToValueAtTime(230, now + 0.13)
    body.connect(master)
    body.start(now)
    body.stop(now + 0.17)

    const click = audioContext.createOscillator()
    click.type = 'triangle'
    click.frequency.setValueAtTime(1700, now)
    const clickGain = audioContext.createGain()
    clickGain.gain.setValueAtTime(0.14, now)
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035)
    click.connect(clickGain)
    clickGain.connect(master)
    click.start(now)
    click.stop(now + 0.035)
  } catch {
    // 浏览器拒绝音频时静默
  }
}

function readJson(key) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function readSettings() {
  const saved = readJson(SETTINGS_KEY)
  if (saved === null || typeof saved !== 'object') return { ...DEFAULT_SETTINGS }
  const merged = { ...DEFAULT_SETTINGS, ...saved }
  const snap = Number(merged.snapPx)
  const autoHide = Number(merged.autoHideSeconds)
  const size = Number(merged.petSize)
  return {
    snapPx: Number.isFinite(snap) ? Math.min(200, Math.max(0, snap)) : DEFAULT_SETTINGS.snapPx,
    autoHideSeconds: Number.isFinite(autoHide) ? Math.min(120, Math.max(1, autoHide)) : DEFAULT_SETTINGS.autoHideSeconds,
    petSize: Number.isFinite(size) ? Math.min(420, Math.max(160, size)) : DEFAULT_SETTINGS.petSize,
    sound: merged.sound !== false,
    dock: merged.dock === true,
    glass: Number.isFinite(Number(merged.glass)) ? Math.min(100, Math.max(0, Number(merged.glass))) : DEFAULT_SETTINGS.glass,
    sounds: {
      press: merged.sounds && typeof merged.sounds.press === 'string' ? merged.sounds.press : '',
      release: merged.sounds && typeof merged.sounds.release === 'string' ? merged.sounds.release : '',
    },
  }
}

function readPos() {
  const saved = readJson(POS_KEY)
  if (saved === null || typeof saved !== 'object') return null
  if (typeof saved.x !== 'number' || typeof saved.y !== 'number') return null
  return { x: saved.x, y: saved.y }
}

/** 其它插件的浮层（目前是右下角的鲸鱼挂件）会盖在桌面层之上，这里读取它的位置。 */
function obstacleBounds() {
  const el = document.querySelector('.dshwv-root')
  if (!el) return null
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null
  const rect = el.getBoundingClientRect()
  if (rect.width < 8 || rect.height < 8) return null
  return rect
}

/** 角色主体（不是整帧）与浮层重叠时，把宠物挪开，算法与帧内角色位置一致。 */
function avoidObstacle(pos, size = DEFAULT_PET_SIZE, flipped = false) {
  const block = obstacleBounds()
  if (block === null) return pos
  const width = size * 0.5
  const height = size * 0.57
  const left = flipped ? pos.x : pos.x + size - width
  const top = pos.y + size - height
  const right = left + width
  const bottom = top + height
  if (right <= block.left || left >= block.right || bottom <= block.top || top >= block.bottom) return pos
  const gap = 8
  const upY = Math.round(block.top - size - gap)
  if (upY >= 0) return { x: pos.x, y: upY }
  const leftX = Math.round(block.left - size - gap)
  if (leftX >= 0) return { x: leftX, y: pos.y }
  return pos
}

function clampPos(x, y, size = DEFAULT_PET_SIZE) {
  const maxX = Math.max(0, window.innerWidth - size)
  const maxY = Math.max(0, window.innerHeight - size)
  return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) }
}

/** 靠近左右两侧时吸附到边缘；返回吸附后的位置。 */
function snapPos(pos, snapPx, size = DEFAULT_PET_SIZE) {
  const clamped = clampPos(pos.x, pos.y, size)
  if (snapPx <= 0) return clamped
  const leftDistance = clamped.x
  const rightDistance = window.innerWidth - (clamped.x + size)
  if (leftDistance <= snapPx && leftDistance <= rightDistance) return { x: 0, y: clamped.y }
  if (rightDistance <= snapPx) return { x: window.innerWidth - size, y: clamped.y }
  return clamped
}

function formatCost(value) {
  if (value >= 1) return value.toFixed(2)
  if (value >= 0.1) return value.toFixed(3)
  return value.toFixed(4)
}

function formatTokens(tokens) {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0'
  if (tokens >= 1e6) return (tokens / 1e6).toFixed(2) + 'M'
  if (tokens >= 1000) return (tokens / 1000).toFixed(1) + 'k'
  return String(Math.round(tokens))
}

const STYLES = `
.mm-pet-root { position: fixed; z-index: 2147483647; pointer-events: none; font-family: inherit;
  color: var(--mm-ink, #7c1b1b); }
.mm-pet-frame { position: relative; transform-origin: 50% 100%; }
.mm-pet-frame { transition: transform .22s cubic-bezier(.2,.9,.3,1); }
.mm-pet-dock-strip { position: absolute; z-index: 2; width: 26px; pointer-events: auto; cursor: pointer;
  border-radius: 0 10px 10px 0;
  background: linear-gradient(180deg, rgba(124,27,27,0.08), rgba(124,27,27,0.22));
  box-shadow: inset 0 0 0 1px rgba(124,27,27,0.16); }
.mm-pet-dock-strip.mm-dock-right { border-radius: 10px 0 0 10px; }
.mm-pet-dock-grip { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  font-size: 16px; line-height: 1; color: rgba(124, 27, 27, 0.55); pointer-events: none; }
.mm-pet-art-layer { position: absolute; inset: 0; transform-origin: 50% 100%;
  transition: transform .26s ease; }
.mm-pet-frame-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;
  pointer-events: none; user-select: none; -webkit-user-drag: none; }
.mm-pet-hit { position: absolute; right: 0; bottom: 0; width: 55%; height: 62%;
  pointer-events: auto; cursor: pointer; touch-action: none; }
.mm-pet-gear { position: absolute; top: 50%; z-index: 3; width: 24px; height: 24px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; box-sizing: border-box;
  background: #fffdf9; color: var(--mm-ink, #7c1b1b);
  border: 1.5px solid var(--mm-ink, #7c1b1b);
  box-shadow: 0 2px 6px rgba(124, 27, 27, 0.18); opacity: 0; transition: opacity .15s ease, transform .15s ease;
  pointer-events: auto; cursor: pointer; }
.mm-pet-root:hover .mm-pet-gear, .mm-pet-gear:focus-visible { opacity: 1; }
.mm-pet-gear:hover { color: var(--mm-ink, #7c1b1b); }
.mm-pet-text { position: absolute; left: 9.3%; top: 7.2%; width: 70%; height: 40%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  row-gap: .13em; text-align: center; pointer-events: auto; cursor: pointer; line-height: 1.26; }
.mm-pet-label { font-size: 1.02em; opacity: .72; letter-spacing: .06em; font-weight: 600; }
.mm-pet-amount { font-size: 2.25em; font-weight: 750; letter-spacing: .02em; color: #c62828; line-height: 1.02; }
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .mm-pet-line.mm-pet-amount {
    background-image:
      linear-gradient(100deg,
        rgba(255, 228, 212, 0) 0%,
        rgba(255, 228, 212, 0.35) 7%,
        rgba(255, 242, 232, 0.62) 13%,
        rgba(255, 228, 212, 0.3) 20%,
        rgba(255, 228, 212, 0) 27%,
        rgba(255, 190, 160, 0) 45%,
        rgba(255, 196, 168, 0.28) 53%,
        rgba(255, 190, 160, 0) 61%,
        rgba(255, 245, 236, 0) 78%,
        rgba(255, 245, 236, 0.4) 86%,
        rgba(255, 245, 236, 0) 94%),
      linear-gradient(105deg, #b71c1c 0%, #c62828 28%, #d84315 50%, #c62828 72%, #b71c1c 100%);
    background-size: 13em 100%, 13em 100%;
    background-repeat: repeat-x, repeat-x;
    background-position: 0 0, 0 0;
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: mm-line-in .32s ease both, mm-ink-flow 9s linear infinite;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mm-pet-amount { animation: none; }
}
@keyframes mm-ink-flow {
  from { background-position: 0 0, 0 0; }
  to { background-position: -13em 0, -13em 0; }
}
.mm-pet-muted { font-size: .95em; opacity: .68; letter-spacing: .04em; }
.mm-pet-rounds { font-size: .86em; opacity: .55; letter-spacing: .06em; }
.mm-pet-symbol { margin-right: .16em; }
.mm-pet-today { color: #e9a44a; opacity: 1; font-weight: 400; }
.mm-pet-version { margin-top: 8px; font-size: 10px; text-align: right; opacity: .42; letter-spacing: .04em; }
.mm-pet-stepper { display: flex; align-items: center; gap: 6px; }
.mm-pet-step { width: 20px; height: 20px; border-radius: 6px; padding: 0; cursor: pointer;
  font: inherit; font-size: 13px; line-height: 1; color: inherit; background: rgba(255, 255, 255, 0.5);
  border: 1px solid rgba(124, 27, 27, 0.18); }
.mm-pet-step:hover { background: rgba(255, 255, 255, 0.85); }
.mm-pet-step-value { min-width: 34px; text-align: center; font-variant-numeric: tabular-nums; }
.mm-pet-reset { font: inherit; font-size: 10px; padding: 1px 7px; border-radius: 999px; cursor: pointer;
  color: inherit; background: transparent; opacity: .7;
  border: 1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18)); }
.mm-pet-reset:hover { opacity: 1; }
.mm-pet-line { opacity: 0; transform: translateY(4px); animation: mm-line-in .32s ease forwards; }
@keyframes mm-line-in { to { opacity: 1; transform: translateY(0); } }
.mm-pet-close { position: absolute; right: 12%; top: 2%; width: 18px; height: 18px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; font-size: 13px; line-height: 1;
  color: var(--mm-ink, #7c1b1b); opacity: .45; cursor: pointer; pointer-events: auto; }
.mm-pet-close:hover { opacity: .9; }
.mm-pet-settings.mm-closing { animation: mm-pet-close .16s ease-in forwards; pointer-events: none; }
@keyframes mm-pet-close {
  from { opacity: 1; }
  to { opacity: 0; }
}
.mm-pet-settings { width: 222px; box-sizing: border-box; padding: 10px 12px 11px; border-radius: 14px; pointer-events: auto;
  background: rgba(255, 250, 244, 0.34); color: var(--mm-ink, #7c1b1b);
  backdrop-filter: blur(13px) saturate(1.5);
  -webkit-backdrop-filter: blur(13px) saturate(1.5);
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow:
    0 14px 36px rgba(124, 27, 27, 0.2),
    0 1px 0 rgba(255, 255, 255, 0.9) inset,
    0 0 0 1px rgba(124, 27, 27, 0.12) inset;
  font-size: 12px; user-select: none;
  animation: mm-pet-open .18s ease-out both; }
.mm-pet-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 7px; }
.mm-pet-row:first-child { margin-top: 0; }
.mm-pet-title { font-weight: 600; font-size: 12px; }
.mm-pet-input { width: 52px; box-sizing: border-box; padding: 2px 5px; text-align: right; font: inherit; font-size: 11px;
  color: inherit; background: transparent; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18)); }
.mm-pet-input:focus { outline: 2px solid rgba(120,140,255,.45); outline-offset: 1px; }
.mm-pet-field { margin-top: 10px; }
.mm-pet-value { font-size: 11px; font-variant-numeric: tabular-nums; }
.mm-pet-slider { width: 100%; margin: 8px 0 6px; height: 18px; cursor: pointer;
  accent-color: var(--mm-ink, #7c1b1b); }
.mm-pet-slider:focus-visible { outline: 2px solid rgba(120,140,255,.45); outline-offset: 2px; border-radius: 4px; }
.mm-pet-preview { position: relative; height: 26px; border-radius: 7px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.12));
  background: var(--dsw-alias-bg-muted, rgba(0,0,0,0.03)); }
.mm-pet-preview-zone { position: absolute; top: 0; bottom: 0; background: rgba(198,40,40,0.18);
  transition: width .12s ease; }
.mm-pet-preview-zone.mm-left { left: 0; border-right: 1px dashed rgba(198,40,40,0.55); }
.mm-pet-preview-zone.mm-right { right: 0; border-left: 1px dashed rgba(198,40,40,0.55); }
.mm-pet-preview-tick { position: absolute; top: 0; bottom: 0; width: 0;
  border-left: 1px dashed rgba(198,40,40,0.6); }
.mm-pet-mini { position: absolute; top: 50%; left: 25%; width: 14px; height: 14px; margin: -7px 0 0 -7px;
  box-sizing: border-box; border-radius: 50%; background: #ffffff; border: 1.5px solid var(--mm-ink, #7c1b1b);
  transition: left .28s cubic-bezier(.2,1.25,.4,1); }
.mm-pet-mini.mm-snapped { left: 7%; }
.mm-pet-mini::before, .mm-pet-mini::after { content: ''; position: absolute; top: 4.5px; width: 2px; height: 2px;
  border-radius: 50%; background: var(--mm-ink, #7c1b1b); }
.mm-pet-mini::before { left: 3px; }
.mm-pet-mini::after { right: 3px; }
@keyframes mm-pet-open { 0% { opacity: 0; } 100% { opacity: 1; } }
`

function Settings({ settings, onChange, lastUpdate, onClose, style, onPreview, onPick, closing, onEnter, onLeave, locked }) {
  const selfRef = React.useRef(null)
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const active = document.activeElement
      if (active && selfRef.current && selfRef.current.contains(active)) {
        if (typeof active.blur === 'function') active.blur()
        const selection = window.getSelection()
        if (selection && typeof selection.removeAllRanges === 'function') selection.removeAllRanges()
      }
    }, 90)
    return () => window.clearTimeout(timer)
  }, [])
  const h = React.createElement
  const soundRow = (label, kind) => {
    const custom = settings.sounds && settings.sounds[kind] ? true : false
    return h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, label),
      h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
        h('label', { className: 'mm-pet-reset', style: { cursor: 'pointer' }, title: '选择本地音频文件' },
          custom ? '已自定义' : '选择',
          h('input', {
            type: 'file',
            accept: 'audio/*',
            style: { display: 'none' },
            onChange: (event) => {
              const file = event.target.files && event.target.files[0]
              event.target.value = ''
              if (file) onPick(kind, file)
            },
          }),
        ),
        h('button', {
          type: 'button',
          className: 'mm-pet-reset',
          onClick: () => onPreview(kind),
          title: '试听',
        }, '试听'),
        custom ? h('button', {
          type: 'button',
          className: 'mm-pet-reset',
          onClick: () => onPick(kind, null),
          title: '恢复默认音效',
        }, '默认') : null,
      ),
    )
  }
  const row = (label, input) => h('div', { className: 'mm-pet-row' },
    h('span', { className: 'mm-pet-muted' }, label),
    input,
  )
  const numberInput = (value, min, max, handler) => h('input', {
    className: 'mm-pet-input',
    type: 'number',
    min,
    max,
    value,
    onChange: (event) => handler(Number(event.target.value)),
    onClick: (event) => event.stopPropagation(),
  })
  const bandPct = Math.min(50, Math.max(0, settings.snapPx / 4))
  const miniSnapped = settings.snapPx >= 100
  const glassLevel = Math.min(100, Math.max(0, Number(settings.glass)))
  const glassRatio = glassLevel / 100
  const glassStyle = glassRatio <= 0
    ? {
      background: 'transparent',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      borderColor: 'transparent',
      boxShadow: 'none',
    }
    : {
      background: 'rgba(255, 250, 244, ' + (0.34 * glassRatio).toFixed(3) + ')',
      backdropFilter: 'blur(' + (13 * glassRatio).toFixed(1) + 'px) saturate(' + (1 + 0.5 * glassRatio).toFixed(2) + ')',
      WebkitBackdropFilter: 'blur(' + (13 * glassRatio).toFixed(1) + 'px) saturate(' + (1 + 0.5 * glassRatio).toFixed(2) + ')',
      borderColor: 'rgba(255, 255, 255, ' + (0.85 * glassRatio).toFixed(2) + ')',
      boxShadow: '0 ' + (14 * glassRatio).toFixed(0) + 'px ' + (36 * glassRatio).toFixed(0) + 'px rgba(124, 27, 27, ' + (0.2 * glassRatio).toFixed(2) + ')',
    }
  return h('div', {
    ref: selfRef,
    className: 'mm-pet-settings' + (closing ? ' mm-closing' : ''),
    style: locked ? { ...style, ...glassStyle, pointerEvents: 'none' } : { ...style, ...glassStyle },
    onClick: (event) => event.stopPropagation(),
    onPointerEnter: onEnter,
    onPointerLeave: onLeave,
    onPointerDown: onEnter,
  },
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-title' }, '啵啵设置'),
    ),
    h('div', { className: 'mm-pet-field' },
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '吸附距离'),
        h('span', { className: 'mm-pet-value' }, settings.snapPx === 0 ? '关闭' : settings.snapPx + ' px'),
      ),
      h('input', {
        className: 'mm-pet-slider',
        type: 'range',
        min: 0,
        max: 200,
        step: 5,
        value: settings.snapPx,
        onChange: (event) => onChange({ ...settings, snapPx: Number(event.target.value) }),
        onClick: (event) => event.stopPropagation(),
      }),
      h('div', { className: 'mm-pet-preview', title: '预览：红色区域是会自动吸附的范围' },
        h('div', {
          className: 'mm-pet-preview-zone mm-left',
          style: { width: bandPct + '%', opacity: settings.snapPx === 0 ? 0 : 1 },
        }),
        h('div', {
          className: 'mm-pet-preview-zone mm-right',
          style: { width: bandPct + '%', opacity: settings.snapPx === 0 ? 0 : 1 },
        }),
        settings.snapPx > 0 ? h('div', { className: 'mm-pet-preview-tick', style: { left: bandPct + '%' } }) : null,
        h('div', { className: 'mm-pet-mini' + (miniSnapped ? ' mm-snapped' : '') }),
      ),
    ),
    h('div', { className: 'mm-pet-field' },
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '桌宠大小'),
        h('span', { className: 'mm-pet-value' },
          settings.petSize + ' px',
          h('button', {
            className: 'mm-pet-reset',
            style: { marginLeft: '6px' },
            onClick: (event) => { event.stopPropagation(); onChange({ ...settings, petSize: DEFAULT_PET_SIZE }) },
            title: '恢复默认大小',
          }, '重置'),
        ),
      ),
      h('input', {
        className: 'mm-pet-slider',
        type: 'range',
        min: 160,
        max: 420,
        step: 10,
        value: settings.petSize,
        onChange: (event) => onChange({ ...settings, petSize: Number(event.target.value) }),
        onClick: (event) => event.stopPropagation(),
      }),
    ),
    h('div', { className: 'mm-pet-field' },
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '毛玻璃'),
        h('span', { className: 'mm-pet-value' }, settings.glass === 0 ? '全透' : settings.glass + ' %'),
      ),
      h('input', {
        className: 'mm-pet-slider',
        type: 'range',
        min: 0,
        max: 100,
        step: 5,
        value: settings.glass,
        onChange: (event) => onChange({ ...settings, glass: Number(event.target.value) }),
        onClick: (event) => event.stopPropagation(),
      }),
    ),
    row('气泡停留', h('div', { className: 'mm-pet-stepper' },
      h('button', {
        type: 'button',
        className: 'mm-pet-step',
        onClick: (event) => { event.stopPropagation(); onChange({ ...settings, autoHideSeconds: Math.max(1, settings.autoHideSeconds - 1) }) },
        title: '减少 1 秒',
      }, '−'),
      h('span', { className: 'mm-pet-step-value' }, settings.autoHideSeconds + ' 秒'),
      h('button', {
        type: 'button',
        className: 'mm-pet-step',
        onClick: (event) => { event.stopPropagation(); onChange({ ...settings, autoHideSeconds: Math.min(120, settings.autoHideSeconds + 1) }) },
        title: '增加 1 秒',
      }, '+'),
    )),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '上次更新'),
      h('span', null, lastUpdate),
    ),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '收纳到侧边'),
      h('button', {
        type: 'button',
        onClick: () => onChange({ ...settings, dock: !settings.dock }),
        style: {
          font: 'inherit', fontSize: '11px', padding: '2px 10px', borderRadius: '999px', cursor: 'pointer',
          color: 'inherit', background: 'transparent',
          border: '1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18))',
          opacity: settings.dock ? 1 : 0.5,
        },
      }, settings.dock ? '开' : '关'),
    ),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '点击音效'),
      h('button', {
        type: 'button',
        onClick: () => onChange({ ...settings, sound: !settings.sound }),
        style: {
          font: 'inherit', fontSize: '11px', padding: '2px 10px', borderRadius: '999px', cursor: 'pointer',
          color: 'inherit', background: 'transparent',
          border: '1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18))',
          opacity: settings.sound ? 1 : 0.5,
        },
      }, settings.sound ? '开' : '关'),
    ),
    soundRow('按下音效', 'press'),
    soundRow('松开音效', 'release'),
    h('div', { className: 'mm-pet-version' }, PET_VERSION),
  )
}

function PetText({ state, summary, onRefresh, onClose, fontSize, flip }) {
  const h = React.createElement
  const textStyle = { fontSize: fontSize + 'px', left: flip ? '20.7%' : '9.3%' }
  const line = (content, key, delay, className) => h('div', {
    key,
    className: 'mm-pet-line' + (className ? ' ' + className : ''),
    style: { animationDelay: delay + 'ms' },
  }, content)
  const amountContent = (symbol, text) => [
    symbol === '' ? null : h('span', { key: 'symbol', className: 'mm-pet-symbol' }, symbol),
    h('span', { key: 'number' }, text),
  ]

  if (summary !== null) {
    const costKnown = summary.cost !== undefined && summary.cost !== null && Number.isFinite(Number(summary.cost))
    const costText = costKnown ? formatCost(Number(summary.cost)) : '未定价'
    const meta = formatTokens(Number(summary.tokens)) + ' tok' + (summary.model ? ' · ' + summary.model : '')
    return h('div', { className: 'mm-pet-text', style: textStyle, onClick: onRefresh, title: '点击刷新' },
      line('本轮花费', 's1', 0, 'mm-pet-label'),
      line(amountContent(costKnown ? '¥' : '', costText), 's2', 70, 'mm-pet-amount'),
      line(meta, 's3', 140, 'mm-pet-muted'),
    )
  }
  if (state.kind === 'error') {
    return h('div', { className: 'mm-pet-text', style: textStyle, onClick: onRefresh, title: '点击重试' },
      line('MiniMax 余额', 'l1', 0, 'mm-pet-label'),
      line('查询失败', 'l2', 60, 'mm-pet-amount'),
      line(String(state.message || '').slice(0, 40), 'l3', 120, 'mm-pet-muted'),
    )
  }
  if (state.kind !== 'ok') {
    return h('div', { className: 'mm-pet-text', style: textStyle },
      line('MiniMax 余额', 'l1', 0, 'mm-pet-label'),
      line('正在查询…', 'l2', 60, 'mm-pet-muted'),
    )
  }

  const data = state.data
  const symbol = SYMBOL[data.currency] || ''
  const amountText = Number(data.available).toFixed(2)
  const today = data.today
  const todayText = '今日消耗 ¥' + formatCost(Number(today && Number.isFinite(Number(today.cost)) ? today.cost : 0))
  const roundsText = (today && Number.isFinite(Number(today.turns)) ? today.turns : 0) + ' 轮'

  return h('div', { className: 'mm-pet-text', style: textStyle, onClick: onRefresh, title: '点击刷新' },
    line('MiniMax 余额', 'l1', 0, 'mm-pet-label'),
    line(amountContent(symbol, amountText), 'l2', 70, 'mm-pet-amount'),
    line(todayText, 'l3', 140, 'mm-pet-muted mm-pet-today'),
    line(roundsText, 'l4', 210, 'mm-pet-rounds'),
  )
}

function MiniMaxPet() {
  const h = React.createElement
  const [stage, setStage] = React.useState(1)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [settingsClosing, setSettingsClosing] = React.useState(false)
  const [settingsLocked, setSettingsLocked] = React.useState(false)
  const settingsLockTimer = React.useRef(null)
  const settingsCloseTimer = React.useRef(null)
  const settingsIdleTimer = React.useRef(null)

  const clearSettingsIdle = () => {
    if (settingsIdleTimer.current !== null) {
      window.clearTimeout(settingsIdleTimer.current)
      settingsIdleTimer.current = null
    }
  }

  const closeSettings = () => {
    clearSettingsIdle()
    if (settingsCloseTimer.current !== null) window.clearTimeout(settingsCloseTimer.current)
    setSettingsClosing(true)
    settingsCloseTimer.current = window.setTimeout(() => {
      settingsCloseTimer.current = null
      setSettingsOpen(false)
      setSettingsClosing(false)
    }, 190)
  }

  const startSettingsIdle = () => {
    clearSettingsIdle()
    settingsIdleTimer.current = window.setTimeout(() => {
      settingsIdleTimer.current = null
      closeSettings()
    }, 3000)
  }

  const openSettings = () => {
    if (settingsCloseTimer.current !== null) {
      window.clearTimeout(settingsCloseTimer.current)
      settingsCloseTimer.current = null
    }
    setSettingsClosing(false)
    setSettingsOpen(true)
    setSettingsLocked(true)
    if (settingsLockTimer.current !== null) window.clearTimeout(settingsLockTimer.current)
    settingsLockTimer.current = window.setTimeout(() => {
      settingsLockTimer.current = null
      setSettingsLocked(false)
    }, 160)
    startSettingsIdle()
  }

  React.useEffect(() => {
    if (!settingsOpen) return undefined
    const onDown = (event) => {
      const target = event.target
      if (!(target instanceof Node)) return
      const panel = document.querySelector('.mm-pet-settings')
      const gear = document.querySelector('.mm-pet-gear')
      if (panel && panel.contains(target)) return
      if (gear && gear.contains(target)) return
      closeSettings()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [settingsOpen])
  const [state, setState] = React.useState({ kind: 'loading' })
  const [settings, setSettings] = React.useState(readSettings)
  const [pos, setPos] = React.useState(null)
  const [summary, setSummary] = React.useState(null)
  const [pressed, setPressed] = React.useState(false)
  const [artReady, setArtReady] = React.useState(false)
  const pendingOpen = React.useRef(false)
  const [collapsed, setCollapsed] = React.useState(false)
  const [flipped, setFlipped] = React.useState(false)
  const posRef = React.useRef(null)
  const audioRef = React.useRef({ press: null, release: null })
  const nodesRef = React.useRef({ press: null, release: null })
  const dockLeaveTimer = React.useRef(null)
  const drag = React.useRef(null)
  const hideTimer = React.useRef(null)
  const stageTimers = React.useRef([])
  const settingsRef = React.useRef(settings)
  settingsRef.current = settings

  const load = React.useCallback(async (force) => {
    try {
      const response = await fetch(STATE_URL + (force ? '?refresh=1' : ''), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      const data = await response.json()
      if (!data || data.ok !== true) {
        setState({ kind: 'error', message: data && data.error ? data.error : '查询失败' })
        return
      }
      setState({ kind: 'ok', data })
    } catch (error) {
      setState({ kind: 'error', message: error && error.message ? error.message : String(error) })
    }
  }, [])

  const clearStageTimers = () => {
    for (const timer of stageTimers.current) window.clearTimeout(timer)
    stageTimers.current = []
  }

  const clearHide = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
  }

  const scheduleHide = React.useCallback(() => {
    clearHide()
    const seconds = settingsRef.current.autoHideSeconds
    hideTimer.current = window.setTimeout(() => {
      setStage(1)
      setSummary(null)
      hideTimer.current = null
    }, Math.max(1, seconds) * 1000)
  }, [])

  const runSequence = React.useCallback(() => {
    clearStageTimers()
    setStage(1)
    for (let index = 2; index <= FRAME_COUNT; index += 1) {
      stageTimers.current.push(window.setTimeout(() => setStage(index), (index - 1) * 120))
    }
    scheduleHide()
  }, [scheduleHide])

  React.useEffect(() => {
    const images = []
    for (let index = 1; index <= FRAME_COUNT; index += 1) {
      const image = new Image()
      image.src = ART_BASE + index + '.png'
      images.push(image)
    }
    let cancelled = false
    Promise.all(images.map((image) => (typeof image.decode === 'function'
      ? image.decode().catch(() => {})
      : Promise.resolve())))
      .then(() => { if (!cancelled) setArtReady(true) })
    return () => {
      cancelled = true
      images.length = 0
    }
  }, [])

  React.useEffect(() => {
    const check = () => {
      if (drag.current !== null) return
      const current = posRef.current
      if (current === null) return
      const size = settingsRef.current.petSize
      const next = avoidObstacle(current, size, current.x + size / 2 < window.innerWidth / 2)
      if (next.x === current.x && next.y === current.y) return
      posRef.current = next
      setPos(next)
      setFlipped(next.x + size / 2 < window.innerWidth / 2)
    }
    const first = window.setTimeout(check, 700)
    const timer = window.setInterval(check, 1500)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [])

  React.useEffect(() => {
    if (artReady && pendingOpen.current) {
      pendingOpen.current = false
      runSequence()
    }
  }, [artReady, runSequence])

  const customPress = settings.sounds && typeof settings.sounds.press === 'string' ? settings.sounds.press : ''
  const customRelease = settings.sounds && typeof settings.sounds.release === 'string' ? settings.sounds.release : ''

  React.useEffect(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return undefined
    if (audioContext === undefined) audioContext = new Ctx()
    const context = audioContext
    let cancelled = false

    const load = async (url, key) => {
      try {
        const response = await fetch(url)
        const data = await response.arrayBuffer()
        const buffer = await context.decodeAudioData(data)
        if (!cancelled) audioRef.current = { ...audioRef.current, [key]: buffer }
      } catch {
        // 解码失败就保持空，播放时会退回合成音
      }
    }

    load(customPress !== '' ? customPress : '/minimax-balance/sfx/press.wav', 'press')
    load(customRelease !== '' ? customRelease : '/minimax-balance/sfx/release.wav', 'release')

    return () => {
      cancelled = true
      audioRef.current = { press: null, release: null }
    }
  }, [customPress, customRelease])

  const stopAllSounds = () => {
    const now = audioContext === undefined ? 0 : audioContext.currentTime
    for (const key of ['press', 'release']) {
      const node = nodesRef.current[key]
      if (!node) continue
      try {
        const gain = node.gain.gain
        gain.cancelScheduledValues(now)
        gain.setValueAtTime(gain.value, now)
        gain.linearRampToValueAtTime(0.0001, now + 0.014)
        node.source.stop(now + 0.018)
      } catch {
        // 已经结束的源会抛错，忽略
      }
      nodesRef.current = { ...nodesRef.current, [key]: null }
    }
  }

  const playSound = (which, force) => {
    if (force !== true && settingsRef.current.sound !== true) return
    // 以用户最新输入为准：先掐断所有还在播的音效
    stopAllSounds()
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) {
        playPop()
        return
      }
      if (audioContext === undefined) audioContext = new Ctx()
      const context = audioContext
      if (context.state === 'suspended') context.resume().catch(() => {})
      const buffer = audioRef.current[which]
      if (!buffer) {
        playPop()
        return
      }
      const source = context.createBufferSource()
      source.buffer = buffer
      const gain = context.createGain()
      const now = context.currentTime
      // 6ms 淡入，避免起音爆点
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(1, now + 0.006)
      source.connect(gain)
      gain.connect(context.destination)
      source.onended = () => {
        const current = nodesRef.current[which]
        if (current && current.source === source) nodesRef.current = { ...nodesRef.current, [which]: null }
      }
      source.start(now)
      nodesRef.current = { ...nodesRef.current, [which]: { source, gain } }
    } catch {
      playPop()
    }
  }

  React.useEffect(() => {
    const saved = readPos()
    const initial = saved ?? { x: window.innerWidth - 430, y: window.innerHeight - 270 }
    const initialPos = avoidObstacle(
      snapPos(initial, settingsRef.current.snapPx, settingsRef.current.petSize),
      settingsRef.current.petSize,
      initial.x + settingsRef.current.petSize / 2 < window.innerWidth / 2,
    )
    posRef.current = initialPos
    setPos(initialPos)
    setFlipped(initialPos.x + settingsRef.current.petSize / 2 < window.innerWidth / 2)
    const onResize = () => {
      if (posRef.current === null) return
      const next = avoidObstacle(
        snapPos(posRef.current, settingsRef.current.snapPx, settingsRef.current.petSize),
        settingsRef.current.petSize,
        posRef.current.x + settingsRef.current.petSize / 2 < window.innerWidth / 2,
      )
      posRef.current = next
      setPos(next)
      setFlipped(next.x + settingsRef.current.petSize / 2 < window.innerWidth / 2)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      clearHide()
      clearStageTimers()
    }
  }, [])

  React.useEffect(() => {
    load(false)
    const timer = window.setInterval(() => load(false), 60000)
    return () => window.clearInterval(timer)
  }, [load])

  React.useEffect(() => {
    let stopped = false
    let baseline = null
    const check = async () => {
      try {
        const response = await fetch(STATE_URL, { headers: { Accept: 'application/json' }, cache: 'no-store' })
        const data = await response.json()
        if (stopped || !data || data.ok !== true || !data.lastTurn) return
        const at = Date.parse(data.lastTurn.at)
        if (!Number.isFinite(at)) return
        if (baseline === null) {
          baseline = at
          return
        }
        if (at <= baseline) return
        baseline = at
        if (Date.now() - at > 180000) return
        setSummary(data.lastTurn)
        runSequence()
      } catch {
        // 轮询失败忽略，下一轮再试
      }
    }
    const timer = window.setInterval(check, 5000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [runSequence])

  React.useEffect(() => {
    if (!pos) return
    try {
      window.localStorage.setItem(POS_KEY, JSON.stringify(pos))
    } catch {
      // 位置持久化是尽力而为
    }
  }, [pos])

  React.useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // 设置持久化是尽力而为
    }
    if (posRef.current !== null) {
      const side = posRef.current.x + settings.petSize / 2 < window.innerWidth / 2 ? 'left' : 'right'
      const dockedPos = settings.dock === true
        ? { x: side === 'left' ? 0 : window.innerWidth - settings.petSize, y: posRef.current.y }
        : snapPos(posRef.current, settings.snapPx, settings.petSize)
      const next = avoidObstacle(dockedPos, settings.petSize, side === 'left')
      posRef.current = next
      setPos(next)
      setFlipped(settings.dock === true ? side === 'left' : next.x + settings.petSize / 2 < window.innerWidth / 2)
      setCollapsed(settings.dock === true)
    }
  }, [settings])

  const onPointerDown = (event) => {
    if (!pos) return
    if (event.button !== undefined && event.button !== 0) return
    drag.current = { x: event.clientX, y: event.clientY, px: pos.x, py: pos.y, moved: false }
    if (event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId)
    setPressed(true)
    playSound('press')
  }

  const onPointerMove = (event) => {
    const current = drag.current
    if (!current) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.moved && Math.abs(dx) + Math.abs(dy) > 6) current.moved = true
    if (current.moved) {
      const next = clampPos(current.px + dx, current.py + dy, settingsRef.current.petSize)
      posRef.current = next
      setPos(next)
    }
  }

  const onPointerUp = () => {
    const current = drag.current
    drag.current = null
    if (!current) return
    setPressed(false)
    playSound('release')
    if (current.moved) {
      const latest = posRef.current ?? pos
      if (settingsRef.current.dock === true) {
        const size = settingsRef.current.petSize
        const side = latest.x + size / 2 < window.innerWidth / 2 ? 'left' : 'right'
        const dockedPos = avoidObstacle(
          { x: side === 'left' ? 0 : window.innerWidth - size, y: latest.y },
          size,
          side === 'left',
        )
        posRef.current = dockedPos
        setPos(dockedPos)
        setFlipped(side === 'left')
        setCollapsed(true)
        return
      }
      const next = avoidObstacle(
        snapPos(latest, settingsRef.current.snapPx, settingsRef.current.petSize),
        settingsRef.current.petSize,
        latest.x + settingsRef.current.petSize / 2 < window.innerWidth / 2,
      )
      posRef.current = next
      setPos(next)
      setFlipped(next.x + settingsRef.current.petSize / 2 < window.innerWidth / 2)
      return
    }
    closeSettings()
    setSummary(null)
    if (stage < FRAME_COUNT) {
      if (artReady) runSequence()
      else pendingOpen.current = true
    } else {
      scheduleHide()
    }
    load(true)
  }

  const lastUpdate = state.kind === 'ok'
    ? new Date(state.data.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    : '—'

  const align = pos !== null && pos.x + settings.petSize / 2 > window.innerWidth / 2 ? 'right' : 'left'
  const flip = flipped
  const docked = settings.dock === true
  const collapseOffset = docked && collapsed
    ? (align === 'left' ? -(settings.petSize - 26) : settings.petSize - 26)
    : 0
  const pickSound = (which, file) => {
    if (file === null || file === undefined) {
      setSettings((current) => ({ ...current, sounds: { ...current.sounds, [which]: '' } }))
      return
    }
    if (file.size > 1.5 * 1024 * 1024) {
      window.alert('音效文件不能超过 1.5 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : ''
      if (url === '') return
      setSettings((current) => ({ ...current, sounds: { ...current.sounds, [which]: url } }))
    }
    reader.readAsDataURL(file)
  }

  const enterDock = () => {
    if (!docked) return
    if (dockLeaveTimer.current !== null) {
      window.clearTimeout(dockLeaveTimer.current)
      dockLeaveTimer.current = null
    }
    setCollapsed(false)
  }
  const leaveDock = () => {
    if (!docked) return
    if (dockLeaveTimer.current !== null) window.clearTimeout(dockLeaveTimer.current)
    dockLeaveTimer.current = window.setTimeout(() => {
      setCollapsed(true)
      dockLeaveTimer.current = null
    }, 160)
  }
  const fontSize = Math.max(11, Math.round(settings.petSize * 0.058))
  const visibleStage = stage

  return h('div', {
    className: 'mm-pet-root',
    style: {
      left: pos ? pos.x : 0,
      top: pos ? pos.y : 0,
      visibility: pos ? 'visible' : 'hidden',
      '--mm-ink': '#7c1b1b',
      '--mm-ink-soft': 'rgba(124, 27, 27, 0.62)',
    },
  },
  h('style', null, STYLES),
  docked && collapsed ? h('div', {
    className: 'mm-pet-dock-strip' + (align === 'left' ? ' mm-dock-left' : ' mm-dock-right'),
    style: {
      top: Math.round(settings.petSize * 0.43) + 'px',
      height: Math.round(settings.petSize * 0.57) + 'px',
      [align === 'left' ? 'left' : 'right']: 0,
    },
    onPointerEnter: enterDock,
  },
    h('span', { className: 'mm-pet-dock-grip' }, align === 'left' ? '›' : '‹'),
  ) : null,
  h('div', {
    className: 'mm-pet-frame',
    style: {
      width: settings.petSize + 'px',
      height: settings.petSize + 'px',
      transform: 'translateX(' + collapseOffset + 'px)' + (pressed ? ' scale(1.04, .84)' : ''),
      transitionDuration: pressed ? '90ms' : '220ms',
    },
    onPointerEnter: enterDock,
    onPointerLeave: leaveDock,
  },
    h('div', { className: 'mm-pet-art-layer', style: { transform: flip ? 'scaleX(-1)' : 'none' } },
      Array.from({ length: FRAME_COUNT }, (_, index) => h('img', {
          key: index + 1,
          className: 'mm-pet-frame-img',
          src: ART_BASE + (index + 1) + '.png',
          alt: '',
          draggable: false,
          decoding: 'sync',
          style: { opacity: visibleStage === index + 1 ? 1 : 0 },
        })),
    ),
    visibleStage === FRAME_COUNT
      ? h(PetText, {
        state,
        summary,
        fontSize,
        flip,
        onRefresh: () => { load(true); scheduleHide() },
        onClose: () => { setStage(1); setSummary(null); clearHide() },
      })
      : null,
    h('div', {
      className: 'mm-pet-hit',
      style: flip ? { left: 0, right: 'auto' } : undefined,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      title: 'MiniMax 余额 · 点击查看，拖动可移动',
    }),
    h('div', {
      className: 'mm-pet-gear',
      style: {
        top: '36%',
        right: flip ? 'auto' : '3px',
        left: flip ? '3px' : 'auto',
        transform: pressed ? 'scale(.9615, 1.1905)' : 'none',
      },
      title: '桌宠设置',
      onPointerDown: (event) => {
        event.stopPropagation()
        event.preventDefault()
        setStage(1)
        if (settingsOpen) closeSettings()
        else openSettings()
      },
    }, h('span', { dangerouslySetInnerHTML: { __html: GEAR_SVG } })),
  ),
  settingsOpen ? h(Settings, {
    settings,
    onChange: (next) => setSettings(next),
    lastUpdate,
    closing: settingsClosing,
    locked: settingsLocked,
    onEnter: clearSettingsIdle,
    onLeave: startSettingsIdle,
    onPick: pickSound,
    onPreview: (which) => playSound(which, true),
    onClose: () => setSettingsOpen(false),
    style: {
      position: 'absolute',
      bottom: `${Math.round(settings.petSize * 0.64) + 10}px`,
      ...(align === 'right' ? { right: 0 } : { left: 0 }),
    },
  }) : null,
  )
}

window.__ModuleLoader__.load({
  id: '@local/minimax-balance-octo',
  factory(require) {
    React = require('react')
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'minimax-pet',
          order: 30,
        }, MiniMaxPet))
      },
    }
  },
})
