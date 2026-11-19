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

test('routers: with tags on both sides, a child from an unrelated field is not absorbed', () => {
  const skills = [
    base('asset-director', { lib: 'game', description: 'Coordinates 3D asset work', routes: ['level-platformer', 'metal-shader'], tags: { action: ['规划'], major: ['3D建模'], minor: ['材质', '资产'], phrases: [] } }),
    base('level-platformer', { lib: 'game', zh: '平台关卡', description: 'Platformer level design', descriptionZh: '平台跳跃关卡设计', tags: { action: ['设计'], major: ['游戏设计'], minor: ['关卡'], phrases: [] } }),
    base('metal-shader', { lib: 'game', description: 'Metal material shader', tags: { action: ['生成'], major: ['3D建模'], minor: ['材质'], phrases: [] } }),
  ]
  assert.equal(suggestSkills(skills, { draft: '设计一个平台跳跃关卡' })[0].name, 'level-platformer')
  assert.equal(suggestSkills(skills, { draft: '做一个金属 metal 材质 shader' })[0].name, 'asset-director')
})

test('parseTagReply: recovers complete objects from a code-fenced, truncated reply', () => {
  const batch = [{ name: 'a' }, { name: 'b' }]
  const reply = '```json\n[{"name":"a","action":["创作"],"major":"编剧","minor":["剧本"],"phrases":[]},{"name":"b","major":"x","phr'
  const out = parseTagReply(reply, batch)
  assert.deepEqual(out.map((row) => row.name), ['a'])
})
