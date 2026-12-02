import test from 'node:test'
import assert from 'node:assert/strict'
import { detectActions, findRouters, parseTagReply, suggestSkills, tagPrompt } from '../skill-suggest-core.js'

test('detectActions: Chinese colloquial verbs and English words map to fixed action ids', () => {
  assert.deepEqual([...detectActions('帮我审一下这个剧本的时间线')], ['审查'])
  assert.deepEqual([...detectActions('页面跑不起来了')], ['排错'])
  assert.deepEqual([...detectActions('please review and fix this')].sort(), ['审查', '排错'].sort())
  assert.equal(detectActions('你好').size, 0)
})

test('findRouters: needs many hyphenated sibling names AND self-described routing (or ≥20 names)', () => {
  const kids = ['film-acting', 'film-screenplay', 'film-synopsis', 'film-treatment', 'film-characters', 'film-worldbuild']
  const rows = kids.map((name) => ({ name, description: 'stage', body: 'x' }))
  const list = kids.map((name) => '`' + name + '`').join(' ')
  rows.push({ name: 'ai-film-router', description: 'Route a film project into one stage', body: list })
  // 结尾列了一串相关技能、但不自称分派的普通技能，不算总控
  rows.push({ name: 'horror-style', description: 'Horror art direction', body: 'Related: ' + list })
  const routers = findRouters(rows)
  assert.deepEqual([...routers.keys()], ['ai-film-router'])
  assert.equal(routers.get('ai-film-router').length, 6)
  // 名字只是更长名字的一部分时不算点名
  assert.equal(findRouters([{ name: 'meta-router-x', description: 'router', body: 'film-acting-extra' }, { name: 'film-acting', body: 'x' }], 1).size, 0)
})

test('parseTagReply: keeps only batch skills and known actions, tolerates prose around JSON', () => {
  const batch = [{ name: 'film-screenplay' }, { name: 'pdf' }]
  const reply = '好的：\n[{"name":"film-screenplay","action":["创作","飞行"],"major":"编剧","minor":["剧本","时间线"],"phrases":["帮我写剧本"]},{"name":"ghost","major":"x"}]'
  const out = parseTagReply(reply, batch)
  assert.equal(out.length, 1)
  assert.deepEqual(out[0].tags.action, ['创作'])
  assert.deepEqual(out[0].tags.minor, ['剧本', '时间线'])
  assert.deepEqual(parseTagReply('not json', batch), [])
  assert.match(tagPrompt(batch), /只输出 JSON/)
})

const base = (name, extra) => ({ name, zh: '', description: '', live: true, tokens: 100, group: 'ops', uses: 0, together: [], ...extra })

test('tags: action × domain match outranks a skill that only shares the domain', () => {
  const skills = [
    base('screenplay-writer', { description: 'Write screenplays', tags: { action: ['创作'], major: ['编剧'], minor: ['剧本'], phrases: ['帮我写个剧本'] } }),
    base('script-reviewer', { description: 'Review screenplays', tags: { action: ['审查'], major: ['编剧'], minor: ['剧本', '时间线'], phrases: ['帮我看看剧本有什么问题'] } }),
  ]
  const out = suggestSkills(skills, { draft: '帮我审一下剧本的时间线' })
  assert.equal(out[0].name, 'script-reviewer')
  assert.ok(out[0].reasons.some((reason) => reason.kind === 'tag'))
})

test('routers: a matching child is folded into its router unless the draft names the child', () => {
  const skills = [
    base('using-agent-skills', { description: 'Meta-skill that picks which skill applies', routes: ['debugging-and-error-recovery', 'test-driven-development'] }),
    base('debugging-and-error-recovery', { zh: '排错与恢复', description: 'Systematic debugging of errors', descriptionZh: '排查报错', live: false, movable: true }),
    base('test-driven-development', { description: 'Write tests first', live: false, movable: true }),
  ]
  const out = suggestSkills(skills, { draft: '页面报错了，帮我排查' })
  assert.equal(out[0].name, 'using-agent-skills')
  assert.equal(out[0].router, true)
  assert.equal(out[0].via[0].name, 'debugging-and-error-recovery')
  assert.equal(out[0].parkedChildren, 2)
  assert.equal(out[0].reasons[0].kind, 'router')
  assert.ok(!out.some((row) => row.name === 'debugging-and-error-recovery'))
  const named = suggestSkills(skills, { draft: '用 debugging-and-error-recovery 排查报错' })
  assert.ok(named.some((row) => row.name === 'debugging-and-error-recovery'))
})

test('routers: only absorb children from their own library; the most specific router wins', () => {
  const skills = [
    base('big-director', { lib: 'art', description: 'Coordinates everything', routes: ['level-platformer', 'paint-style', 'x-one', 'x-two', 'x-three'] }),
    base('game-router', { lib: 'game', description: 'Routes game work', routes: ['level-platformer', 'godot-export'] }),
    base('level-platformer', { lib: 'game', zh: '平台关卡', description: 'Platformer level design', descriptionZh: '平台跳跃关卡设计' }),
    base('godot-export', { lib: 'game', description: 'Export Godot builds' }),
    base('paint-style', { lib: 'art', description: 'Painterly art style' }),
  ]
  const out = suggestSkills(skills, { draft: '设计一个平台跳跃关卡' })
  assert.equal(out[0].name, 'game-router')
  assert.ok(!out.some((row) => row.name === 'big-director'))
})

