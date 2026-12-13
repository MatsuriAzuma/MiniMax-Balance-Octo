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
const PACKS_URL = '/minimax-balance/packs'

function glassStyle(glass) {
  const ratio = Math.min(100, Math.max(0, Number(glass) || 0)) / 100
  return {
    '--mm-glass-bg': 'rgba(255, 250, 244, ' + (0.34 * ratio).toFixed(3) + ')',
    '--mm-glass-filter': 'blur(' + (13 * ratio).toFixed(1) + 'px) saturate(' + (1 + 0.5 * ratio).toFixed(2) + ')',
  }
}

function artUrl(index, skin) {
  const base = ART_BASE + index + '.png'
  return skin && skin !== 'default' ? base + '?pack=' + encodeURIComponent(skin) : base
}

/** 由模块工厂注入，组件在渲染时引用。 */
let React
/** 懒创建的 WebAudio 上下文；用户点击等于手势，可直接 resume。 */
let audioContext

const DEFAULT_PET_SIZE = 250
const DEFAULT_SETTINGS = { snapPx: 100, autoHideSeconds: 5, petSize: 250, sound: true, dock: false, glass: 100, rightClickMenu: true, wheelSize: true, inertia: true, skin: 'default', sounds: { press: '', release: '' } }

const PET_VERSION = 'v0.11.0'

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
    rightClickMenu: merged.rightClickMenu !== false,
    wheelSize: merged.wheelSize !== false,
    inertia: merged.inertia !== false,
    skin: typeof merged.skin === 'string' && merged.skin !== '' ? merged.skin : 'default',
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
  if (!Number.isFinite(value) || value <= 0) return '0.00'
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
.mm-pet-warn { color: #c62828; opacity: .92; }
.mm-pet-cat { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box;
  margin-top: 3px; padding: 6px 9px; border-radius: 10px; cursor: pointer; font: inherit; color: inherit;
  background: rgba(255, 255, 255, 0.42); border: 1px solid rgba(124, 27, 27, 0.14); text-align: left; }
.mm-pet-cat:hover { background: rgba(255, 255, 255, 0.78); }
.mm-pet-cat.mm-active { border-color: rgba(124, 27, 27, 0.42); background: rgba(255, 255, 255, 0.92); }
.mm-pet-cat-name { font-size: 12px; font-weight: 700; white-space: nowrap; }
.mm-pet-cat-sum { flex: 1; min-width: 0; font-size: 10px; opacity: .62; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mm-pet-cat-arrow { font-size: 12px; opacity: .55; }
.mm-pet-sub { animation: mm-pet-open .18s ease-out both; }
.mm-pet-pack { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; box-sizing: border-box;
  margin-top: 6px; padding: 6px 9px; border-radius: 9px; cursor: pointer; font: inherit; font-size: 11px; color: inherit;
  background: rgba(255, 255, 255, 0.42); border: 1px solid rgba(124, 27, 27, 0.14); text-align: left; }
.mm-pet-pack:hover { background: rgba(255, 255, 255, 0.78); }
.mm-pet-pack.mm-active { border-color: rgba(124, 27, 27, 0.42); background: rgba(255, 255, 255, 0.92); }
.mm-pet-pack-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mm-pet-pack-tick { opacity: .75; }
.mm-pet-hint { margin-top: 8px; font-size: 10px; line-height: 1.5; opacity: .6; }
.mm-pet-console { display: block; margin-top: 10px; font-size: 11px; text-align: center; color: var(--mm-ink, #7c1b1b);
  text-decoration: none; padding: 6px 8px; border-radius: 9px; border: 1px solid rgba(124, 27, 27, 0.2);
  background: rgba(255, 255, 255, 0.5); }
.mm-pet-console:hover { background: rgba(255, 255, 255, 0.85); }
.mm-pet-version { margin-top: 16px; font-size: 10px; text-align: right; opacity: .42; letter-spacing: .04em; }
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
.mm-pet-settings { width: 222px; box-sizing: border-box; padding: 8px 12px 10px; border-radius: 14px; pointer-events: auto;
  background: var(--mm-glass-bg, rgba(255, 250, 244, 0.34)); color: var(--mm-ink, #7c1b1b);
  backdrop-filter: var(--mm-glass-filter, blur(13px) saturate(1.5));
  -webkit-backdrop-filter: var(--mm-glass-filter, blur(13px) saturate(1.5));
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow:
    0 14px 36px rgba(124, 27, 27, 0.2),
    0 1px 0 rgba(255, 255, 255, 0.9) inset,
    0 0 0 1px rgba(124, 27, 27, 0.12) inset;
  font-size: 12px; user-select: none;
  animation: mm-pet-open .18s ease-out both; }
.mm-pet-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 5px; }
.mm-pet-row:first-child { margin-top: 0; }
.mm-pet-title { font-weight: 600; font-size: 12px; }
.mm-pet-input { width: 52px; box-sizing: border-box; padding: 2px 5px; text-align: right; font: inherit; font-size: 11px;
  color: inherit; background: transparent; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18)); }
.mm-pet-input:focus { outline: 2px solid rgba(120,140,255,.45); outline-offset: 1px; }
.mm-pet-field { margin-top: 10px; }
.mm-pet-value { font-size: 11px; font-variant-numeric: tabular-nums; }
.mm-pet-slider { width: 100%; margin: 4px 0 2px; height: 18px; cursor: pointer;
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

const SETTINGS_CATEGORIES = [
  { key: 'behavior', label: '行为' },
  { key: 'interaction', label: '交互' },
  { key: 'skin', label: '皮肤' },
  { key: 'sound', label: '音效' },
  { key: 'about', label: '关于' },
]

const SUBMENU_TITLES = {
  appearance: '外观',
  behavior: '行为',
  interaction: '交互',
  skin: '皮肤',
  sound: '音效',
  about: '关于',
}

function Settings({ settings, onChange, activeSubmenu, onOpenSubmenu, style, closing, onEnter, onLeave, locked }) {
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

  const slider = (value, min, max, step, handler) => h('input', {
    className: 'mm-pet-slider',
    type: 'range',
    min, max, step,
    value,
    onChange: (event) => handler(Number(event.target.value)),
    onClick: (event) => event.stopPropagation(),
  })

  const summary = {
    behavior: settings.autoHideSeconds + 's · ' + (settings.dock ? '已收纳' : '不收纳'),
    interaction: (settings.sound ? '音效开' : '音效关') + ' · ' + (settings.rightClickMenu ? '右键开' : '右键关'),
    skin: settings.skin === 'default' ? '内置' : settings.skin,
    sound: '按下 / 松开 可自定义',
    about: PET_VERSION,
  }

  return h('div', {
    ref: selfRef,
    className: 'mm-pet-settings' + (closing ? ' mm-closing' : ''),
    style: locked
      ? { ...style, ...glassStyle(settings.glass), pointerEvents: 'none' }
      : { ...style, ...glassStyle(settings.glass) },
    onClick: (event) => event.stopPropagation(),
    onPointerEnter: onEnter,
    onPointerLeave: onLeave,
    onPointerDown: onEnter,
  },
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-title' }, '啵啵设置'),
    ),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '桌宠大小'),
      h('span', { className: 'mm-pet-value' },
        settings.petSize + ' px',
        h('button', {
          type: 'button',
          className: 'mm-pet-reset',
          style: { marginLeft: '6px' },
          onClick: (event) => { event.stopPropagation(); onChange({ ...settings, petSize: DEFAULT_PET_SIZE }) },
          title: '恢复默认大小',
        }, '重置'),
      ),
    ),
    slider(settings.petSize, 160, 420, 10, (value) => onChange({ ...settings, petSize: value })),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '毛玻璃'),
      h('span', { className: 'mm-pet-value' }, settings.glass === 0 ? '全透' : settings.glass + ' %'),
    ),
    slider(settings.glass, 0, 100, 5, (value) => onChange({ ...settings, glass: value })),
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-muted' }, '吸附距离'),
      h('span', { className: 'mm-pet-value' }, settings.snapPx === 0 ? '关闭' : settings.snapPx + ' px'),
    ),
    slider(settings.snapPx, 0, 200, 5, (value) => onChange({ ...settings, snapPx: value })),
    SETTINGS_CATEGORIES.map((cat) => h('button', {
      key: cat.key,
      type: 'button',
      className: 'mm-pet-cat' + (activeSubmenu === cat.key ? ' mm-active' : ''),
      onClick: (event) => { event.stopPropagation(); onOpenSubmenu(cat.key) },
    },
      h('span', { className: 'mm-pet-cat-name' }, cat.label),
      h('span', { className: 'mm-pet-cat-sum' }, summary[cat.key]),
      h('span', { className: 'mm-pet-cat-arrow' }, activeSubmenu === cat.key ? '‹' : '›'),
    )),
  )
}

