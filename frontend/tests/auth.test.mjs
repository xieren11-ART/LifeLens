import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})
after(() => vite.close())
const auth = await vite.ssrLoadModule('/src/assistant/auth.ts')

test('login result in the URL becomes one plain notice, and the URL is cleaned', () => {
  assert.deepEqual(auth.authNotice('?view=app&zhihu=ok'), { kind: 'ok', text: auth.NOTICE_OK })
  assert.equal(auth.authNotice('?view=app&zhihu=error&reason=denied').kind, 'error')
  assert.match(auth.authNotice('?view=app&zhihu=error&reason=denied').text, /取消.*授权/)
  assert.match(auth.authNotice('?zhihu=error&reason=token_rejected').text, /回调地址/)
  assert.match(auth.authNotice('?zhihu=error&reason=unknown_code').text, /没有完成/)
  assert.equal(auth.authNotice('?view=app'), null)
  assert.equal(auth.authNotice(''), null)

  assert.equal(auth.clearNotice('?view=app&zhihu=ok'), '?view=app')
  assert.equal(auth.clearNotice('?zhihu=error&reason=denied'), '')
  assert.equal(auth.clearNotice('?view=app'), '')
})

test('names fall back to a neutral label and are trimmed', () => {
  assert.equal(auth.displayName({ name: '  谢豪杰 ' }), '谢豪杰')
  assert.equal(auth.displayName({ name: '' }), '知乎用户')
  assert.equal(auth.displayName(null), '知乎用户')
})

test('only titled rows with http links survive parsing', () => {
  const items = auth.parseItems({
    items: [
      { type: 'answer', title: ' 新加坡租房押金 ', summary: '留意押金', url: 'https://www.zhihu.com/answer/1' },
      { type: 'article', title: '', url: 'https://www.zhihu.com/p/2' },
      { type: 'article', title: '坏链接', url: 'javascript:alert(1)' },
      null,
      'not-an-object',
    ],
  })
  assert.deepEqual(items, [
    { type: 'answer', title: '新加坡租房押金', summary: '留意押金', url: 'https://www.zhihu.com/answer/1', author: '' },
    { type: 'article', title: '坏链接', summary: '', url: '', author: '' },
  ])
  assert.deepEqual(auth.parseItems(null), [])
  assert.deepEqual(auth.parseItems({ items: 'nope' }), [])
})

test('the browser never builds an authorize URL or touches a token', () => {
  assert.match(auth.LOGIN_PATH, /^\/api\/auth\/zhihu\/start$/)
  assert.match(auth.LOGOUT_PATH, /^\/api\/auth\/zhihu\/logout$/)
  const source = auth.authNotice.toString() + auth.readContents.toString() + auth.startLogin.toString()
  assert.doesNotMatch(source, /access_token|app_key|app_id/i)
})