test('phraseHit: matches colloquial phrasings across single Han characters, ignores filler', async () => {
  const { phraseHit } = await import('../skill-suggest-core.js')
  assert.deepEqual(phraseHit('这篇文章 AI 味太重了', ['帮我去掉AI味']), { text: 'ai味', value: 1.5 })
  assert.equal(phraseHit('帮我一下', ['帮我一下吧']), null)
  const skills = [
    base('game-ai', { description: 'Game AI behaviour trees', tags: { action: [], major: ['游戏AI'], minor: ['行为树'], phrases: ['让怪物追着玩家跑'] } }),
    base('less-ai-tone', { description: 'Remove AI tone from writing', tags: { action: ['修改'], major: ['文本润色'], minor: ['AI痕迹'], phrases: ['帮我去掉AI味', '这稿子一股机器味'] } }),
  ]
  assert.equal(suggestSkills(skills, { draft: '这篇文章 AI 味太重了' })[0].name, 'less-ai-tone')
})

test('parseTagReply: recovers complete objects from a code-fenced, truncated reply', () => {
  const batch = [{ name: 'a' }, { name: 'b' }]
  const reply = '```json\n[{"name":"a","action":["创作"],"major":"编剧","minor":["剧本"],"phrases":[]},{"name":"b","major":"x","phr'
  const out = parseTagReply(reply, batch)
  assert.deepEqual(out.map((row) => row.name), ['a'])
})

test('anchors: a product-specific skill needs its object mentioned; generic skills are unaffected', async () => {
  const { anchorHit } = await import('../skill-suggest-core.js')
  assert.equal(anchorHit('进上古卷轴就闪退', ['上古卷轴', 'Skyrim']), '上古卷轴')
  assert.equal(anchorHit('model 报错', ['mod']), '')
  assert.equal(anchorHit('Mod Organizer 2 报错', ['modorganizer']), 'modorganizer')
  assert.equal(anchorHit('用 C# 写', ['c#']), 'c#')
  const skills = [
    base('skyrim-mod-debug', { zh: '上古卷轴 Mod 排错', description: 'Debug Skyrim mod conflicts and crashes', tags: { action: ['排错'], major: ['游戏模组'], minor: ['冲突排查', '闪退日志'], phrases: ['进游戏就闪退怎么办'], anchors: ['上古卷轴', 'Skyrim', 'SKSE'] } }),
    base('debugging', { description: 'Systematic debugging of errors', tags: { action: ['排错'], major: ['程序调试'], minor: ['报错定位'], phrases: ['帮我找报错根源'], anchors: [] } }),
  ]
  assert.equal(suggestSkills(skills, { draft: '页面报错了，帮我排查一下' })[0].name, 'debugging')
  const skyrim = suggestSkills(skills, { draft: '上古卷轴进游戏就闪退，帮我排查' })
  assert.equal(skyrim[0].name, 'skyrim-mod-debug')
  assert.ok(skyrim[0].reasons.some((reason) => reason.kind === 'anchor'))
  // 最近的消息提到过也算
  assert.equal(suggestSkills(skills, { draft: '又闪退了，帮我排查', recent: ['我在玩上古卷轴'] })[0].name, 'skyrim-mod-debug')
})

test('anchorHit: tolerates version suffixes and accepts the first word of multi-word English names', async () => {
  const { anchorHit } = await import('../skill-suggest-core.js')
  const anchors = ['上古卷轴5', 'Skyrim SE', 'Mod Organizer 2']
  assert.equal(anchorHit('上古卷轴进游戏就闪退', anchors), '上古卷轴5')
  assert.equal(anchorHit('my skyrim crashes', anchors), 'Skyrim SE')
  assert.equal(anchorHit('mod 冲突', anchors), '')
  assert.equal(anchorHit('用 godot 做', ['Godot 4.7']), 'Godot 4.7')
})

test('phraseHit: finds the same longest shared piece, and a 4000-character draft stays fast', async () => {
  const { phraseHit } = await import('../skill-suggest-core.js')
  assert.equal(phraseHit('帮我去掉文章里的AI味', ['三层去AI味的写作清理']).text, 'ai味')
  assert.equal(phraseHit('帮我把视频剪成竖屏', ['把视频剪成竖屏短片']).text, '把视频剪成竖屏')
  assert.equal(phraseHit('一下', ['帮我一下']), null)
  const phrases = Array.from({ length: 8 }, (_, i) => '这是第' + i + '句很长的技能说明，讲的是怎么规划、审查和排错复杂的工程项目')
  const long = '我想把这个视频做成竖屏短片，然后加上字幕，再检查一下节奏是不是太慢了。'.repeat(120).slice(0, 4000)
  const started = performance.now()
  for (let i = 0; i < 300; i += 1) phraseHit(long, phrases)
  assert.ok(performance.now() - started < 1500, 'phrase matching for 300 skills on a long draft took too long')
})

test('queryTerms: 慢 / 卡 mean performance, but not in 卡通 or 打卡', async () => {
  const { queryTerms } = await import('../skill-suggest-core.js')
  const has = (text) => queryTerms(text).some(([term]) => term === 'performance')
  assert.ok(has('这个组件渲染太慢了'))
  assert.ok(!has('画一张卡通头像'))
  assert.ok(!has('每天打卡提醒'))
})