function SettingsSubmenu({ kind, settings, onChange, lastUpdate, onPick, onPreview, packs, onReloadPacks, consoleUrl, style, closing, onEnter, onLeave, locked }) {
  const h = React.createElement

  const toggle = (label, active, onClick) => h('div', { className: 'mm-pet-row' },
    h('span', { className: 'mm-pet-muted' }, label),
    h('button', {
      type: 'button',
      onClick: () => onClick(),
      style: {
        font: 'inherit', fontSize: '11px', padding: '2px 10px', borderRadius: '999px', cursor: 'pointer',
        color: 'inherit', background: 'transparent',
        border: '1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,0.18))',
        opacity: active ? 1 : 0.5,
      },
    }, active ? '开' : '关'),
  )

  const slider = (value, min, max, step, handler) => h('input', {
    className: 'mm-pet-slider',
    type: 'range',
    min, max, step,
    value,
    onChange: (event) => handler(Number(event.target.value)),
    onClick: (event) => event.stopPropagation(),
  })

  const soundRow = (label, which) => {
    const custom = settings.sounds && settings.sounds[which] ? true : false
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
              if (file) onPick(which, file)
            },
          }),
        ),
        h('button', { type: 'button', className: 'mm-pet-reset', onClick: () => onPreview(which), title: '试听' }, '试听'),
        custom ? h('button', { type: 'button', className: 'mm-pet-reset', onClick: () => onPick(which, null), title: '恢复默认' }, '默认') : null,
      ),
    )
  }

  let body = null
  if (kind === 'behavior') {
    body = h(React.Fragment, null,
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '气泡停留'),
        h('div', { className: 'mm-pet-stepper' },
          h('button', {
            type: 'button', className: 'mm-pet-step',
            onClick: (event) => { event.stopPropagation(); onChange({ ...settings, autoHideSeconds: Math.max(1, settings.autoHideSeconds - 1) }) },
            title: '减少 1 秒',
          }, '−'),
          h('span', { className: 'mm-pet-step-value' }, settings.autoHideSeconds + ' 秒'),
          h('button', {
            type: 'button', className: 'mm-pet-step',
            onClick: (event) => { event.stopPropagation(); onChange({ ...settings, autoHideSeconds: Math.min(120, settings.autoHideSeconds + 1) }) },
            title: '增加 1 秒',
          }, '+'),
        ),
      ),
      toggle('收纳到侧边', settings.dock, () => onChange({ ...settings, dock: !settings.dock })),
    )
  } else if (kind === 'interaction') {
    body = h(React.Fragment, null,
      toggle('点击音效', settings.sound, () => onChange({ ...settings, sound: !settings.sound })),
      toggle('右键打开菜单', settings.rightClickMenu, () => onChange({ ...settings, rightClickMenu: !settings.rightClickMenu })),
      toggle('滚轮调大小', settings.wheelSize, () => onChange({ ...settings, wheelSize: !settings.wheelSize })),
      toggle('拖动惯性', settings.inertia, () => onChange({ ...settings, inertia: !settings.inertia })),
    )
  } else if (kind === 'skin') {
    body = h(React.Fragment, null,
      (packs || ['default']).map((name) => h('button', {
        key: name,
        type: 'button',
        className: 'mm-pet-pack' + (settings.skin === name ? ' mm-active' : ''),
        onClick: (event) => { event.stopPropagation(); onChange({ ...settings, skin: name }) },
      },
        h('span', { className: 'mm-pet-pack-name' }, name === 'default' ? '内置啵啵' : name),
        settings.skin === name ? h('span', { className: 'mm-pet-pack-tick' }, '✓') : null,
      )),
      h('div', { className: 'mm-pet-hint' }, '把四帧 PNG 放到 assets/packs/<名字>/ 下，命名 1-4.png，然后点重新扫描。'),
      h('button', {
        type: 'button',
        className: 'mm-pet-reset',
        style: { alignSelf: 'flex-start', marginTop: '8px' },
        onClick: (event) => { event.stopPropagation(); onReloadPacks() },
      }, '重新扫描'),
    )
  } else if (kind === 'sound') {
    body = h(React.Fragment, null,
      soundRow('按下音效', 'press'),
      soundRow('松开音效', 'release'),
    )
  } else {
    body = h(React.Fragment, null,
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '上次更新'),
        h('span', null, lastUpdate),
      ),
      h('div', { className: 'mm-pet-row' },
        h('span', { className: 'mm-pet-muted' }, '版本'),
        h('span', null, PET_VERSION),
      ),
      h('a', {
        className: 'mm-pet-console',
        href: consoleUrl,
        target: '_blank',
        rel: 'noreferrer',
        onClick: (event) => event.stopPropagation(),
      }, '打开 MiniMax 控制台 ↗'),
    )
  }

  return h('div', {
    className: 'mm-pet-settings mm-pet-sub' + (closing ? ' mm-closing' : ''),
    style: locked
      ? { ...style, ...glassStyle(settings.glass), pointerEvents: 'none' }
      : { ...style, ...glassStyle(settings.glass) },
    onClick: (event) => event.stopPropagation(),
    onPointerEnter: onEnter,
    onPointerLeave: onLeave,
    onPointerDown: onEnter,
  },
    h('div', { className: 'mm-pet-row' },
      h('span', { className: 'mm-pet-title' }, SUBMENU_TITLES[kind] || ''),
    ),
    body,
  )
}

