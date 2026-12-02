/**
 * 技能推荐的纯逻辑：根据「正在写的草稿 + 最近几条用户消息 + 本会话已用技能 + 历史用量」给技能打分。
 * 不调模型、不碰文件；Host 与测试共用。每条推荐都带看得懂的理由，不做黑箱。
 *
 * 文本匹配：
 * - 英文按单词切（≥3 个字符，去掉常见虚词），中文按相邻两字切（去掉「帮我」「一下」这类虚词拼接）；
 *   中文草稿另补常见说法的英文词（视频→video），这样也能匹配只有英文说明的技能。
 * - 技能的词来自：英文名各段（权重 3）、中文名（权重 3）、英文与中文说明（权重 1）。
 * - 词的价值按 IDF 算：越多技能共有的词（如 "code"、"文件"）越不值钱。
 * 信号与权重（得分再压到 0–1）：
 * - draft   草稿匹配 ×1.0   —— 最直接的意图
 * - recent  最近用户消息匹配 ×0.6（越近越重；只认技能名 / 中文名里的词）
 * - pair    和本会话已用技能常一起用（每个搭档 +3，最多算 3 个）
 * - habit   历史常用 ×0.12（只做加成，不会单靠它上榜）
 * 本会话已经加载过的技能 ×0.5：模型已经有它了，再推荐价值不大；已停用的 ×0.85：要多一步启用。
 * 另有：覆盖度（命中词越多越可信）、名字专注度（名字讲的是别的事就打折）、你点选过的加分，
 * 最后只保留不低于第一名 45% 的结果。
 *
 * 双向标签（1.3.0）：
 * - 技能这边：模型给每个技能打一次标签（固定动作表里选 1–3 个动作、1 个大类 + 几个小类领域、几句用户会怎么说），缓存在本机。
 *   标签词并进技能词表（领域、说法比说明更值钱）。
 * - 草稿这边：本机实时识别动作词（「审一下」→ 审查）。动作和领域都对上 ×1.3；草稿有动作但和技能的动作对不上 ×0.85。
 * - 总控：正文点名了 ≥5 个已装技能、并且自称在分派（或点名 ≥20 个）的技能（如 using-agent-skills），只收同库子技能。子技能命中时推总控，理由写「会交给 xx」；
 *   草稿里直接点了子技能的名字时照常推子技能。
 */

export const SUGGEST_MIN = 0.25
/** 说法比对只看草稿最后这么多字、每条说法 / 说明前这么多字。 */
const PHRASE_TAIL = 240
const PHRASE_TARGET_MAX = 400
export const SUGGEST_MAX = 12

const STOP = new Set(('the and for with use when this that you your from into any are can not all how what its via also skill skills user users asks used ' +
  'since step steps before after then than make makes made need needs new one more most using work works help helps like just only very ' +
  'about over such each other into onto out off our who why which while will would should could there their them they these those ' +
  'get got let lets want wants way ways thing things file files task tasks run runs set sets add adds based way does did done ' +
  'please thanks now here good well really maybe some something').split(/\s+/))
/** 含这些字的中文两字组多半是虚词拼接（帮我、一下、我把、查一），不当作词。 */
const HAN_FILLER = new Set(Array.from('一的了我你他她它们把个下这那是在和有就也都要帮给吧呢吗啊么点些得着过被让请再还又很太更最'))
const HAN_STOP = new Set(['做成', '好看', '可以', '然后', '现在', '需要', '东西', '问题', '看看', '一样', '什么', '怎么', '如何', '感觉', '觉得', '时候', '之后', '之前', '这样', '那样', '今天', '昨天', '明天', '刚才', '一直', '怎样', '天天', '最近'])
/** 常见中文说法 → 英文说明里的词：中文草稿也能匹配只有英文说明的技能。 */
const ZH_EN = {
  视频: ['video'], 分镜: ['storyboard', 'shot'], 镜头: ['shot', 'camera'], 动画: ['animation', 'motion'], 图片: ['image'], 图像: ['image'],
  表格: ['spreadsheet', 'excel', 'xlsx'], 报告: ['report'], 网页: ['web', 'page'], 前端: ['frontend'], 界面: ['interface', 'ui'],
  测试: ['test', 'testing'], 文档: ['document', 'docs', 'docx'], 幻灯: ['slides', 'presentation'], 演示: ['presentation', 'slides'],
  代码: ['code'], 审查: ['review'], 评审: ['review'], 设计: ['design'], 音乐: ['music'], 音效: ['sound', 'audio'], 翻译: ['translate', 'translation'],
  数据: ['data'], 图表: ['chart', 'diagram'], 报错: ['error', 'debug'], 排错: ['debug', 'debugging'], 调试: ['debug', 'debugging'],
  爬虫: ['crawl', 'scrape'], 部署: ['deploy', 'deployment'], 接口: ['api', 'interface'], 重构: ['refactor'],
  架构: ['architecture'], 规划: ['plan', 'planning'], 计划: ['plan', 'planning'], 拆解: ['breakdown'], 安全: ['security'],
  性能: ['performance'], 渲染: ['render', 'rendering'], 水面: ['water', 'ocean'], 海水: ['water', 'ocean'], 动效: ['animation', 'motion'], 小说: ['novel'], 剧本: ['script', 'screenplay'], 提示: ['prompt'], 浏览: ['browser'], 模组: ['mod'],
}

