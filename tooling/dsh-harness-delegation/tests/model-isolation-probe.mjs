/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Real DSH factory; local mock backends; no CLI downloads or model runs. */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const inject = ['appReady', 'appExit', 'agents', 'sessions', 'approval',
  'sessionPersistence', 'sessionProjections', 'storageDomain', 'userQuestions']
export function apply(ctx) {
  let pending
  ctx.effect(() => async () => { await pending })
  ctx.appReady.onReady(() => {
    pending = probe(ctx)
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(error.stack + '\n'); ctx.appExit(1) })
  })
}
async function probe(ctx) {
  const root = process.env.MODEL_PROBE_ROOT, plugin = process.env.MODEL_PROBE_PLUGIN
  const { createWorkbenchAgentFactory } = await import(pathToFileURL(join(plugin, 'workbench-driver/index.mjs')).href)
  const { CLI_CATALOG } = await import(pathToFileURL(join(plugin, 'cli-catalog.js')).href)
  const report = { cases: [], opens: 0, runs: 0, passed: false }
  const native = Object.freeze({ provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'high' })
  const parent = await ctx.agents.create({ sessionId: 'model-parent', meta: { cwd: process.cwd() },
    setup(_scope, agent) { agent.model.select(native) } })
  const variants = [...CLI_CATALOG.map(row => ({ id: row.id })),
    { id: 'target-fast', fast: true }, { id: 'legacy-defaults', legacy: true },
    { id: 'legacy-no-defaults', legacy: true, empty: true }]
  try {
    for (const row of variants) {
      const selected = row.empty ? undefined : { provider: row.id, model: 'default',
        ...(row.fast ? { reasoningEffort: 'off', serviceTier: 'fast' } : {}) }
      const alternate = { provider: row.id, model: 'alternate', reasoningEffort: 'high', serviceTier: 'fast' }
      const models = { groups: [{ id: row.id, models: [
        { id: 'default', ...(row.fast ? { reasoning: { efforts: [{ id: 'off' }] }, fastServiceTier: 'fast' } : {}) },
        { id: 'alternate', reasoning: { efforts: [{ id: 'high' }] }, fastServiceTier: 'fast' },
      ] }] }
      let expected = selected
      const backend = { id: 'model-test-' + row.id, models, defaultSelection: selected,
        ...(!row.legacy ? { modelState: () => ({ models, defaultSelection: selected }) } : {}),
        validateSelection(value) { assert.deepEqual(value, expected) },
        async open(input) {
          report.opens++
          assert.deepEqual(input.selection, expected)
          return { reference: 'fixture-' + input.sessionId,
            run() { report.runs++; throw Error('Must not run model') }, async cancel() {}, async close() {} }
        } }
      const factory = await createWorkbenchAgentFactory(ctx, { backend })
      let owned
      const options = { sessionId: 'model-' + row.id, meta: { cwd: process.cwd() },
        agentOptions: Object.freeze({ ...native, serviceTier: 'priority', maxSteps: 7 }) }
      try {
        owned = await factory.createAgent(ctx, options)
        assert.deepEqual(owned.agent.model.current(), selected)
        assert.equal(owned.agent.options.maxSteps, 7)
        assert.equal(owned.agent.options.reasoningEffort, selected?.reasoningEffort)
        assert.equal(owned.agent.options.serviceTier, selected?.serviceTier)
        const before = owned.agent.model.current()
        assert.throws(() => owned.agent.model.select({ provider: 'other-cli', model: 'default' }))
        assert.deepEqual(owned.agent.model.current(), before)
        if (!row.legacy) {
          const opensBefore = report.opens
          await assert.rejects(factory.createAgent(ctx, { ...options, sessionId: options.sessionId + '-invalid',
            workbenchSelection: { provider: row.id, model: 'missing' } }), { code: 'WORKBENCH_MODEL_UNAVAILABLE' })
          assert.equal(report.opens, opensBefore)
          expected = alternate
          owned.agent.model.select(alternate)
          await ctx.sessions.flush(owned.agent.session)
          await owned.dispose(); owned = undefined
          owned = await factory.resume(ctx, { resumeSessionId: options.sessionId,
            agentOptions: options.agentOptions, workbenchSelection: alternate })
          assert.deepEqual(owned.agent.model.current(), alternate)
          // An actually retired saved model must still fail closed on recovery.
          owned.agent.session.append('model/selection', { provider: row.id, model: 'retired' })
          await ctx.sessions.flush(owned.agent.session)
          await owned.dispose(); owned = undefined
          const opensBeforeRestore = report.opens
          await assert.rejects(factory.resume(ctx, { resumeSessionId: options.sessionId,
            agentOptions: options.agentOptions }), { code: 'WORKBENCH_MODEL_UNAVAILABLE' })
          assert.equal(report.opens, opensBeforeRestore)
        }
        assert.deepEqual(parent.agent.model.current(), native)
        report.cases.push({ id: row.id, passed: true })
      } catch (error) { report.cases.push({ id: row.id, passed: false, error: error.code ?? error.message }); throw error }
      finally { await owned?.dispose(); await factory.dispose() }
    }
    report.passed = report.cases.every(row => row.passed)
    assert.equal(report.runs, 0)
    assert.equal(parent.agent.session.snapshotEvents().some(e => e.type === 'turn/start'), false)
  } finally {
    await parent.dispose()
    await writeFile(join(root, 'result.json'), JSON.stringify(report, null, 2))
  }
  assert.equal(report.passed, true)
  console.log(JSON.stringify(report))
}
