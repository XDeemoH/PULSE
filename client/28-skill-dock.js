    /* ── 技能推荐栏：输入框左侧的三个槽位 + 向上展开的四栏面板 ───── */

    /**
     * 挂载方式与宿主自己的 message-feedback 相同：在 `conversation.input.overlay`（输入框卡片内、按会话）
     * 放一个不可见探针，用 closest('[data-composer-card]') 找到卡片，再把可见部分 portal 到 body
     * （槽位约定写明：固定定位的浮层必须 portal 到 document.body，因为停靠的输入框会裁剪它们）。
     * 位置跟随卡片矩形：ResizeObserver 盯卡片和对话列，拖动对话框宽度时立即重排；再加 resize 与 1s 兜底。
     * 留白 ≥ 176px 显示三个槽位，≥ 56px 收成一个按钮，再窄就隐藏。
     * 推荐来自 /dsh-running-panel/skill-suggest（本地打分，不调模型）；启用停用技能走 /park，先确认、可撤销。
     */
    var SD_FULL = 176
    var SD_MINI = 56
    var SD_LIB_MAX = 20
    var SD_GROUPS = [
      ['visual', 'sdGVisual'],
      ['code', 'sdGCode'],
      ['thought', 'sdGThought'],
      ['ops', 'sdGOps'],
    ]
    var SD_CSS = [
      '.__rp_sd{position:fixed;z-index:35;display:flex;align-items:flex-end;gap:6px;padding:7px 9px 5px 7px;border-radius:4px;box-sizing:border-box;color:#d9dee2;font-size:12px;--rp-amber:#ff7f00;background:linear-gradient(90deg,rgba(12,14,17,.70),rgba(12,14,17,.30));-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);transform:perspective(900px) rotateY(9deg);transform-origin:left center;animation:__rp_sdIn .22s cubic-bezier(.2,.8,.2,1) both;overflow:hidden}',
      '.__rp_sd::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:40%;background:linear-gradient(90deg,transparent,rgba(255,127,0,.18),transparent);pointer-events:none;opacity:0}',
      '.__rp_sd[data-scan="1"]::after{animation:__rp_sdScan .7s ease-out}',
      '.__rp_sdSlot{all:unset;box-sizing:border-box;width:36px;cursor:pointer;text-align:center;animation:__rp_sdPop .28s cubic-bezier(.16,1,.3,1) both}',
      '.__rp_sdIc{width:34px;height:34px;border-radius:3px;border:1px solid transparent;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;letter-spacing:.02em;background:rgba(255,255,255,.04);transition:border-color .15s,background .15s,transform .15s}',
      '.__rp_sdSlot:hover .__rp_sdIc,.__rp_sdSlot:focus-visible .__rp_sdIc{background:var(--rp-amber);color:#1a0f00}',
      '.__rp_sdSlot[data-off="1"] .__rp_sdIc{border-color:rgba(255,255,255,.14);border-style:dashed;background:transparent;color:#7d868c}',
      '.__rp_sdBar{height:3px;border-radius:2px;background:rgba(255,255,255,.10);margin-top:4px;overflow:hidden}',
      '.__rp_sdBar>i{display:block;height:100%;background:var(--rp-amber)}',
      '.__rp_sdKey{font:10px/1.6 ui-monospace,Consolas,monospace;color:#7d868c}',
      '.__rp_sdMini .__rp_sdIc{border-radius:50%;border:1px solid var(--rp-amber);color:var(--rp-amber);position:relative}',
      '.__rp_sdBadge{position:absolute;top:-6px;right:-8px;min-width:14px;padding:0 4px;border-radius:8px;background:var(--rp-amber);color:#1a0f00;font-size:10px;line-height:15px}',
      '.__rp_sdPanel{position:fixed;z-index:36;width:420px;box-sizing:border-box;padding:14px;border-radius:14px;color:#d9dee2;font-size:12.5px;--rp-amber:#ff7f00;background:rgba(18,21,24,.58);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 44px rgba(0,0,0,.42);-webkit-backdrop-filter:blur(22px) saturate(150%);backdrop-filter:blur(22px) saturate(150%);transform-origin:left bottom;animation:__rp_sdOpen .24s cubic-bezier(.2,.8,.2,1) both}',
      '.__rp_sdPanel[data-closing="1"]{animation:__rp_sdClose .14s ease-in both}',
      '.__rp_sdHead{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px}',
      '.__rp_sdHead b{font-weight:600;font-size:13.5px;color:#eef1f3}',
      '.__rp_sdHead span{color:#7d868c}',
      '.__rp_sdCols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '.__rp_sdCol h5{margin:0 0 6px;padding-top:6px;border-top:2px solid rgba(255,255,255,.16);font-size:11px;font-weight:500;color:#7d868c}',
      '.__rp_sdItem{all:unset;box-sizing:border-box;display:block;width:100%;padding:5px 6px;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border:1px solid transparent}',
      '.__rp_sdItem:hover{background:rgba(255,255,255,.06)}',
      '.__rp_sdItem[data-sel="1"]{border-color:var(--rp-amber);background:rgba(255,127,0,.12);color:#ffd3a6}',
      '.__rp_sdItem[data-off="1"]{color:#7d868c}',
      '.__rp_sdWhy{display:inline-block;margin-top:5px;padding:1px 8px;border-radius:6px;background:rgba(255,127,0,.14);color:#ffbf80;font-size:11.5px}',
      '.__rp_sdKeys{display:flex;gap:14px;flex-wrap:wrap;margin-top:10px;color:#7d868c;font-size:11.5px}',
      '.__rp_sdMsg{margin-top:10px;padding:8px 10px;border-radius:8px;background:rgba(255,127,0,.10);border:1px solid rgba(255,127,0,.28);color:#ffd3a6;line-height:1.5}',
      '.__rp_sdBtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}',
      '.__rp_sdBtn{all:unset;cursor:pointer;padding:3px 10px;border-radius:6px;border:1px solid rgba(255,255,255,.22);color:#eef1f3;font-size:12px}',
      '.__rp_sdBtn:hover{border-color:var(--rp-amber)}',
      '.__rp_sdBtn[data-primary="1"]{border-color:var(--rp-amber);background:rgba(255,127,0,.16)}',
      '.__rp_sdToast{position:fixed;z-index:37;padding:6px 12px;border-radius:8px;font-size:12px;color:#eef1f3;background:rgba(18,21,24,.72);border:1px solid rgba(255,255,255,.12);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);animation:__rp_sdIn .2s ease-out both;display:flex;gap:10px;align-items:center}',
      '.__rp_sdEmpty{color:#7d868c;padding:4px 2px}',
      '.__rp_sdKeys kbd{font:10.5px ui-monospace,Consolas,monospace;border:1px solid rgba(255,255,255,.2);border-radius:4px;padding:0 5px;margin-right:4px;color:#d9dee2}',
      'html[data-rp-scheme="light"] :is(.__rp_sd,.__rp_sdPanel){--rp-amber:#a04c00;color:#1b1f24;background:rgba(255,253,247,.62);border-color:rgba(20,24,28,.14)}',
      '@keyframes __rp_sdIn{from{opacity:0;transform:perspective(900px) rotateY(24deg) translateX(-8px);filter:blur(4px)}}',
      '@keyframes __rp_sdPop{from{opacity:0;transform:scale(.86)}}',
      '@keyframes __rp_sdScan{0%{left:-40%;opacity:1}100%{left:100%;opacity:1}}',
      '@keyframes __rp_sdOpen{0%{opacity:0;transform:translateY(10px) scale(.98);filter:blur(6px)}45%{opacity:.75}60%{opacity:.45}100%{opacity:1;transform:none;filter:none}}',
      '@keyframes __rp_sdClose{to{opacity:0;transform:translateY(6px) scale(.985)}}',
      '@media (prefers-reduced-motion:reduce){.__rp_sd,.__rp_sdSlot,.__rp_sdPanel,.__rp_sdPanel[data-closing="1"]{animation:none}.__rp_sd[data-scan="1"]::after{animation:none}}',
    ].join('\n')

    function ensureSkillDockCss() {
      if (typeof document === 'undefined' || document.getElementById('__rp_sd_css')) return
      var style = document.createElement('style')
      style.id = '__rp_sd_css'
      style.textContent = SD_CSS + String.fromCharCode(10) + SD_PANEL_CSS // 面板样式一起注入：第一帧就是倾斜的无边框样式
      document.head.appendChild(style)
    }

    function sdPortal(node) {
      if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) {
        return ReactDOM.createPortal(node, document.body)
      }
      return node
    }

    /** 由 29-plugin 在挂载时设成 ctx.locale.bind(NS)；没设时原样返回键名。 */
    var sdT = null
    function sdS(key, vars) {
      var text = sdT ? sdT(key) : key
      for (var name in vars || {}) text = fill(text, name, vars[name])
      return text
    }
    /** 按库分组的顺序：每个库里最高的匹配度从高到低。 */
    function sdLibraryOrder(items) {
      var best = {}
      items.forEach(function (item) {
        var id = item.lib || 'user'
        best[id] = Math.max(best[id] || 0, item.match || 0)
      })
      return Object.keys(best).sort(function (a, b) {
        return best[b] - best[a]
      })
    }
    function sdSum(rows) {
      return rows.reduce(function (sum, row) {
        return sum + (Number(row.tokens) || 0)
      }, 0)
    }
    function sdLabel(item) {
      return (item && (item.zh || item.name)) || ''
    }
    /** 槽位里的两个字：中文名取前两字，英文名取前两段的首字母。 */
    function sdGlyph(item) {
      var label = sdLabel(item)
      if (/[一-鿿]/.test(label)) return Array.from(label.replace(/\s+/g, '')).slice(0, 2).join('')
      var parts = String(item.name || '').split(/[-_\s]+/).filter(Boolean)
      return (parts.length > 1 ? parts[0][0] + parts[1][0] : String(item.name || '').slice(0, 2)).toUpperCase()
    }
    function sdReason(reason) {
      if (!reason) return ''
      if (reason.kind === 'draft') return sdS('sdWhyDraft', { x: reason.text })
      if (reason.kind === 'recent') return sdS('sdWhyRecent', { x: reason.text })
      if (reason.kind === 'pair') return reason.text ? sdS('sdWhyPair', { x: reason.text }) : sdS('sdWhyPairAny')
      if (reason.kind === 'habit') return sdS('sdWhyHabit')
      if (reason.kind === 'picked') return sdS('sdWhyPicked')
      if (reason.kind === 'tag') return sdS('sdWhyTag', { x: reason.text })
      if (reason.kind === 'phrase') return sdS('sdWhyPhrase', { x: reason.text })
      if (reason.kind === 'anchor') return sdS('sdWhyAnchor', { x: reason.text })
      if (reason.kind === 'router') return sdS('sdWhyRouter', { x: reason.text })
      return ''
    }
    function sdTok(value) {
      var n = Number(value) || 0
      return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n))
    }
    function sdLock() {
      return h(
        'svg',
        { width: 12, height: 12, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('rect', { x: 3, y: 7, width: 10, height: 7, rx: 1.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
      )
    }
    /**
     * 把输入框内容拆成正文和引用块：引用（斜杠菜单插入的技能、@ 文件等）是 [data-composer-text-ref] 或不可编辑的节点，
     * 文字单独交给 Host 识别是哪个技能，正文里去掉，免得技能名被当成内容去匹配别的技能。
     */
    function sdDraftParts(input) {
      if (!input) return { text: '', chips: [] }
      var chips = []
      var clone = input.cloneNode(true)
      Array.prototype.slice.call(clone.querySelectorAll('[data-composer-text-ref],[contenteditable="false"]')).forEach(function (node) {
        var label = String(node.textContent || '').trim()
        if (label) chips.push(label)
        node.parentNode.removeChild(node)
      })
      return { text: String(clone.textContent || '').trim(), chips: chips.slice(0, 50) }
    }
    function sdPicked() {
      return prefs.skillDockPicks && typeof prefs.skillDockPicks === 'object' ? prefs.skillDockPicks : {}
    }
    /** 从推荐栏用过一次就记一笔，推荐会慢慢贴近你的习惯（只存在本机偏好里）。 */
    function sdNotePick(name) {
      var next = Object.assign({}, sdPicked())
      next[name] = (Number(next[name]) || 0) + 1
      var keys = Object.keys(next)
      if (keys.length > 300) delete next[keys[0]]
      setPref('skillDockPicks', next)
    }
    function sdDismissed() {
      return Array.isArray(prefs.skillDockDismissed) ? prefs.skillDockDismissed : []
    }
    function sdPark(directoryName, action, sessionId) {
      return fetch('/dsh-running-panel/park', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ directoryName: directoryName, action: action, sessionId: sessionId || '' }),
      }).then(function (response) {
        return response
          .json()
          .catch(function () {
            return {}
          })
          .then(function (value) {
            return { ok: response.ok && value && value.ok !== false, status: response.status, value: value || {} }
          })
      })
    }

    /** 跟随输入框卡片的几何信息；card 变了或尺寸变了都会重测。 */
    function useComposerGeometry(card) {
      var pair = React.useState(null)
      var geo = pair[0]
      var setGeo = pair[1]
      React.useEffect(
        function () {
          if (!card) return undefined
          var column = card.closest('[data-conversation-scroll]') || card.parentElement
          var measure = function () {
            var rect = card.getBoundingClientRect()
            var colRect = column ? column.getBoundingClientRect() : { left: 0 }
            if (rect.width === 0 && rect.height === 0) {
              setGeo(null)
              return
            }
            var next = {
              left: Math.round(rect.left),
              right: Math.round(rect.right),
              top: Math.round(rect.top),
              bottom: Math.round(window.innerHeight - rect.bottom),
              gutter: Math.round(rect.left - Math.max(0, colRect.left)),
              floor: Math.round(Math.max(0, colRect.left)),
            }
            setGeo(function (previous) {
              if (previous && previous.left === next.left && previous.right === next.right && previous.top === next.top && previous.bottom === next.bottom && previous.gutter === next.gutter) return previous
              return next
            })
          }
          measure()
          var observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
          if (observer) {
            observer.observe(card)
            if (column) observer.observe(column)
          }
          window.addEventListener('resize', measure)
          var timer = window.setInterval(measure, 1000)
          return function () {
            if (observer) observer.disconnect()
            window.removeEventListener('resize', measure)
            window.clearInterval(timer)
          }
        },
        [card],
      )
      return geo
    }

    /** 推荐数据：草稿停顿 600ms、换会话、每 20s（页面可见时）各请求一次；前三名变了才扫一次光。 */
    function useSkillSuggestions(card, sessionId, nonce) {
      var pair = React.useState({ items: [], libraries: [], liveTokens: 0, failed: false })
      var data = pair[0]
      var setData = pair[1]
      var scanPair = React.useState(0)
      var scanSeq = scanPair[0]
      var setScanSeq = scanPair[1]
      React.useEffect(
        function () {
          if (!card) return undefined
          var alive = true
          var timer = null
          var lastKey = ''
          var fail = function () {
            if (!alive) return
            setData(function (previous) {
              return Object.assign({}, previous, { failed: true })
            })
          }
          var load = function () {
            var parts = sdDraftParts(card.querySelector('[data-composer-input]'))
            var draft = parts.text
            fetch('/dsh-running-panel/skill-suggest', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ session: sessionId || '', draft: draft, referenced: parts.chips, dismissed: sdDismissed(), picked: sdPicked() }),
            })
              .then(function (response) {
                return response.ok ? response.json() : null
              })
              .then(function (value) {
                if (!alive) return
                if (!value || !Array.isArray(value.suggestions)) return fail()
                var key = value.suggestions
                  .slice(0, 3)
                  .map(function (item) {
                    return item.name
                  })
                  .join('|')
                if (key && key !== lastKey) {
                  setScanSeq(function (n) {
                    return n + 1
                  })
                }
                lastKey = key
                setData({ items: value.suggestions, libraries: Array.isArray(value.libraries) ? value.libraries : [], liveTokens: (value.budget && value.budget.liveTokens) || 0, tagging: value.tagging || null, failed: false })
              })
              .catch(fail)
          }
          var onInput = function () {
            if (timer !== null) window.clearTimeout(timer)
            timer = window.setTimeout(function () {
              timer = null
              load()
            }, 600)
          }
          load()
          // Lexical 不一定把 input 事件冒泡出来：盯输入框 DOM 的变化最可靠，input / keyup 作补充。
          var input = card.querySelector('[data-composer-input]')
          var watcher = typeof MutationObserver === 'function' && input ? new MutationObserver(onInput) : null
          if (watcher) watcher.observe(input, { childList: true, subtree: true, characterData: true })
          card.addEventListener('input', onInput, true)
          card.addEventListener('keyup', onInput, true)
          var poll = window.setInterval(function () {
            if (!document.hidden) load()
          }, 20000)
          return function () {
            alive = false
            if (timer !== null) window.clearTimeout(timer)
            window.clearInterval(poll)
            if (watcher) watcher.disconnect()
            card.removeEventListener('input', onInput, true)
            card.removeEventListener('keyup', onInput, true)
          }
        },
        [card, sessionId, nonce],
      )
      return [data, scanSeq]
    }

    var SD_PANEL_CSS = [
      '.__rp_sdPanel .__rp_sdGrp{display:flex;align-items:center;justify-content:space-between;gap:8px;letter-spacing:.06em}',
      '.__rp_sdGrpName{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.__rp_sdLibBtn{all:unset;flex:none;cursor:pointer;font-size:10.5px;letter-spacing:0;color:var(--rp-amber);padding:1px 6px;border-radius:2px;border:1px solid rgba(255,127,0,.35)}',
      '.__rp_sdLibBtn:hover{background:var(--rp-amber);color:#1a0f00}',
      '.__rp_sdPanel{border:0;border-radius:4px;box-shadow:none;background:linear-gradient(90deg,rgba(12,14,17,.78) 0,rgba(12,14,17,.52) 70%,rgba(12,14,17,.30));-webkit-backdrop-filter:blur(20px) saturate(140%);backdrop-filter:blur(20px) saturate(140%);transform:perspective(1000px) rotateY(9deg);transform-origin:left center;animation:__rp_sdTiltIn .26s cubic-bezier(.2,.8,.2,1) both}',
      '.__rp_sdPanel[data-closing="1"]{animation:__rp_sdTiltOut .14s ease-in both}',
      '.__rp_sdPanel .__rp_sdHead b{display:flex;align-items:center;gap:8px;font-size:12.5px;letter-spacing:.14em}',
      '.__rp_sdPanel .__rp_sdHead b::before{content:"";width:3px;height:12px;background:var(--rp-amber)}',
      '.__rp_sdPanel .__rp_sdGrp{padding-top:7px;border-top:1px solid rgba(255,255,255,.07)}',
      '@keyframes __rp_sdTiltIn{0%{opacity:0;transform:perspective(1000px) rotateY(26deg) translateX(-14px);filter:blur(6px)}45%{opacity:.8}58%{opacity:.4}72%{opacity:.9}100%{opacity:1;transform:perspective(1000px) rotateY(9deg);filter:none}}',
      '@keyframes __rp_sdTiltOut{to{opacity:0;transform:perspective(1000px) rotateY(20deg) translateX(-10px)}}',
      '@media (prefers-reduced-motion:reduce){.__rp_sdPanel,.__rp_sdPanel[data-closing="1"]{animation:none}}',
      '.__rp_sdPanel{max-height:min(62vh,540px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:10px 8px 8px}',
      '.__rp_sdPanel .__rp_sdHead{padding:0 4px;margin-bottom:6px;align-items:center}',
      '.__rp_sdX{all:unset;cursor:pointer;width:20px;height:20px;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#7d868c;font-size:14px;line-height:1}',
      '.__rp_sdX:hover{color:#eef1f3;background:rgba(255,255,255,.08)}',
      '.__rp_sdGrp{margin:8px 4px 3px;font-size:10.5px;letter-spacing:.12em;color:#69737a}',
      '.__rp_sdRow{all:unset;box-sizing:border-box;width:100%;display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:2px;cursor:pointer;transition:background .12s,color .12s}',
      '.__rp_sdRow:hover{background:rgba(255,255,255,.05)}',
      '.__rp_sdRow[data-sel="1"]{background:var(--rp-amber)}',
      '.__rp_sdRow[data-sel="1"] :is(.__rp_sdName,.__rp_sdPct,.__rp_sdChip){color:#1a0f00}',
      '.__rp_sdRow[data-sel="1"] .__rp_sdChip{border-color:rgba(26,15,0,.35);background:rgba(26,15,0,.08)}',
      '.__rp_sdChip{flex:none;width:24px;height:24px;border-radius:3px;border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:600;color:#e6e9eb;background:rgba(255,255,255,.03)}',
      '.__rp_sdRow[data-off="1"] .__rp_sdChip{border-style:dashed;color:#7d868c}',
      '.__rp_sdRow[data-off="1"] .__rp_sdName{color:#8b949a}',
      '.__rp_sdName{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12.5px;color:#dfe3e6}',
      '.__rp_sdPct{flex:none;font:10.5px ui-monospace,Consolas,monospace;color:#69737a}',
      
      '.__rp_sdName{min-width:0}',
      '.__rp_sdVia{display:block;margin-top:1px;font-size:10.5px;font-weight:400;color:#8b949a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.__rp_sdVia b{font-weight:600;color:#ffbf80;letter-spacing:.06em;margin-right:4px}',
      '.__rp_sdTag{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px 6px 0;padding:6px 8px;border-left:2px solid rgba(255,127,0,.6);background:rgba(255,127,0,.06);font-size:11.5px;color:#a8b0b6;line-height:1.45}',
      '.__rp_sdTag .__rp_sdBtn{flex:none}',
      '.__rp_sdOpen{margin:2px 6px 6px 38px;font-size:11.5px;color:#8b949a;line-height:1.55;animation:__rp_sdIn .16s ease-out both}',
      '.__rp_sdOpen .__rp_sdWhy{margin:0 4px 4px 0}',
      '.__rp_sdOpen .__rp_sdBtn{margin-top:4px}',
      '.__rp_sdFoot{margin:8px 4px 0;font-size:10.5px;color:#5f686e}',
      '.__rp_sdPanel[data-compact="1"] .__rp_sdName,.__rp_sdPanel[data-compact="1"] .__rp_sdGrp,.__rp_sdPanel[data-compact="1"] .__rp_sdFoot{display:none}',
      '.__rp_sdPanel[data-compact="1"] .__rp_sdRow{justify-content:space-between}',
      'html[data-rp-scheme="light"] .__rp_sdPanel :is(.__rp_sdName,.__rp_sdChip){color:#1b1f24}',
      'html[data-rp-scheme="light"] :is(.__rp_sd,.__rp_sdPanel){background:linear-gradient(90deg,rgba(255,253,247,.82),rgba(255,253,247,.40))}',
    ].join('\n')

    /* ── 展开后的大窗口：参考《全境封锁》技能界面——左边按库排成方格列，右边是选中技能的详情 ──
     *
     * 交互按人的习惯来：
     * - 鼠标移到方格上就预览（不用点），单击选定并锁住（之后划过别的方格不换），双击或 Enter 直接用；右键不再推荐。
     * - 窗口盖在对话上方，但点窗口外任何地方、或在输入框里开始打字，立刻收起，不挡输入也不挡阅读。
     * - 窗口获得焦点时方向键切换、Enter 使用、Esc 关闭；按下普通字符键也会收起并把焦点还给输入框。
     * 动效（动效库 02 遮罩展开 + 03 错落升起 + 01 数字滚动）：打开时玻璃面板从左向右擦开、轻微倾斜落定，
     * 方格错落升起（总延迟封顶 260ms）；换选中项时详情从右侧淡入，数字滚到新值。关闭比打开快。
     */
    var SD_WIN_CSS = [
      '.__rp_sdWin{position:fixed;z-index:36;box-sizing:border-box;display:flex;flex-direction:column;color:#dfe3e6;font-size:12.5px;--rp-amber:#ff7f00;--sd-line:rgba(255,255,255,.08);--sd-dim:#8b949a;background:linear-gradient(100deg,rgba(13,15,18,.80),rgba(13,15,18,.62) 60%,rgba(13,15,18,.50));-webkit-backdrop-filter:blur(24px) saturate(150%);backdrop-filter:blur(24px) saturate(150%);border-radius:3px;box-shadow:0 24px 60px -18px rgba(0,0,0,.6);transform:perspective(1600px) rotateY(3deg);transform-origin:left bottom;outline:none;container-type:inline-size;animation:__rp_sdWinIn .42s cubic-bezier(.16,1,.3,1) both}',
      '.__rp_sdWin::before{content:"";position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,var(--rp-amber),rgba(255,127,0,.25) 40%,transparent 80%)}',
      '.__rp_sdWin[data-closing="1"]{animation:__rp_sdWinOut .14s ease-in both}',
      '.__rp_sdWin ::selection{background:rgba(255,127,0,.35);color:#fff}',
      '.__rp_sdWinHead{display:flex;align-items:baseline;gap:12px;padding:14px 18px 10px}',
      '.__rp_sdWinHead h2{margin:0;font-size:15px;font-weight:600;letter-spacing:.08em;color:#f1f3f5}',
      '.__rp_sdWinMeta{flex:1;min-width:0;color:var(--sd-dim);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.__rp_sdWinX{all:unset;cursor:pointer;width:26px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:3px;color:var(--sd-dim)}',
      '.__rp_sdWinX:hover{color:#fff;background:rgba(255,255,255,.08)}',
      '.__rp_sdWinX:focus-visible,.__rp_sdTile:focus-visible,.__rp_sdAct:focus-visible{outline:1px solid var(--rp-amber);outline-offset:2px}',
      '.__rp_sdWinBody{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0;border-top:1px solid var(--sd-line)}',
      '.__rp_sdLibs{min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent;padding:12px 18px 14px;display:flex;flex-wrap:wrap;align-content:flex-start;gap:16px 22px}',
      '.__rp_sdLib{min-width:0}',
      '.__rp_sdLib h3{display:flex;align-items:baseline;gap:8px;margin:0 0 8px;font-size:11.5px;font-weight:500;letter-spacing:.06em;color:var(--sd-dim);white-space:nowrap}',
      '.__rp_sdLib h3 span{max-width:180px;overflow:hidden;text-overflow:ellipsis}',
      '.__rp_sdLibAll{all:unset;cursor:pointer;font-size:11px;letter-spacing:0;color:var(--rp-amber)}',
      '.__rp_sdLibAll:hover{text-decoration:underline;text-underline-offset:3px}',
      '.__rp_sdTiles{display:grid;grid-template-columns:repeat(3,64px);gap:8px}',
      '.__rp_sdTile{all:unset;position:relative;box-sizing:border-box;width:64px;height:64px;padding:8px 4px 6px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;cursor:pointer;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07);border-radius:2px;transition:background .15s ease-out,border-color .15s ease-out,transform .15s ease-out;animation:__rp_sdTileIn .34s cubic-bezier(.16,1,.3,1) both}',
      '.__rp_sdTile:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.18)}',
      '.__rp_sdTile[data-off="1"]{background:transparent;border-style:dashed;border-color:rgba(255,255,255,.16)}',
      '.__rp_sdTile[data-sel="1"]{background:rgba(255,127,0,.16);border-color:rgba(255,127,0,.7)}',
      '.__rp_sdTile::before{content:"";position:absolute;left:-1px;right:-1px;top:-1px;height:3px;background:var(--rp-amber);transform:scaleX(0);transform-origin:left center;transition:transform .2s cubic-bezier(.16,1,.3,1)}',
      '.__rp_sdTile[data-sel="1"]::before{transform:scaleX(1)}',
      '.__rp_sdTileGlyph{font-size:15px;font-weight:600;letter-spacing:.02em;color:#f1f3f5;line-height:1.2}',
      '.__rp_sdTile[data-off="1"] .__rp_sdTileGlyph{color:#9aa3a9}',
      '.__rp_sdTileName{width:100%;text-align:center;font-size:10.5px;color:var(--sd-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.__rp_sdTile[data-sel="1"] .__rp_sdTileName{color:#ffd9b0}',
      '.__rp_sdTileMark{position:absolute;top:4px;right:4px;color:#9aa3a9;display:flex}',
      '.__rp_sdTileMatch{position:absolute;left:6px;right:6px;bottom:2px;height:2px;background:rgba(255,255,255,.08)}',
      '.__rp_sdTileMatch i{display:block;height:100%;background:rgba(255,127,0,.75)}',
      '.__rp_sdInfo{min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent;padding:14px 20px 14px;border-left:1px solid var(--sd-line);animation:__rp_sdInfoIn .24s cubic-bezier(.16,1,.3,1) both}',
      '.__rp_sdInfo h4{margin:0;font-size:18px;font-weight:600;color:#f6f7f8;line-height:1.3;text-wrap:balance}',
      '.__rp_sdSub{margin-top:4px;display:flex;flex-wrap:wrap;gap:4px 10px;color:var(--sd-dim);font-size:12px}',
      '.__rp_sdSub b{font-weight:500;color:#ffbf80}',
      '.__rp_sdSub code{font:11.5px ui-monospace,Consolas,monospace;color:#aab3b9}',
      '.__rp_sdWhyLine{margin:12px 0 0;color:#c9cfd3;line-height:1.6}',
      '.__rp_sdWhyLine span + span::before{content:" · ";color:var(--sd-dim)}',
      '.__rp_sdDesc{margin:8px 0 0;color:var(--sd-dim);line-height:1.6;max-width:62ch;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}',
      '.__rp_sdSec{margin:16px 0 8px;font-size:11.5px;font-weight:500;letter-spacing:.06em;color:var(--sd-dim)}',
      '.__rp_sdMods{display:flex;flex-wrap:wrap;gap:6px}',
      '.__rp_sdMod{display:flex;align-items:center;gap:6px;padding:4px 8px;font-size:12px;border:1px solid rgba(255,255,255,.1);border-radius:2px;color:#dfe3e6}',
      '.__rp_sdMod[data-off="1"]{border-style:dashed;color:#9aa3a9}',
      '.__rp_sdStats{display:grid;grid-template-columns:auto 1fr auto;gap:6px 14px;font-variant-numeric:tabular-nums;font-size:12.5px}',
      '.__rp_sdStats dt{color:var(--sd-dim)}',
      '.__rp_sdStats dd{margin:0;text-align:right;color:#eef1f3}',
      '.__rp_sdStats dd[data-warn="1"]{color:#ff9d7a}',
      '.__rp_sdStatBar{align-self:center;height:3px;background:rgba(255,255,255,.08);position:relative;overflow:hidden}',
      '.__rp_sdStatBar i{position:absolute;inset:0;transform-origin:left center;background:var(--rp-amber);transition:transform .45s cubic-bezier(.16,1,.3,1)}',
      '.__rp_sdStatBar i[data-warn="1"]{background:#ff7a59}',
      '.__rp_sdActs{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}',
      '.__rp_sdAct{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 14px;font-size:12.5px;border:1px solid rgba(255,255,255,.18);border-radius:2px;color:#eef1f3;transition:background .15s ease-out,border-color .15s ease-out,color .15s ease-out}',
      '.__rp_sdAct:hover{border-color:var(--rp-amber)}',
      '.__rp_sdAct[data-primary="1"]{background:var(--rp-amber);border-color:var(--rp-amber);color:#1a0f00;font-weight:600}',
      '.__rp_sdAct[data-primary="1"]:hover{background:#ff9633}',
      '.__rp_sdAct[data-quiet="1"]{border-color:transparent;color:var(--sd-dim)}',
      '.__rp_sdAct[data-quiet="1"]:hover{color:#eef1f3;border-color:transparent;background:rgba(255,255,255,.06)}',
      '.__rp_sdNote{margin-top:14px;padding:10px 12px;background:rgba(255,127,0,.09);border:1px solid rgba(255,127,0,.3);border-radius:2px;color:#ffd9b0;line-height:1.55}',
      '.__rp_sdNote .__rp_sdActs{margin-top:10px}',
      '.__rp_sdWinFoot{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:9px 18px 11px;border-top:1px solid var(--sd-line);color:var(--sd-dim);font-size:11.5px}',
      '.__rp_sdWinFoot kbd{font:10.5px ui-monospace,Consolas,monospace;padding:1px 5px;margin-right:5px;border:1px solid rgba(255,255,255,.2);border-radius:2px;color:#dfe3e6}',
      '.__rp_sdWinFoot .__rp_sdTagLine{margin-left:auto;display:flex;align-items:center;gap:10px}',
      '.__rp_sdEmptyWin{padding:28px 18px;color:var(--sd-dim);line-height:1.6}',
      '@container (max-width:600px){.__rp_sdWinBody{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.__rp_sdLibs{max-height:42%;}.__rp_sdInfo{border-left:0;border-top:1px solid var(--sd-line)}.__rp_sdWinFoot .__rp_sdKeyHint{display:none}}',
      '@keyframes __rp_sdWinIn{0%{opacity:0;clip-path:inset(0 100% 0 0);transform:perspective(1600px) rotateY(11deg) translateX(-14px);filter:blur(8px)}55%{opacity:1;filter:blur(0)}100%{opacity:1;clip-path:inset(0 0 0 0);transform:perspective(1600px) rotateY(3deg)}}',
      '@keyframes __rp_sdWinOut{to{opacity:0;transform:perspective(1600px) rotateY(3deg) translateY(8px)}}',
      '@keyframes __rp_sdTileIn{from{opacity:0;transform:translateY(8px)}}',
      '@keyframes __rp_sdInfoIn{from{opacity:0;transform:translateX(10px)}}',
      '.__rp_sdWin[data-calm="1"],.__rp_sdWin[data-calm="1"] .__rp_sdTile,.__rp_sdWin[data-calm="1"] .__rp_sdInfo{animation:none}',
      '.__rp_sdWin[data-calm="1"]{transform:none}',
      '@media (prefers-reduced-motion:reduce){.__rp_sdWin,.__rp_sdTile,.__rp_sdInfo{animation:none!important}.__rp_sdWin{transform:none}.__rp_sdTile::before,.__rp_sdStatBar i{transition:none}}',
      'html[data-rp-scheme="light"] .__rp_sdWin{--rp-amber:#b35500;--sd-line:rgba(20,24,28,.10);--sd-dim:#5d666d;color:#1b1f24;background:linear-gradient(100deg,rgba(255,253,248,.88),rgba(255,253,248,.72) 60%,rgba(255,253,248,.6));box-shadow:0 24px 60px -18px rgba(40,30,10,.28)}',
      'html[data-rp-scheme="light"] .__rp_sdWin :is(h2,h4,.__rp_sdTileGlyph,.__rp_sdStats dd,.__rp_sdMod,.__rp_sdAct,.__rp_sdWhyLine,.__rp_sdWinFoot kbd){color:#1b1f24}',
      'html[data-rp-scheme="light"] .__rp_sdWin :is(.__rp_sdTile,.__rp_sdMod,.__rp_sdAct,.__rp_sdWinFoot kbd){border-color:rgba(20,24,28,.16)}',
      'html[data-rp-scheme="light"] .__rp_sdTile{background:rgba(20,24,28,.04)}',
      'html[data-rp-scheme="light"] .__rp_sdTile[data-sel="1"]{background:rgba(179,85,0,.12)}',
      'html[data-rp-scheme="light"] .__rp_sdAct[data-primary="1"]{color:#fff}',
    ].join('\n')

    function sdIconRoute() {
      return h(
        'svg',
        { width: 11, height: 11, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('path', { d: 'M3 4h5l4 4-4 4H3M8 8h5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
      )
    }
    function sdIconClose() {
      return h(
        'svg',
        { width: 12, height: 12, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('path', { d: 'M3.5 3.5l9 9M12.5 3.5l-9 9', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }
    function sdCalm() {
      try {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
      } catch (error) {
        /* 老环境 */
      }
      return MOTION === 'off' || prefs.mode === 'performance'
    }

    function SkillDockWindow(props) {
      var items = props.items
      var selPair = React.useState(items[0] ? items[0].name : null)
      var setSel = selPair[1]
      // 点过或用键盘选过之后锁定：鼠标再划过别的方格（比如去点右边的按钮）不会把选中项换掉。
      var pinPair = React.useState(false)
      var pinned = pinPair[0]
      var setPinned = pinPair[1]
      var selected =
        items.filter(function (item) {
          return item.name === selPair[0]
        })[0] || items[0] || null
      var rootRef = React.useRef(null)
      var calm = React.useMemo(sdCalm, [])
      React.useEffect(function () {
        if (typeof document === 'undefined' || document.getElementById('__rp_sd_win_css')) return
        var style = document.createElement('style')
        style.id = '__rp_sd_win_css'
        style.textContent = SD_WIN_CSS
        document.head.appendChild(style)
      }, [])
      // 打开后把焦点放进窗口：方向键、Enter、Esc 都在这里处理，不会和输入框抢键。
      React.useEffect(function () {
        if (rootRef.current) rootRef.current.focus({ preventScroll: true })
      }, [])
      var libs = sdLibraryOrder(items).map(function (libId) {
        var list = items.filter(function (item) {
          return (item.lib || 'user') === libId
        })
        var lib = (props.libraries || []).filter(function (row) {
          return row.id === libId
        })[0]
        var label = lib ? (sdS('sdLang') === 'en' ? lib.label.en : lib.label.zh) : libId
        var parked = lib ? lib.parked.filter(function (skill) { return !(skill.inUse && skill.inUse.length) }) : []
        var offer = parked.length >= 2 && parked.length <= SD_LIB_MAX && list.some(function (item) { return !item.live })
        return { id: libId, list: list, lib: lib, label: label, parked: parked, offer: offer }
      })
      var flat = []
      libs.forEach(function (group) {
        flat = flat.concat(group.list)
      })
      var move = function (delta) {
        if (!flat.length) return
        var index = Math.max(0, flat.indexOf(selected))
        var next = flat[(index + delta + flat.length) % flat.length]
        setSel(next.name)
        setPinned(true)
        var node = rootRef.current && rootRef.current.querySelector('[data-tile="' + next.name.replace(/"/g, '') + '"]')
        if (node) node.scrollIntoView({ block: 'nearest' })
      }
      var onKey = function (event) {
        if (event.key === 'Escape') {
          event.preventDefault()
          props.onClose()
          return
        }
        // 焦点在按钮上时 Enter / 空格交给按钮自己；方格例外：在方格上按 Enter 就是使用它。
        if (event.target instanceof Element && event.target.closest('button:not(.__rp_sdTile)') && (event.key === 'Enter' || event.key === ' ')) return
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        } else if (event.key === 'Enter' && selected) {
          event.preventDefault()
          props.onUse(selected)
        } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          // 想打字了：收起并把焦点还给输入框，这个字符会落进输入框。
          props.onClose(true)
        }
      }
      var limit = props.limitTokens
      var tile = function (item, index) {
        var isSel = selected && item.name === selected.name
        return h(
          'button',
          {
            type: 'button',
            key: item.name,
            className: '__rp_sdTile',
            'data-tile': item.name.replace(/"/g, ''),
            'data-sel': isSel ? '1' : undefined,
            'data-off': item.live ? undefined : '1',
            'aria-pressed': isSel ? 'true' : 'false',
            'aria-label': sdLabel(item) + (item.live ? '' : ' · ' + sdS('sdParked')),
            title: sdLabel(item) + ' · /' + item.name,
            style: { animationDelay: Math.min(260, index * 22) + 'ms' },
            onPointerEnter: function () {
              if (!pinned) setSel(item.name)
            },
            onFocus: function () {
              setSel(item.name)
            },
            onClick: function () {
              setSel(item.name)
              setPinned(true)
            },
            onDoubleClick: function () {
              props.onUse(item)
            },
            onContextMenu: function (event) {
              event.preventDefault()
              props.onDismiss(item)
            },
          },
          item.router ? h('span', { className: '__rp_sdTileMark', title: sdS('sdRouterBadge') }, sdIconRoute()) : !item.live ? h('span', { className: '__rp_sdTileMark' }, sdLock()) : null,
          h('span', { className: '__rp_sdTileGlyph' }, sdGlyph(item)),
          h('span', { className: '__rp_sdTileName' }, sdLabel(item)),
          h('span', { className: '__rp_sdTileMatch', 'aria-hidden': 'true' }, h('i', { style: { width: Math.round((item.match || 0) * 100) + '%' } })),
        )
      }
      var counter = 0
      var detail = null
      if (selected) {
        var after = selected.live ? props.liveTokens : props.liveTokens + (selected.tokens || 0)
        var over = Boolean(limit && after > limit)
        var parkedSet = routerParked(selected)
        var reasons = (selected.reasons || []).map(sdReason).filter(Boolean)
        detail = h(
          'div',
          { className: '__rp_sdInfo', key: calm ? 'detail' : selected.name, 'aria-live': 'polite' },
          h('h4', null, sdLabel(selected)),
          h(
            'div',
            { className: '__rp_sdSub' },
            h('code', null, '/' + selected.name),
            selected.router ? h('b', null, sdS('sdRouterBadge')) : null,
            h('span', null, selected.live ? (selected.loaded ? sdS('sdLoaded') : sdS('sdReady')) : sdS('sdParked')),
          ),
          reasons.length
            ? h(
                'p',
                { className: '__rp_sdWhyLine' },
                reasons.map(function (text, index) {
                  return h('span', { key: index }, text)
                }),
              )
            : null,
          selected.description ? h('p', { className: '__rp_sdDesc' }, selected.descriptionZh || selected.description) : null,
          selected.router && selected.via && selected.via.length
            ? h(
                React.Fragment,
                null,
                h('div', { className: '__rp_sdSec' }, sdS('sdRouterHands')),
                h(
                  'div',
                  { className: '__rp_sdMods' },
                  selected.via.map(function (child) {
                    return h('span', { key: child.name, className: '__rp_sdMod', 'data-off': child.live === false ? '1' : undefined, title: '/' + child.name }, child.live === false ? sdLock() : null, sdLabel(child))
                  }),
                ),
              )
            : null,
          h('div', { className: '__rp_sdSec' }, sdS('sdStats')),
          h(
            'dl',
            { className: '__rp_sdStats' },
            h('dt', null, sdS('sdStatMatch')),
            h('span', { className: '__rp_sdStatBar' }, h('i', { style: { transform: 'scaleX(' + (selected.match || 0) + ')' } })),
            h('dd', null, h(CountUp, { value: Math.round((selected.match || 0) * 100), format: formatPercent })),
            h('dt', null, sdS('sdStatSize')),
            h('span', null),
            h('dd', null, sdTok(selected.tokens) + ' tok'),
            h('dt', null, selected.live ? sdS('sdStatBudget') : sdS('sdStatBudgetAfter')),
            h('span', { className: '__rp_sdStatBar' }, h('i', { 'data-warn': over ? '1' : undefined, style: { transform: 'scaleX(' + (limit ? Math.min(1, after / limit) : 0) + ')' } })),
            h('dd', { 'data-warn': over ? '1' : undefined }, h(CountUp, { value: after, format: sdTok }), limit ? ' / ' + sdTok(limit) : ''),
            h('dt', null, sdS('sdStatUses')),
            h('span', null),
            h('dd', null, String(selected.uses || 0)),
          ),
          props.notice
            ? h(
                'div',
                { className: '__rp_sdNote', role: 'status' },
                props.notice.text,
                props.notice.actions && props.notice.actions.length
                  ? h(
                      'div',
                      { className: '__rp_sdActs' },
                      props.notice.actions.map(function (action, index) {
                        return h('button', { type: 'button', key: index, className: '__rp_sdAct', 'data-primary': index === 0 ? '1' : undefined, onClick: action.run }, action.label)
                      }),
                    )
                  : null,
              )
            : h(
                'div',
                { className: '__rp_sdActs' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: '__rp_sdAct',
                    'data-primary': '1',
                    onClick: function () {
                      props.onUse(selected)
                    },
                  },
                  selected.live ? sdS('sdInsert') : sdS('sdEnableInsert'),
                ),
                parkedSet.length
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: '__rp_sdAct',
                        title: sdS('sdLibEnableTip', { n: parkedSet.length, tok: sdTok(sdSum(parkedSet)) }),
                        onClick: function () {
                          props.onEnableLib({ id: 'router:' + selected.name }, sdS('sdRouterSet', { x: sdLabel(selected) }), parkedSet)
                        },
                      },
                      sdS('sdRouterEnable', { n: parkedSet.length }),
                    )
                  : null,
                h(
                  'button',
                  {
                    type: 'button',
                    className: '__rp_sdAct',
                    'data-quiet': '1',
                    onClick: function () {
                      props.onDismiss(selected)
                    },
                  },
                  sdS('sdHide'),
                ),
              ),
        )
      }
      return h(
        'div',
        {
          ref: rootRef,
          className: '__rp_sdWin',
          role: 'dialog',
          'aria-label': sdS('sdTitle'),
          tabIndex: -1,
          'data-closing': props.closing ? '1' : undefined,
          'data-calm': calm ? '1' : undefined,
          style: { left: props.left + 'px', bottom: props.bottom + 'px', width: props.width + 'px', height: props.height + 'px' },
          onKeyDown: onKey,
        },
        h(
          'div',
          { className: '__rp_sdWinHead' },
          h('h2', null, sdS('sdTitle')),
          h('span', { className: '__rp_sdWinMeta' }, sdS('sdWinMeta', { n: items.length, live: sdTok(props.liveTokens), limit: limit ? sdTok(limit) : '—' })),
          h('button', { type: 'button', className: '__rp_sdWinX', title: sdS('sdCloseEsc'), 'aria-label': sdS('sdCollapse'), onClick: function () { props.onClose() } }, sdIconClose()),
        ),
        items.length
          ? h(
              'div',
              { className: '__rp_sdWinBody' },
              h(
                'div',
                { className: '__rp_sdLibs' },
                libs.map(function (group) {
                  return h(
                    'section',
                    { key: group.id, className: '__rp_sdLib' },
                    h(
                      'h3',
                      null,
                      h('span', { title: group.lib ? sdS('sdLibCount', { n: group.lib.total }) : '' }, group.label),
                      group.offer
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: '__rp_sdLibAll',
                              title: sdS('sdLibEnableTip', { n: group.parked.length, tok: sdTok(sdSum(group.parked)) }),
                              onClick: function () {
                                props.onEnableLib(group.lib, group.label, group.parked)
                              },
                            },
                            sdS('sdLibEnable', { n: group.parked.length }),
                          )
                        : null,
                    ),
                    h(
                      'div',
                      { className: '__rp_sdTiles' },
                      group.list.map(function (item) {
                        counter += 1
                        return tile(item, counter - 1)
                      }),
                    ),
                  )
                }),
              ),
              detail,
            )
          : h('div', { className: '__rp_sdEmptyWin' }, props.failed ? sdS('sdFailed') : sdS('sdEmpty')),
        h(
          'div',
          { className: '__rp_sdWinFoot' },
          h('span', { className: '__rp_sdKeyHint' }, h('kbd', null, 'Enter'), sdS('sdKeyUse')),
          h('span', { className: '__rp_sdKeyHint' }, h('kbd', null, '← →'), sdS('sdKeyMove')),
          h('span', null, h('kbd', null, 'Esc'), sdS('sdKeyClose')),
          h('span', { className: '__rp_sdKeyHint' }, sdS('sdKeyType')),
          h(TagLine, { tagging: props.tagging, onRun: props.onRunTags }),
        ),
      )
    }

    /** 底栏右侧的标签状态：没打完给按钮，正在打显示进度，失败可重试。 */
    function TagLine(props) {
      var tagging = props.tagging
      if (!tagging || !tagging.total) return null
      if (tagging.running) return h('span', { className: '__rp_sdTagLine', role: 'status' }, sdS('sdTagRunning', { done: tagging.tagged || 0, total: tagging.total }))
      if (!tagging.pending) return null
      return h(
        'span',
        { className: '__rp_sdTagLine' },
        tagging.lastError ? sdS('sdTagError', { code: tagging.lastError }) : sdS('sdTagPending', { n: tagging.pending }),
        h('button', { type: 'button', className: '__rp_sdAct', title: sdS('sdTagRunTip', { calls: Math.ceil(tagging.pending / 6) }), onClick: props.onRun }, sdS('sdTagRun')),
      )
    }

    /** 总控要用、但还停着的技能（命中的子技能 + 总控自己），按启用接口要的形状给出。 */
    function routerParked(item) {
      if (!item || !item.router) return []
      var list = (item.via || []).filter(function (child) {
        return child.live === false && child.movable !== false && !(child.inUse && child.inUse.length)
      })
      if (!item.live && item.movable) list = [{ name: item.name, directoryName: item.directoryName, tokens: item.tokens, inUse: item.inUse || [] }].concat(list)
      return list.map(function (child) {
        return { name: child.name, directoryName: child.directoryName || child.name, tokens: child.tokens || 0, inUse: child.inUse || [] }
      })
    }

    /** 请 Host 开始打标签（它在后台跑，进度随推荐数据回来）。 */
    function sdRunTags() {
      return fetch('/dsh-running-panel/skill-tags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(function () {})
    }

    /**
     * 自动打标签：同意过模型调用、没关掉、没在跑、上次没失败，并且待打的数量比上次触发时多了——
     * 新装了技能就会自动补打（推荐数据每 20 s 刷新一次，带着最新的待打数量），同一批不会反复触发。
     */
    var sdAutoTagBaseline = 0
    function maybeAutoTag(tagging) {
      if (!tagging || tagging.running) return
      var pending = Number(tagging.pending) || 0
      if (pending < sdAutoTagBaseline) sdAutoTagBaseline = pending
      if (tagging.lastError || pending <= sdAutoTagBaseline) return
      if (typeof modelAllowed !== 'function' || !modelAllowed('autoTag')) return
      sdAutoTagBaseline = pending
      sdRunTags()
    }

    function SkillDock(props) {
      var geo = useComposerGeometry(props.card)
      var sessionId = props.sessionId
      var noncePair = React.useState(0)
      var nonce = noncePair[0]
      var setNonce = noncePair[1]
      var result = useSkillSuggestions(props.card, sessionId, nonce)
      var data = result[0]
      var scanSeq = result[1]
      var items = data.items
      var openPair = React.useState(false)
      var open = openPair[0]
      var setOpen = openPair[1]
      var closingPair = React.useState(false)
      var closing = closingPair[0]
      var setClosing = closingPair[1]
      var scanPair = React.useState(false)
      var scan = scanPair[0]
      var setScan = scanPair[1]
      var noticePair = React.useState(null)
      var notice = noticePair[0]
      var setNotice = noticePair[1]
      var toastPair = React.useState(null)
      var toast = toastPair[0]
      var setToast = toastPair[1]
      var busy = React.useRef(false)
      var limitTokens = Math.round(budgetLimitChars() / 4)
      React.useEffect(
        function () {
          maybeAutoTag(data.tagging)
          // 正在打标签时每 4 s 刷新一次进度，打完停。
          if (!data.tagging || !data.tagging.running) return undefined
          var timer = window.setTimeout(function () {
            setNonce(function (n) {
              return n + 1
            })
          }, 4000)
          return function () {
            window.clearTimeout(timer)
          }
        },
        [data.tagging],
      )
      var close = React.useCallback(function (refocus) {
        if (refocus === true && props.card) {
          var input = props.card.querySelector('[data-composer-input]')
          if (input && typeof input.focus === 'function') input.focus()
        }
        setClosing(true)
        window.setTimeout(function () {
          setOpen(false)
          setClosing(false)
          setNotice(null)
        }, 140)
      }, [props.card])
      React.useEffect(ensureSkillDockCss, [])
      React.useEffect(
        function () {
          if (!scanSeq) return undefined
          setScan(true)
          var timer = window.setTimeout(function () {
            setScan(false)
          }, 720)
          return function () {
            window.clearTimeout(timer)
          }
        },
        [scanSeq],
      )
      React.useEffect(
        function () {
          if (!toast) return undefined
          var timer = window.setTimeout(
            function () {
              setToast(null)
            },
            toast.undo ? 8000 : 3200,
          )
          return function () {
            window.clearTimeout(timer)
          }
        },
        [toast],
      )
      var refresh = function () {
        setNonce(function (n) {
          return n + 1
        })
      }
      var restore = function (item, swap) {
        if (busy.current) return
        busy.current = true
        setNotice({ text: sdS('sdEnabling', { name: sdLabel(item) }) })
        var first = swap ? sdPark(swap.directoryName, 'park', sessionId) : Promise.resolve({ ok: true })
        first
          .then(function (parked) {
            if (!parked.ok) {
              var used = parked.value && parked.value.error === 'in-use'
              throw new Error(used ? sdS('sdErrInUse', { name: swap.name }) : sdS('sdErrPark', { name: swap.name }))
            }
            return sdPark(item.directoryName || item.name, 'restore', sessionId).then(function (restored) {
              if (restored.ok) return
              if (swap) sdPark(swap.directoryName, 'restore', sessionId) // 回滚刚才的停用
              throw new Error(sdS('sdErrRestore', { name: sdLabel(item) }))
            })
          })
          .then(function () {
            sdNotePick(item.name)
            // 刚搬回 live：等宿主的技能目录刷新、斜杠菜单能筛出它再插入。
            window.setTimeout(function () {
              insertSkillReference(item.name)
            }, 900)
            setNotice(null)
            setToast({
              text: swap ? sdS('sdSwapped', { a: sdLabel(item), b: swap.name }) : sdS('sdEnabled', { name: sdLabel(item) }),
              undo: function () {
                sdPark(item.directoryName || item.name, 'park', sessionId)
                  .then(function () {
                    if (swap) return sdPark(swap.directoryName, 'restore', sessionId)
                    return null
                  })
                  .then(refresh)
                setToast({ text: sdS('sdUndone') })
              },
            })
            close()
            refresh()
          })
          .catch(function (error) {
            setNotice({ text: String((error && error.message) || error) })
          })
          .then(function () {
            busy.current = false
          })
      }
      var use = function (item) {
        if (!item) return
        if (item.live) {
          sdNotePick(item.name)
          insertSkillReference(item.name)
          if (open) close()
          return
        }
        if (!open) setOpen(true)
        if (!item.movable) {
          setNotice({ text: sdS('sdNotMovable', { name: sdLabel(item) }) })
          return
        }
        var after = data.liveTokens + (item.tokens || 0)
        if (limitTokens && after > limitTokens) {
          setNotice({ text: sdS('sdFindingSwap') })
          fetch('/dsh-running-panel/loadout?session=' + encodeURIComponent(sessionId), { cache: 'no-store' })
            .then(function (response) {
              return response.ok ? response.json() : null
            })
            .then(function (value) {
              var pool = value && Array.isArray(value.skills) ? value.skills : []
              var candidate = pool
                .filter(function (skill) {
                  return skill.live && skill.movable && !(skill.inUse && skill.inUse.length) && skill.name !== item.name && !isPinnedSkill(skill.name)
                })
                .sort(function (a, b) {
                  return (a.uses || 0) - (b.uses || 0) || (a.lastAt || 0) - (b.lastAt || 0) || (b.tokens || 0) - (a.tokens || 0)
                })[0]
              var text = sdS('sdOver', { name: sdLabel(item), after: sdTok(after), limit: sdTok(limitTokens) })
              var actions = []
              if (candidate) {
                text += sdS('sdSwapOffer', { name: candidate.name, n: candidate.uses || 0, tok: sdTok(candidate.tokens) })
                actions.push({
                  label: sdS('sdSwapInsert'),
                  run: function () {
                    restore(item, candidate)
                  },
                })
              }
              actions.push({
                label: sdS('sdEnableAnyway'),
                run: function () {
                  restore(item, null)
                },
              })
              actions.push({
                label: sdS('sdCancel'),
                run: function () {
                  setNotice(null)
                },
              })
              setNotice({ text: text, actions: actions })
            })
            .catch(function () {
              setNotice({
                text: sdS('sdLoadFailed'),
                actions: [
                  {
                    label: sdS('sdEnableDirect'),
                    run: function () {
                      restore(item, null)
                    },
                  },
                ],
              })
            })
          return
        }
        setNotice({
          text: sdS('sdConfirmEnable', { name: sdLabel(item), tok: sdTok(item.tokens), after: sdTok(after) + (limitTokens ? ' / ' + sdTok(limitTokens) : '') }),
          actions: [
            {
              label: sdS('sdEnableInsert'),
              run: function () {
                restore(item, null)
              },
            },
            {
              label: sdS('sdCancel'),
              run: function () {
                setNotice(null)
              },
            },
          ],
        })
      }
      var enableLib = function (lib, label, parked) {
        if (!lib || !parked.length) return
        var tok = sdSum(parked)
        var after = data.liveTokens + tok
        var dirs = parked.map(function (skill) {
          return skill.directoryName || skill.name
        })
        var post = function (action, extra) {
          return fetch('/dsh-running-panel/park', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({ directoryNames: dirs, action: action, sessionId: sessionId || '' }, extra || {})),
          })
        }
        var run = function () {
          if (busy.current) return
          busy.current = true
          setNotice({ text: sdS('sdEnabling', { name: label }) })
          post('restore')
            .then(function (response) {
              return response.json().catch(function () {
                return {}
              })
            })
            .then(function (value) {
              var failed = value && Array.isArray(value.failed) ? value.failed : []
              var restored = (value && value.restored) || 0
              if (!restored) throw new Error(sdS('sdLibFailed', { names: failed.join('、') || label }))
              setNotice(failed.length ? { text: sdS('sdLibFailed', { names: failed.join('、') }) } : null)
              setToast({
                text: sdS('sdLibEnabled', { lib: label, n: restored }),
                undo: function () {
                  post('park', { force: true }).then(refresh, refresh)
                  setToast({ text: sdS('sdUndone') })
                },
              })
              refresh()
            })
            .catch(function (error) {
              setNotice({ text: String((error && error.message) || error) })
            })
            .then(function () {
              busy.current = false
            })
        }
        var text = sdS('sdLibConfirm', { lib: label, n: parked.length, tok: sdTok(tok), after: sdTok(after) + (limitTokens ? ' / ' + sdTok(limitTokens) : '') })
        if (limitTokens && after > limitTokens) text += sdS('sdLibOver', { limit: sdTok(limitTokens) })
        setNotice({
          text: text,
          actions: [
            { label: sdS('sdLibDo'), run: run },
            {
              label: sdS('sdCancel'),
              run: function () {
                setNotice(null)
              },
            },
          ],
        })
      }
      var dismiss = function (item) {
        var list = sdDismissed().filter(function (name) {
          return name !== item.name
        })
        list.push(item.name)
        setPref('skillDockDismissed', list.slice(-200))
        setToast({
          text: sdS('sdHidden', { name: sdLabel(item) }),
          undo: function () {
            setPref(
              'skillDockDismissed',
              sdDismissed().filter(function (name) {
                return name !== item.name
              }),
            )
            setToast({ text: sdS('sdUnhidden') })
            refresh()
          },
        })
        refresh()
      }
      // 在输入框里开始打字（含输入法开始组字）就收起：窗口不挡人输入。
      React.useEffect(
        function () {
          if (!open || !props.card) return undefined
          var card = props.card
          var onType = function (event) {
            if (event.type === 'compositionstart' || event.type === 'input' || event.type === 'paste' || event.key === 'Backspace' || event.key === 'Enter' || (event.key && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey)) close()
          }
          card.addEventListener('keydown', onType, true)
          card.addEventListener('compositionstart', onType, true)
          card.addEventListener('input', onType, true)
          card.addEventListener('paste', onType, true)
          return function () {
            card.removeEventListener('keydown', onType, true)
            card.removeEventListener('compositionstart', onType, true)
            card.removeEventListener('input', onType, true)
            card.removeEventListener('paste', onType, true)
          }
        },
        [open, close, props.card],
      )
      // 点面板和推荐栏以外的任何地方（包括输入框）就收起。
      React.useEffect(
        function () {
          if (!open) return undefined
          var onDown = function (event) {
            var target = event.target
            if (target instanceof Element && target.closest('.__rp_sd,.__rp_sdWin,.__rp_sdToast')) return
            close()
          }
          document.addEventListener('pointerdown', onDown, true)
          return function () {
            document.removeEventListener('pointerdown', onDown, true)
          }
        },
        [open, close],
      )
      var useRef = React.useRef(use)
      useRef.current = use
      React.useEffect(
        function () {
          var onKey = function (event) {
            if (event.key === 'Escape' && open) {
              close()
              return
            }
            if (event.altKey && !event.ctrlKey && !event.metaKey && /^[123]$/.test(event.key)) {
              var target = event.target
              if (!(target instanceof Element) || !target.closest('[data-composer-card]')) return
              var item = items[Number(event.key) - 1]
              if (item) {
                event.preventDefault()
                useRef.current(item)
              }
            }
          }
          window.addEventListener('keydown', onKey, true)
          return function () {
            window.removeEventListener('keydown', onKey, true)
          }
        },
        [open, close, items],
      )
      if (!geo || geo.gutter < SD_MINI) return null
      var full = geo.gutter >= SD_FULL
      var top = items.slice(0, 3)
      var slotCount = full ? Math.max(1, top.length) : 0
      var dockWidth = full ? (slotCount + 1) * 36 + slotCount * 6 + 14 : 36 + 14
      var dockLeft = geo.left - 12 - dockWidth
      // 大窗口：盖在对话区下半部、输入框正上方；左边贴对话列，右边对齐输入框右沿。
      var panelLeft = geo.floor + 16
      var panelWidth = Math.max(320, Math.min(900, (geo.right || geo.left + 600) - panelLeft))
      var panelBottom = window.innerHeight - geo.top + 10
      // 窗口很矮时宁可变小也不顶出屏幕上沿。
      var panelHeight = Math.max(Math.min(260, geo.top - 24), Math.min(560, geo.top - 84))
      var toggle = function () {
        if (open) close()
        else setOpen(true)
      }
      var slots = !full
        ? []
        : top.length
          ? top.map(function (item, index) {
              return h(
                'button',
                {
                  type: 'button',
                  key: item.name,
                  className: '__rp_sdSlot',
                  'data-off': item.live ? undefined : '1',
                  title: sdLabel(item) + ' · ' + sdReason((item.reasons || [])[0]) + (item.live ? '' : ' · ' + sdS('sdParkedClick')) + ' · ' + sdS('sdHideHint'),
                  style: { animationDelay: index * 50 + 'ms' },
                  onClick: function () {
                    use(item)
                  },
                  onContextMenu: function (event) {
                    event.preventDefault()
                    dismiss(item)
                  },
                },
                h('div', { className: '__rp_sdIc' }, item.live ? sdGlyph(item) : sdLock()),
                h('div', { className: '__rp_sdBar' }, h('i', { style: { width: Math.round(item.match * 100) + '%' } })),
                h('div', { className: '__rp_sdKey' }, String(index + 1)),
              )
            })
          : [
              h(
                'div',
                { key: 'idle', className: '__rp_sdSlot', style: { cursor: 'default' }, title: sdS('sdIdle') },
                h('div', { className: '__rp_sdIc', style: { color: '#7d868c', borderStyle: 'dashed' } }, '··'),
                h('div', { className: '__rp_sdBar' }),
                h('div', { className: '__rp_sdKey' }, ' '),
              ),
            ]
      var more = h(
        'button',
        { type: 'button', key: 'more', className: '__rp_sdSlot' + (full ? '' : ' __rp_sdMini'), title: open ? sdS('sdCollapse') : sdS('sdExpand'), onClick: toggle },
        h('div', { className: '__rp_sdIc' }, full ? (open ? sdS('sdCollapse') : '+' + Math.max(0, items.length - 3)) : h('span', null, '◉', items.length ? h('span', { className: '__rp_sdBadge' }, String(items.length)) : null)),
        h('div', { className: '__rp_sdBar' }),
        h('div', { className: '__rp_sdKey' }, full ? sdS('sdMore') : sdS('sdTitleShort')),
      )
      return sdPortal(
        h(
          React.Fragment,
          null,
          h('div', { className: '__rp_sd', 'data-scan': scan ? '1' : undefined, style: { left: dockLeft + 'px', bottom: geo.bottom + 'px' } }, slots, more),
          open
            ? h(SkillDockWindow, {
                items: items,
                failed: data.failed,
                closing: closing,
                left: panelLeft,
                width: panelWidth,
                bottom: panelBottom,
                height: panelHeight,
                onClose: close,
                liveTokens: data.liveTokens,
                limitTokens: limitTokens,
                notice: notice,
                onUse: use,
                onDismiss: dismiss,
                onEnableLib: enableLib,
                libraries: data.libraries,
                tagging: data.tagging,
                onRunTags: function () {
                  sdRunTags().then(refresh)
                },
              })
            : null,
          toast
            ? h(
                'div',
                { className: '__rp_sdToast', role: 'status', style: { left: panelLeft + 'px', maxWidth: panelWidth + 'px', bottom: panelBottom + 'px' } },
                toast.text,
                toast.undo ? h('button', { type: 'button', className: '__rp_sdBtn', onClick: toast.undo }, sdS('sdUndo')) : null,
              )
            : null,
        ),
      )
    }

    /** 输入框卡片内的不可见探针：只负责找到 [data-composer-card]，可见部分由 SkillDock portal 到 body。 */
    function SkillDockProbe() {
      usePrefs()
      var sessionId = useActiveSession()
      var ref = React.useRef(null)
      var cardPair = React.useState(null)
      var card = cardPair[0]
      var setCard = cardPair[1]
      React.useLayoutEffect(function () {
        setCard(ref.current ? ref.current.closest('[data-composer-card]') : null)
      }, [])
      return h(
        React.Fragment,
        null,
        h('span', { ref: ref, hidden: true, 'data-rp-skill-dock-probe': '' }),
        card && prefs.skillDock !== false ? h(SkillDock, { card: card, sessionId: sessionId }) : null,
      )
    }