function hanTerms(run) {
  const chars = Array.from(run)
  const out = []
  for (let i = 0; i + 1 < chars.length; i += 1) {
    if (HAN_FILLER.has(chars[i]) || HAN_FILLER.has(chars[i + 1])) continue
    const pair = chars[i] + chars[i + 1]
    if (!HAN_STOP.has(pair)) out.push(pair)
  }
  return out
}

/** 粗略词干：debugging → debug，reviews → review；只动 5 个字母以上的英文词，两边一致即可，不求语言学正确。 */
export function stem(word) {
  if (word.length <= 5 || /[^a-z]/.test(word)) return word
  if (word.endsWith('ing')) return word.slice(0, -3).replace(/(.)\1$/, '$1')
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y'
  if (word.endsWith('ed')) return word.slice(0, -2).replace(/(.)\1$/, '$1')
  if (word.endsWith('es') && /(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2)
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

/** 文本 → 词数组：英文单词（小写，≥3 个字符，常见虚词除外）+ 中文相邻两字（虚词拼接除外）。 */
export function tokenize(text) {
  const out = []
  const value = String(text || '').toLowerCase()
  for (const word of value.match(/[a-z0-9][a-z0-9+#.]*[a-z0-9+#]|[a-z0-9]{2,}/g) || []) {
    if ((word.length >= 3 || /^(ui|ux|ai|3d|qa|db|pr|ci|cd)$/.test(word)) && !STOP.has(word)) out.push(stem(word))
  }
  for (const run of value.match(/\p{Script=Han}+/gu) || []) out.push(...hanTerms(run))
  return out
}

/** 同义的中文说法：拆成 ≈ 拆解，排查 ≈ 排错。 */
const ZH_ZH = { 拆成: ['拆解'], 拆分: ['拆解'], 排查: ['排错'], 颜色: ['配色'], 调色: ['配色'], 漏洞: ['安全'], 字体: ['排版'], 合并: ['审查'], 方案: ['设计'], 讲解: ['重讲'] }

/**
 * 草稿 / 消息 → 带权的查询词 [词, 权重]：原词 1，补出来的同义词 0.6（同义只是猜测，不该和原词一样重）。
 * 补词包括中文常见说法对应的英文词（匹配只有英文说明的技能）和少量中文同义词。
 */
export function queryTerms(text) {
  const weights = new Map()
  const put = (term, weight) => weights.set(term, Math.max(weights.get(term) || 0, weight))
  const base = tokenize(text)
  // 单字切不出词：「太慢了」「有点卡」里真正的意思是性能。
  if (/[慢卡]/.test(String(text || '')) && !/卡牌|卡片|显卡|卡通|打卡|信用卡|银行卡|会员卡|卡池/.test(String(text || ''))) {
    put('performance', 0.6)
    put('性能', 0.6)
  }
  for (const term of base) put(term, 1)
  for (const term of base) {
    for (const word of ZH_EN[term] || []) put(stem(word), 0.6)
    for (const word of ZH_ZH[term] || []) put(word, 0.6)
  }
  return [...weights.entries()]
}

/** 技能 → 带权词表 Map<词, 权重>。名字里的词比说明里的值钱。 */
export function skillTerms(skill) {
  const terms = new Map()
  const add = (text, weight) => {
    for (const term of tokenize(text)) terms.set(term, Math.max(terms.get(term) || 0, weight))
  }
  add(String(skill.name || '').replace(/[-_]+/g, ' '), 3)
  add(skill.zh, 3)
  add(skill.description, 1)
  add(skill.descriptionZh, 1)
  const tags = skill.tags
  if (tags && typeof tags === 'object') {
    add((tags.major || []).join(' '), 2)
    add((tags.minor || []).join(' '), 2.5)
    add((tags.phrases || []).join(' '), 2)
  }
  return terms
}

/**
 * 固定的动作表：模型打标签时只能从这里选；草稿这边按触发词在本机识别。
 * 触发词是子串匹配（中文）或整词匹配（英文），宁可少认不乱认。
 */
export const ACTIONS = [
  { id: '创作', en: 'write', zh: ['写', '编写', '创作', '起草', '撰写', '构思'], words: ['write', 'draft', 'compose', 'author'] },
  { id: '修改', en: 'edit', zh: ['修改', '润色', '重写', '改写', '改一', '改下', '改成', '精简'], words: ['edit', 'rewrite', 'revise', 'polish'] },
  { id: '审查', en: 'review', zh: ['审查', '审一', '审下', '评审', '检查', '把关', '挑毛病'], words: ['review', 'audit', 'critique', 'check'] },
  { id: '排错', en: 'debug', zh: ['排错', '排查', '报错', '修bug', '修 bug', 'bug', '崩了', '崩溃', '卡住', '不工作', '跑不起来', '出错'], words: ['debug', 'fix', 'error', 'crash', 'broken'] },
  { id: '设计', en: 'design', zh: ['设计', '方案', '原型'], words: ['design', 'prototype', 'mockup'] },
  { id: '规划', en: 'plan', zh: ['规划', '计划', '拆任务', '路线图', '排期'], words: ['plan', 'roadmap', 'breakdown'] },
  { id: '生成', en: 'generate', zh: ['生成', '画', '出图', '做一张', '做个', '做一个'], words: ['generate', 'create'] },
  { id: '分析', en: 'analyze', zh: ['分析', '拆解', '研究', '调研', '逆向', '对比'], words: ['analyze', 'analyse', 'research', 'compare'] },
  { id: '整理', en: 'organize', zh: ['整理', '梳理', '归纳', '总结', '理一下', '理清'], words: ['organize', 'summarize', 'sort'] },
  { id: '优化', en: 'optimize', zh: ['优化', '提速', '加速', '变快', '太慢', '卡顿'], words: ['optimize', 'speed', 'performance'] },
  { id: '测试', en: 'test', zh: ['测试', '验证', '单测'], words: ['test', 'verify'] },
  { id: '讲解', en: 'explain', zh: ['解释', '讲解', '讲讲', '教我', '是什么意思'], words: ['explain', 'teach', 'learn'] },
  { id: '发布', en: 'ship', zh: ['发布', '上线', '部署', '打包'], words: ['deploy', 'release', 'ship', 'publish'] },
  { id: '转换', en: 'convert', zh: ['转换', '导出', '转成', '转为'], words: ['convert', 'export'] },
  { id: '剪辑', en: 'cut', zh: ['剪辑', '剪一', '剪成', '剪掉', '配字幕', '加字幕'], words: ['cut', 'trim', 'subtitle'] },
]
const ACTION_IDS = new Set(ACTIONS.map((action) => action.id))

/** 草稿里出现了哪些动作（动作 id 集合）。 */
export function detectActions(text) {
  const value = String(text || '').toLowerCase()
  const words = new Set(value.match(/[a-z]+/g) || [])
  const out = new Set()
  for (const action of ACTIONS) {
    if (action.zh.some((key) => value.includes(key)) || action.words.some((word) => words.has(word))) out.add(action.id)
  }
  return out
}

/**
 * 总控识别：技能正文里点名了 ≥ min 个其他已装技能（只认带连字符的名字，普通单词太容易误中），并且
 * 名字或说明自称在分派（route / router / which skill / coordinating / 总控 …），或者点名多到 ≥ 20 个。
 * 只看点名数会把结尾列了一串「相关技能」的普通技能也当成总控。
 * rows: [{ name, description, body }]；返回 Map<总控名, 子技能名[]>。
 */
const ROUTER_WORDS = /\brout(e|er|es|ing)\b|meta-skill|which skill|decide which|dispatch|orchestrat|coordinat|总控|路由|调度|分派/i

export function findRouters(rows, min = 5) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && row.name)
  const names = list.map((row) => String(row.name)).filter((name) => name.includes('-') && name.length >= 6)
  const routers = new Map()
  for (const row of list) {
    const body = String(row.body || '').toLowerCase()
    if (!body) continue
    const children = names.filter((name) => {
      if (name === row.name) return false
      const key = name.toLowerCase()
      let at = body.indexOf(key)
      while (at >= 0) {
        const before = body.charAt(at - 1)
        const after = body.charAt(at + key.length)
        if (!/[a-z0-9-]/.test(before) && !/[a-z0-9-]/.test(after)) return true
        at = body.indexOf(key, at + 1)
      }
      return false
    })
    const selfDescribed = ROUTER_WORDS.test(String(row.name) + ' ' + String(row.description || ''))
    if (children.length >= min && (selfDescribed || children.length >= 20)) routers.set(String(row.name), [...new Set(children)])
  }
  return routers
}

/** 打标签的提示词：一批技能（name + 说明 + 正文开头），要求只回 JSON。 */
export function tagPrompt(batch) {
  const actions = ACTIONS.map((action) => action.id + '(' + action.en + ')').join('、')
  const items = batch.map((row) => ({ name: row.name, description: String(row.description || '').slice(0, 600), excerpt: String(row.excerpt || '').slice(0, 600) }))
  return [
    '你在给 AI 技能（skill）打检索标签，用于根据用户正在输入的话推荐技能。',
    '对每个技能输出：',
    '- action：从这张固定动作表里选 1–3 个最贴切的（只写中文 id）：' + actions,
    '- major：1 个中文大类领域（2–4 字，如 编剧、前端、视频剪辑、游戏设计）',
    '- minor：2–4 个中文小类（2–6 字，具体对象或环节，如 时间线、分镜、配色、接口）',
    '- phrases：4 句中国用户想用这个技能时会怎么说（口语，每句不超过 15 个字，不要出现技能名），再加 1 句英文',
    '- anchors：这个技能如果只适用于某个具体的产品、游戏、引擎、平台或软件（如 上古卷轴、Roblox、Godot、Blender、Unity），列出用户提到它时会用的词（中英文名、简称、常见叫法，2–6 个）；通用技能（不挑对象的写作、调试、设计、规划等）写 []',
    '只输出 JSON 数组，不要解释：[{"name":"…","action":["…"],"major":"…","minor":["…"],"phrases":["…"],"anchors":["…"]}]',
    '',
    JSON.stringify(items),
  ].join('\n')
}

/** 解析模型回复；只保留这批里有的技能、动作表里有的动作，字段做长度限制。 */
export function parseTagReply(text, batch) {
  // 模型可能包代码块、前后带说明，或者回复被截断：从第一个 [ 起，依次试到每个 ] 为止；都不行就逐个对象捞。
  const raw = String(text || '').replace(/```(?:json)?/gi, '')
  const start = raw.indexOf('[')
  let data = null
  if (start >= 0) {
    for (let end = raw.lastIndexOf(']'); end > start && data === null; end = raw.lastIndexOf(']', end - 1)) {
      try {
        data = JSON.parse(raw.slice(start, end + 1))
      } catch {
        data = null
      }
    }
  }
  if (!Array.isArray(data)) {
    data = []
    for (const piece of raw.match(/{[^{}]*}/g) || []) {
      try {
        data.push(JSON.parse(piece))
      } catch {
        /* 半截对象跳过 */
      }
    }
  }
  const wanted = new Set(batch.map((row) => row.name))
  const clean = (list, max, len) => (Array.isArray(list) ? list : []).map((item) => String(item || '').trim()).filter((item) => item && item.length <= len).slice(0, max)
  const out = []
  for (const row of Array.isArray(data) ? data : []) {
    if (!row || !wanted.has(row.name)) continue
    const action = clean(row.action, 3, 4).filter((id) => ACTION_IDS.has(id))
    const major = clean([row.major], 1, 8)
    const minor = clean(row.minor, 5, 12)
    const phrases = clean(row.phrases, 8, 40)
    const anchors = clean(row.anchors, 8, 24)
    if (!major.length && !minor.length && !phrases.length) continue
    out.push({ name: row.name, tags: { action, major, minor, phrases, anchors } })
  }
  return out
}

/** 所有技能的 IDF：log(1 + N / 含该词的技能数)。 */
export function inverseFrequency(termSets) {
  const df = new Map()
  for (const terms of termSets) for (const term of terms.keys()) df.set(term, (df.get(term) || 0) + 1)
  const n = Math.max(1, termSets.length)
  const idf = new Map()
  for (const [term, count] of df) idf.set(term, Math.log(1 + n / count))
  return idf
}

/**
 * 一段文本和一个技能词表的匹配度、命中了几个不同的词（hits），以及贡献最大的词（作理由用）。
 * textTerms 可以是词数组，也可以是 queryTerms 的 [词, 权重] 数组。
 */
export function overlap(textTerms, terms, idf, minWeight = 0) {
  let score = 0
  let hits = 0
  let best = ''
  let bestValue = 0
  const query = new Map((Array.isArray(textTerms) ? textTerms : []).map((item) => (Array.isArray(item) ? item : [item, 1])))
  for (const [term, queryWeight] of query) {
    const weight = terms.get(term)
    if (!weight || weight < minWeight) continue
    const value = weight * queryWeight * (idf.get(term) || 1)
    score += value
    hits += queryWeight >= 1 ? 1 : 0.6
    if (value > bestValue) {
      bestValue = value
      best = term
    }
  }
  return { score, hits, term: best }
}

const squash = (x) => 1 - Math.exp(-x)

/**
 * 草稿里已经引用的技能：`/技能名` 文本，或界面传来的引用块文字（技能名或中文名）。
 * 返回去掉这些引用后的正文和被引用的技能名。引用的名字不该再当成「草稿内容」去匹配别的技能。
 */
export function extractReferences(draft, skills, chips) {
  const byName = new Map()
  for (const skill of skills) {
    byName.set(String(skill.name).toLowerCase(), skill.name)
    if (skill.zh) byName.set(String(skill.zh).toLowerCase(), skill.name)
  }
  const names = new Set()
  for (const chip of Array.isArray(chips) ? chips : []) {
    const key = String(chip || '').trim().replace(/^\//, '').toLowerCase()
    if (byName.has(key)) names.add(byName.get(key))
  }
  const text = String(draft || '').replace(/(^|[\s(（,，])\/([a-z0-9][\w.:-]*)/gi, (all, lead, token) => {
    const name = byName.get(token.toLowerCase())
    if (!name) return all
    names.add(name)
    return lead + ' '
  })
  return { text, names: [...names] }
}

/**
 * 名字专注度：技能名里的词（按 IDF 加权）被草稿说中了多少。名字讲的是别的事（如「上古卷轴 Mod 排错」
 * 之于一般的脚本报错）时打折，最多打到 0.6；名字被说中越多越接近 1。
 */
function nameFocus(terms, queryTerms, idf) {
  const query = new Set(queryTerms.map((item) => (Array.isArray(item) ? item[0] : item)))
  let total = 0
  let hit = 0
  for (const [term, weight] of terms) {
    if (weight < 3) continue
    const value = idf.get(term) || 1
    total += value
    if (query.has(term)) hit += value
  }
  return total ? 0.6 + 0.4 * Math.min(1, (hit / total) * 2) : 1
}

/**
 * skills: [{ name, zh?, description?, descriptionZh?, live, movable, tokens, group, uses, together: string[] }]
 * context: { draft?, referenced?: string[]（草稿里引用块的文字）, recent?: string[]（新→旧）, used?: string[]（本会话已加载）,
 *            dismissed?: string[], picked?: { name: 次数 } }
 * 返回按得分排序的推荐：[{ name, zh, match(0–1), reasons: [{ kind, text }], live, movable, tokens, group }]
 */
export function suggestSkills(skills, context = {}) {
  const list = (Array.isArray(skills) ? skills : []).filter((skill) => skill && typeof skill.name === 'string' && skill.name && !skill.name.startsWith('.'))
  if (!list.length) return []
  const dismissed = new Set(Array.isArray(context.dismissed) ? context.dismissed : [])
  const refs = extractReferences(context.draft, list, context.referenced)
  const referenced = new Set(refs.names)
  // 已引用的技能算作本会话在用：照样拿来找常用搭档，但它自己不再出现在推荐里。
  const used = new Set((Array.isArray(context.used) ? context.used : []).concat(refs.names))
  const termSets = list.map(skillTerms)
  const idf = inverseFrequency(termSets)
  const draftTerms = queryTerms(refs.text)
  const draftActions = detectActions(refs.text)
  const anchorText = [refs.text].concat((Array.isArray(context.recent) ? context.recent : []).slice(0, 3)).join(' ')
  const recent = (Array.isArray(context.recent) ? context.recent : []).slice(0, 3).map(queryTerms)
  // 搭档关系双向算：已用技能把它列为常用搭档，或它把某个已用技能列为常用搭档，都算一次。
  const togetherOf = (skill) => (Array.isArray(skill.together) ? skill.together : [])
  const partnersOf = (skill) => list.filter((other) => other !== skill && used.has(other.name) && (togetherOf(other).includes(skill.name) || togetherOf(skill).includes(other.name)))
  const usesMax = Math.max(1, ...list.map((skill) => Number(skill.uses) || 0))
  const picked = context.picked && typeof context.picked === 'object' ? context.picked : {}
  // 覆盖度：命中词越多越可信。只撞上一个泛词的技能，在别人命中多个词时要让位。
  const draftHits = list.map((skill, index) => overlap(draftTerms, termSets[index], idf))
  const maxHits = Math.max(0, ...draftHits.map((hit) => hit.hits))
  const results = []
  list.forEach((skill, index) => {
    if (dismissed.has(skill.name) || referenced.has(skill.name)) return
    const terms = termSets[index]
    const reasons = []
    const draft = draftHits[index]
    const coverage = maxHits > 1 && draft.hits ? Math.pow(draft.hits / maxHits, 0.7) : 1
    let raw = draft.score * coverage * nameFocus(terms, draftTerms, idf)
    if (draft.term) reasons.push({ kind: 'draft', text: draft.term, weight: draft.score })
    // 双向标签：动作 × 领域。两边都对上最可信；草稿说了动作但技能不做这个动作，打折。
    const tags = skill.tags && typeof skill.tags === 'object' ? skill.tags : null
    // 常见说法整段比对：中文单字（「AI 味」的「味」）切不出词，按连续相同的片段补一刀。
    // 也比技能自己的中文名和说明：模型每次写的说法会变，说明是稳定的（「三层去 AI 味」）。
    const phrase = phraseHit(refs.text, [].concat(tags ? tags.phrases || [] : [], skill.zh || [], skill.descriptionZh || [], skill.description || []))
    if (phrase) {
      raw += phrase.value
      reasons.push({ kind: 'phrase', text: phrase.text, weight: phrase.value })
    }
    // 专用技能（上古卷轴、Roblox、Godot……）：草稿和最近的消息都没提到它的对象，多半是撞上了通用词（排查、报错），大幅降分；
    // 提到了就小幅加分。通用技能 anchors 为空，不受影响。
    if (tags && raw > 0 && Array.isArray(tags.anchors) && tags.anchors.length) {
      const anchor = anchorHit(anchorText, tags.anchors)
      if (anchor) {
        raw *= 1.15
        reasons.push({ kind: 'anchor', text: anchor, weight: raw })
      } else {
        raw *= 0.45
      }
    }
    if (tags && raw > 0 && draftActions.size) {
      const actionHit = (tags.action || []).find((id) => draftActions.has(id))
      const domainTerms = new Map()
      for (const text of [].concat(tags.major || [], tags.minor || [], tags.phrases || [])) for (const term of tokenize(text)) domainTerms.set(term, 1)
      const domainHit = overlap(draftTerms, domainTerms, idf)
      if (actionHit && domainHit.score > 0) {
        raw *= 1.3
        reasons.push({ kind: 'tag', text: actionHit + ' · ' + domainHit.term, weight: raw })
      } else if (!actionHit && (tags.action || []).length) {
        raw *= 0.85
      }
    }
    let recentScore = 0
    let recentTerm = ''
    recent.forEach((tokens, i) => {
      const hit = overlap(tokens, terms, idf, 3) // 旧消息只认技能名里的词：说明里的泛词太容易误中
      const value = hit.score * (1 - i * 0.25)
      if (value > recentScore) recentTerm = hit.term || recentTerm
      recentScore += value
    })
    raw += recentScore * 0.6
    if (recentTerm && !reasons.some((reason) => reason.text === recentTerm)) reasons.push({ kind: 'recent', text: recentTerm, weight: recentScore * 0.6 })
    const partners = used.has(skill.name) ? [] : partnersOf(skill)
    if (partners.length) {
      const value = Math.min(3, partners.length) * 3
      raw += value
      reasons.push({ kind: 'pair', text: partners[0].zh || partners[0].name, weight: value })
    }
    if (raw <= 0) return // 没有任何内容相关的信号：历史常用不足以单独上榜
    const habit = (Number(skill.uses) || 0) / usesMax
    raw += habit * 0.12 * 4
    if (habit >= 0.5) reasons.push({ kind: 'habit', text: '', weight: habit * 0.48 })
    // 你从推荐栏里点过它：小幅加分（最多 +1.5），让推荐慢慢贴近你的习惯。
    const picks = Number(picked[skill.name]) || 0
    if (picks > 0) {
      raw += Math.min(1.5, Math.log2(1 + picks) * 0.6)
      reasons.push({ kind: 'picked', text: '', weight: 0.3 })
    }
    if (used.has(skill.name)) raw *= 0.5
    // 已停用的技能要多一步启用，同等相关时让可直接用的排前面（仍会显示）。
    if (skill.live === false) raw *= 0.85
    const match = squash(raw / 8)
    if (match < SUGGEST_MIN) return
    reasons.sort((a, b) => b.weight - a.weight)
    results.push({
      name: skill.name,
      zh: skill.zh || '',
      match: Math.round(match * 100) / 100,
      reasons: reasons.slice(0, 2).map((reason) => ({ kind: reason.kind, text: reason.text })),
      live: skill.live !== false,
      movable: Boolean(skill.movable),
      tokens: Number(skill.tokens) || 0,
      group: skill.group || 'ops',
      loaded: used.has(skill.name),
    })
  })
  foldIntoRouters(results, list, refs.text)
  results.sort((a, b) => b.match - a.match || a.name.localeCompare(b.name))
  // 相对门槛：低于第一名 45% 的多半是凑数的弱匹配，不展示。
  const floor = results.length ? results[0].match * 0.45 : 0
  return results.filter((row) => row.match >= floor).slice(0, SUGGEST_MAX)
}

/**
 * 子技能并进总控：skills 里带 routes（子技能名数组）的是总控。子技能命中时，总控拿到「子技能最高分 × 0.95」
 * （总控自己分更高就用自己的），理由写会交给谁；子技能本身从结果里拿掉——除非草稿直接点了它的名字或中文名。
 * 总控上带 via（命中的子技能，最多 3 个）和 parkedChildren（停用的子技能数），界面据此提示要不要整库启用。
 */
export function foldIntoRouters(results, skills, draftText) {
  const byName = new Map(skills.map((skill) => [skill.name, skill]))
  // 只收同一个库里的子技能（正文顺带提到别的库的技能不算）；一个子技能有多个总控时，交给子技能最少、最专一的那个。
  const routers = skills
    .filter((skill) => Array.isArray(skill.routes) && skill.routes.length)
    .map((skill) => ({ skill, routes: skill.routes.filter((name) => byName.has(name) && byName.get(name).lib === skill.lib) }))
    .filter((row) => row.routes.length)
    .sort((a, b) => a.routes.length - b.routes.length)
  if (!routers.length) return results
  const text = String(draftText || '').toLowerCase()
  const named = (row) => text.includes(String(row.name).toLowerCase()) || Boolean(row.zh && text.includes(String(row.zh).toLowerCase()))
  for (const { skill: router, routes } of routers) {
    const children = new Set(routes)
    const hits = results.filter((row) => children.has(row.name)).sort((a, b) => b.match - a.match)
    if (!hits.length) continue
    let entry = results.find((row) => row.name === router.name)
    const best = Math.round(hits[0].match * 0.95 * 100) / 100
    if (!entry) {
      entry = { name: router.name, zh: router.zh || '', match: best, reasons: [], live: router.live !== false, movable: Boolean(router.movable), tokens: Number(router.tokens) || 0, group: router.group || 'ops', loaded: false }
      results.push(entry)
    } else if (best > entry.match) {
      entry.match = best
    }
    entry.router = true
    entry.via = hits.slice(0, 3).map((row) => ({ name: row.name, zh: row.zh || '', live: row.live }))
    entry.parkedChildren = routes.filter((name) => byName.has(name) && byName.get(name).live === false).length
    entry.reasons = [{ kind: 'router', text: hits[0].zh || hits[0].name }].concat(entry.reasons.filter((reason) => reason.kind !== 'router')).slice(0, 2)
    for (const row of hits) {
      if (named(row)) continue
      results.splice(results.indexOf(row), 1)
    }
  }
  return results
}

/**
 * 草稿和技能「常见说法」的最长连续相同片段（去空格标点、小写）。片段要能切出词或含 ≥2 个英文字母，
 * 免得「一下」「帮我」这类虚词凑数。至少 3 个字；得分 = (长度 − 2) × 1.5，最多 6。
 */
export function phraseHit(draft, phrases) {
  const norm = (text) => String(text || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
  // 只比草稿最后 PHRASE_TAIL 个字：说法对上的是人正在写的那句话。整篇长草稿逐段比会把主机卡上几十秒。
  const text = norm(draft).slice(-PHRASE_TAIL)
  if (text.length < 2) return null
  let best = ''
  for (const phrase of Array.isArray(phrases) ? phrases : []) {
    const target = norm(phrase).slice(0, PHRASE_TARGET_MAX)
    if (target.length <= best.length) continue
    // 从每个起点往后伸：片段的子串一定也在 target 里，所以先试「比当前最好长 1」，不在就换下一个起点。
    for (let i = 0; i + best.length < text.length; i += 1) {
      let end = i + best.length + 1
      if (!target.includes(text.slice(i, end))) continue
      while (end < text.length && target.includes(text.slice(i, end + 1))) end += 1
      const piece = text.slice(i, end)
      if (tokenize(piece).length || /[a-z]{2}/.test(piece)) best = piece
    }
  }
  // 两个字的片段已经按词匹配过了，再算一遍只是噪音（「时间」「视频」）；三个字起才算说法对上。
  if (Array.from(best).length < 3) return null
  return { text: best, value: Math.min(6, (Array.from(best).length - 2) * 1.5) }
}

/**
 * 专用对象有没有被提到：中文按子串，英文按整词（不区分大小写），去掉空格后比较，「Mod Organizer」也认「modorganizer」。
 * 返回命中的那个词，没有就返回空串。
 */
export function anchorHit(text, anchors) {
  const value = String(text || '').toLowerCase()
  const squeezed = value.replace(/\s+/g, '')
  for (const raw of Array.isArray(anchors) ? anchors : []) {
    for (const anchor of anchorVariants(raw)) {
      if (matchAnchor(value, squeezed, anchor)) return String(raw)
    }
  }
  return ''
}

/**
 * 一个专用对象词的几种说法：原样；去掉末尾版本号（「上古卷轴5」→「上古卷轴」、「Godot 4.7」→「godot」）；
 * 多词英文名的第一个词（「Skyrim SE」→「skyrim」，只取 ≥4 个字母的，免得「Mod Organizer」退化成「mod」）。
 */
function anchorVariants(raw) {
  const anchor = String(raw || '').trim().toLowerCase()
  if (!anchor) return []
  const out = new Set([anchor])
  const unversioned = anchor.replace(/[\s.]*v?\d+(\.\d+)*$/, '').trim()
  if (unversioned.length >= 2) out.add(unversioned)
  const first = anchor.split(/\s+/)[0]
  if (/^[a-z]{4,}$/.test(first) && first !== anchor) out.add(first)
  return [...out]
}

function matchAnchor(value, squeezed, anchor) {
  if (/^[a-z0-9 .+#-]+$/.test(anchor)) {
    const key = anchor.replace(/[.+#-]/g, (ch) => '\\' + ch)
    if (new RegExp('(^|[^a-z0-9])' + key.replace(/ +/g, '\\s*') + '($|[^a-z0-9])').test(value)) return true
    // 长一点的英文名（≥5 个字母）也认去掉空格后的写法：「Mod Organizer」↔「modorganizer」；短词（mod）不这样做，免得撞上 model。
    return anchor.replace(/ +/g, '').length >= 5 && squeezed.includes(anchor.replace(/ +/g, ''))
  }
  return squeezed.includes(anchor.replace(/\s+/g, ''))
}