function PetText({ state, summary, onRefresh, onClose, fontSize, flip, symbol }) {
  const h = React.createElement
  const currencySymbol = symbol || '¥'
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
      line(amountContent(costKnown ? currencySymbol : '', costText), 's2', 70, 'mm-pet-amount'),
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
  const unit = SYMBOL[data.currency] || ''
  const amountText = Number(data.available).toFixed(2)
  const today = data.today
  const todayText = '今日消耗 ' + (unit || currencySymbol) + formatCost(Number(today && Number.isFinite(Number(today.cost)) ? today.cost : 0))
  const roundsText = (today && Number.isFinite(Number(today.turns)) ? today.turns : 0) + ' 轮'
  const alertBelow = Number(data.alertBelow)
  const lowBalance = Number.isFinite(alertBelow) && alertBelow > 0 && Number(data.available) < alertBelow

  return h('div', { className: 'mm-pet-text', style: textStyle, onClick: onRefresh, title: '点击刷新' },
    line(lowBalance ? 'MiniMax 余额 · 偏低' : 'MiniMax 余额', 'l1', 0, lowBalance ? 'mm-pet-label mm-pet-warn' : 'mm-pet-label'),
    line(amountContent(unit, amountText), 'l2', 70, 'mm-pet-amount'),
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
  const [submenu, setSubmenu] = React.useState(null)
  const submenuIdleTimer = React.useRef(null)
  const submenuStateRef = React.useRef(null)

  React.useEffect(() => {
    submenuStateRef.current = submenu
  }, [submenu])

  React.useEffect(() => {
    settingsOpenRef.current = settingsOpen
  }, [settingsOpen])

  const clearSettingsIdle = () => {
    if (settingsIdleTimer.current !== null) {
      window.clearTimeout(settingsIdleTimer.current)
      settingsIdleTimer.current = null
    }
  }

  const closeSubmenu = () => {
    if (submenuIdleTimer.current !== null) {
      window.clearTimeout(submenuIdleTimer.current)
      submenuIdleTimer.current = null
    }
    setSubmenu(null)
  }

  const startSubmenuIdle = () => {
    if (submenuIdleTimer.current !== null) window.clearTimeout(submenuIdleTimer.current)
    submenuIdleTimer.current = window.setTimeout(() => {
      submenuIdleTimer.current = null
      setSubmenu(null)
    }, 3000)
  }

  const clearSubmenuIdle = () => {
    if (submenuIdleTimer.current !== null) {
      window.clearTimeout(submenuIdleTimer.current)
      submenuIdleTimer.current = null
    }
  }

  const openSubmenu = (key) => {
    if (submenu === key) {
      closeSubmenu()
      return
    }
    setSubmenu(key)
    startSubmenuIdle()
  }

  const closeSettings = () => {
    clearSettingsIdle()
    clearSubmenuIdle()
    setSubmenu(null)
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
    if (settingsRef.current.dock === true) setCollapsed(false)
    setSubmenu(null)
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
      const sub = document.querySelector('.mm-pet-sub')
      const panel = document.querySelector('.mm-pet-settings')
      const gear = document.querySelector('.mm-pet-gear')
      if (sub && sub.contains(target)) return
      if (panel && panel.contains(target)) {
        if (submenuStateRef.current !== null) closeSubmenu()
        return
      }
      if (gear && gear.contains(target)) return
      if (submenuStateRef.current !== null) {
        closeSubmenu()
        return
      }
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
  const settingsOpenRef = React.useRef(false)
  const drag = React.useRef(null)
  const flingRef = React.useRef(null)
  const hideTimer = React.useRef(null)
  const stageTimers = React.useRef([])
  const settingsRef = React.useRef(settings)
  settingsRef.current = settings

  const [packs, setPacks] = React.useState(['default'])

  const loadPacks = React.useCallback(async () => {
    try {
      const response = await fetch(PACKS_URL, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json()
      if (Array.isArray(data.packs) && data.packs.length > 0) setPacks(data.packs)
    } catch {}
  }, [])

  React.useEffect(() => { loadPacks() }, [loadPacks])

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
    setArtReady(false)
    const images = []
    for (let index = 1; index <= FRAME_COUNT; index += 1) {
      const image = new Image()
      image.src = artUrl(index, settings.skin)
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
  }, [settings.skin])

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
    if (flingRef.current !== null) {
      window.cancelAnimationFrame(flingRef.current)
      flingRef.current = null
    }
    drag.current = { x: event.clientX, y: event.clientY, px: pos.x, py: pos.y, moved: false, vx: 0, vy: 0, lastX: event.clientX, lastY: event.clientY, lastT: performance.now() }
    if (event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId)
    setPressed(true)
    playSound('press')
  }

  const onPointerMove = (event) => {
    const current = drag.current
    if (!current) return
    const now = performance.now()
    const dt = Math.max(1, now - (current.lastT ?? now))
    current.vx = (event.clientX - (current.lastX ?? event.clientX)) / dt
    current.vy = (event.clientY - (current.lastY ?? event.clientY)) / dt
    current.lastX = event.clientX
    current.lastY = event.clientY
    current.lastT = now
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.moved && Math.abs(dx) + Math.abs(dy) > 6) current.moved = true
    if (current.moved) {
      const next = clampPos(current.px + dx, current.py + dy, settingsRef.current.petSize)
      posRef.current = next
      setPos(next)
    }
  }

  React.useEffect(() => {
    const onWheel = (event) => {
      if (settingsRef.current.wheelSize !== true) return
      const target = event.target
      if (!(target instanceof Element) || target.closest('.mm-pet-hit') === null) return
      event.preventDefault()
      const direction = Math.sign(event.deltaY)
      if (direction === 0) return
      setSettings((current) => {
        const size = Math.max(160, Math.min(420, current.petSize - direction * 10))
        return size === current.petSize ? current : { ...current, petSize: size }
      })
    }
    window.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', onWheel, { capture: true })
  }, [])

  React.useEffect(() => {
    const current = posRef.current
    if (current === null) return
    const next = clampPos(current.x, current.y, settings.petSize)
    if (next.x === current.x && next.y === current.y) return
    posRef.current = next
    setPos(next)
  }, [settings.petSize])

  const fling = (vx, vy) => {
    if (flingRef.current !== null) window.cancelAnimationFrame(flingRef.current)
    let last = performance.now()
    const step = (now) => {
      const dt = Math.min(40, Math.max(6, now - last))
      last = now
      const current = posRef.current
      if (current === null) {
        flingRef.current = null
        return
      }
      const size = settingsRef.current.petSize
      const maxX = window.innerWidth - size
      const maxY = window.innerHeight - size
      let nextX = current.x + vx * dt
      let nextY = current.y + vy * dt
      if (nextX < 0) { nextX = 0; vx = -vx * 0.5 } else if (nextX > maxX) { nextX = maxX; vx = -vx * 0.5 }
      if (nextY < 0) { nextY = 0; vy = -vy * 0.5 } else if (nextY > maxY) { nextY = maxY; vy = -vy * 0.5 }
      const next = { x: nextX, y: nextY }
      posRef.current = next
      setPos(next)
      const damp = Math.pow(0.9, dt / 16)
      vx *= damp
      vy *= damp
      if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) {
        flingRef.current = null
        const settled = avoidObstacle(snapPos(next, settingsRef.current.snapPx, size), size, next.x + size / 2 < window.innerWidth / 2)
        posRef.current = settled
        setPos(settled)
        setFlipped(settled.x + size / 2 < window.innerWidth / 2)
        return
      }
      flingRef.current = window.requestAnimationFrame(step)
    }
    flingRef.current = window.requestAnimationFrame(step)
  }

  const toggleSettingsByMenu = (event) => {
    if (event !== undefined && event.preventDefault) event.preventDefault()
    if (settingsRef.current.rightClickMenu !== true) return
    if (settingsOpen) closeSettings()
    else openSettings()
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
      const speed = Math.hypot(current.vx || 0, current.vy || 0)
      if (settingsRef.current.inertia === true && speed > 0.05) {
        const scale = Math.min(1, 2.6 / speed)
        fling((current.vx || 0) * scale, (current.vy || 0) * scale)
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
  const consoleUrl = (() => {
    const base = state !== null && typeof state === 'object' && typeof state.base === 'string' ? state.base : ''
    return base.includes('minimax.io') ? 'https://platform.minimax.io/' : 'https://platform.minimaxi.com/'
  })()

  const panelBottomOffset = Math.round(settings.petSize * 0.64) + 10
  const panelMaxHeight = pos === null
    ? undefined
    : Math.max(200, Math.round(pos.y + settings.petSize - panelBottomOffset - 8))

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
      if (settingsOpenRef.current) {
        dockLeaveTimer.current = null
        return
      }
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
    onContextMenu: toggleSettingsByMenu,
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
          src: artUrl(index + 1, settings.skin),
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
        symbol: state !== null && state.kind === 'ok' && state.data ? (SYMBOL[state.data.currency] || '¥') : '¥',
        onRefresh: () => { load(true); scheduleHide() },
        onClose: () => { setStage(1); setSummary(null); clearHide() },
      })
      : null,
    h('div', {
      className: 'mm-pet-hit',
      style: flip ? { left: 0, right: 'auto' } : undefined,
      onContextMenu: toggleSettingsByMenu,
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
    activeSubmenu: submenu,
    onOpenSubmenu: openSubmenu,
    closing: settingsClosing,
    locked: settingsLocked,
    onEnter: clearSettingsIdle,
    onLeave: startSettingsIdle,
    style: {
      position: 'absolute',
      bottom: panelBottomOffset + 'px',
      maxHeight: panelMaxHeight === undefined ? undefined : panelMaxHeight + 'px',
      overflowY: 'auto',
      ...(align === 'right' ? { right: 0 } : { left: 0 }),
    },
  }) : null,
  settingsOpen && submenu !== null ? h(SettingsSubmenu, {
    kind: submenu,
    settings,
    onChange: (next) => setSettings(next),
    lastUpdate,
    packs,
    onReloadPacks: loadPacks,
    consoleUrl,
    locked: settingsLocked,
    onPick: pickSound,
    onPreview: (which) => playSound(which, true),
    onEnter: clearSubmenuIdle,
    onLeave: startSubmenuIdle,
    style: {
      position: 'absolute',
      bottom: panelBottomOffset + 'px',
      maxHeight: panelMaxHeight === undefined ? undefined : panelMaxHeight + 'px',
      overflowY: 'auto',
      ...(align === 'right' ? { right: '258px' } : { left: '258px' }),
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
