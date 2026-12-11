/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { WorkbenchCore } from '../../../workbench-host/core.js'

export const sharedNativeId = '11111111-1111-4111-8111-111111111111'

// Real Host transactions/routing; in-memory DSH persistence and native factories
// are controlled boundaries. No Driver, subprocess, personal history or model.
export function createImportHost() {
  const live = new Map(), logs = new Map(), mappings = new Map(), selections = new Map()
  const controls = new Map(), calls = [], listeners = new Set()
  const parent = { id: 'fixture-parent', session: { id: 'fixture-parent', preset: 'native',
    header: { cwd: '/fixture/project', agentPreset: 'native' }, events: [] },
    model: { current: () => ({ provider: 'deepseek', model: 'deepseek-fixture' }) } }
  live.set(parent.id, parent)
  const ctx = {
    on(name, callback) { const row = { name, callback }; listeners.add(row); return () => listeners.delete(row) },
    agents: { get: id => live.get(id), list: () => [...live.values()], isOwnedBy: () => false,
      turnBoundaryOf: () => ({ lastTurn: 0, openTurnStartSeq: null }) },
    sessions: {
      prepare: (id, options) => ({ id, header: options.meta, events: options.seed ?? [], preset: options.meta.agentPreset }),
      async flush(session) { logs.set(session.id, structuredClone(session)); return true },
    },
    sessionPersistence: { async open(id) {
      const stored = logs.get(id)
      if (!stored) throw Object.assign(Error('Missing fixture Session'), { name: 'SessionPersistenceNotFoundError' })
      return { header: stored.header, inheritedEventCount: 0,
        read: async () => ({ events: stored.events }), close: async () => {} }
    } },
    agentPresets: { presetForSession: session => session.preset,
      resolve: async id => ({ id }), list: async () => ['native', 'local-harness/codex', 'local-harness/claude'].map(id => ({ id })) },
    workspaceRegistry: { archivedSessionIds: [], list: () => [{ id: 'fixture-workspace', path: '/fixture/project', sessionIds: [parent.id] }] },
  }
  const store = rows => ({ get: id => rows.get(id), entries: () => rows.entries(),
    put: async (id, value) => { rows.set(id, structuredClone(value)) } })
  const core = new WorkbenchCore(ctx, { createScope: () => { throw Error('No fixture mount') }, scopeOf: () => undefined,
    selectionStore: store(selections), importStore: store(mappings) })
  const candidates = new Map()
  const key = (harnessId, id) => JSON.stringify([harnessId, id])
  for (const harnessId of ['codex', 'claude']) {
    const rows = Array.from({ length: 51 }, (_, i) => ({
      nativeSessionId: i === 0 ? sharedNativeId : harnessId === 'codex' ? `opaque.thread-${i + 1}`
        : `11111111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`,
      title: `Isolated ${harnessId} history ${i + 1}`, cwd: '/fixture/project',
      updatedAt: 1794614400100 - i, running: i === 0 ? null : i === 2,
    }))
    candidates.set(harnessId, rows)
    const make = async (_owner, options) => {
      const imported = options.workbenchImport
      const id = imported?.nativeRef.nativeSessionId
      const control = controls.get(key(harnessId, id)) ?? {}
      calls.push({ action: 'factory', harnessId, nativeSessionId: id, sessionId: options.sessionId })
      if (control.failFactory) throw Error('Controlled native factory failure; private locator')
      const session = ctx.sessions.prepare(options.sessionId, { meta: options.meta,
        seed: imported.history.map(message => ({ type: `${message.role}/message`, data: { text: message.text } })) })
      const model = { selected: options.workbenchSelection ?? { provider: harnessId, model: 'fixture-model' },
        current: () => ({ ...model.selected }), select: selection => { model.selected = { ...selection } } }
      const agent = { id: session.id, session, model, status: 'idle', inbox: { nextTurn: [], nextStep: [] } }
      live.set(agent.id, agent)
      for (const row of listeners) if (row.name === 'session/created') row.callback(session)
      await options.setup?.({ agent }, agent)
      return { agent, dispose: async () => { live.delete(agent.id) } }
    }
    core.register({ id: harnessId, name: harnessId === 'codex' ? 'Codex' : 'Claude Code',
      presetId: `local-harness/${harnessId}`, ready: true, factory: { createAgent: make,
        resume: async () => { throw Error('Native cold restore is outside this UI fixture') } },
      models: { groups: [{ id: harnessId, models: [{ id: 'fixture-model' }] }] },
      sessionImport: {
        async listCandidates({ signal }) {
          calls.push({ action: 'list', harnessId })
          await controls.get(key(harnessId, 'list'))?.wait
          signal.throwIfAborted()
          return { ok: true, value: structuredClone(rows) }
        },
        async resolveCandidate(id, { signal }) {
          calls.push({ action: 'resolve', harnessId, nativeSessionId: id })
          const control = controls.get(key(harnessId, id)) ?? {}
          await control.wait
          signal.throwIfAborted()
          if (control.error) throw Object.assign(Error('PRIVATE native read error'), { code: control.error })
          const candidate = rows.find(row => row.nativeSessionId === id)
          if (!candidate || control.missing) return { ok: false, error: { code: 'sessionNotFound' } }
          return { ok: true, value: { candidate: { ...candidate, ...(control.busy ? { running: true } : {}) },
            nativeRef: { harnessId, nativeSessionId: id, formatVersion: 1 },
            history: [{ role: 'user', text: 'Synthetic historical prompt; never sent' }, { role: 'assistant', text: 'Synthetic historical answer' }],
            ...(harnessId === 'codex' ? { selection: { provider: 'codex', model: 'fixture-model' } } : {}),
          } }
        },
      },
    })
  }
  core.bindController({ create: async request => {
    await core.invokeFactory({}, 'createAgent', ctx, { sessionId: request.sessionId,
      meta: { cwd: request.cwd, agentPreset: request.agentPreset } })
    return { sessionId: request.sessionId }
  } })
  return { core, ctx, calls, candidates, mappings, logs, parent,
    control(harnessId, id, value) { controls.set(key(harnessId, id), value) },
    // UI workspace navigation boundary calls actual Host description/admission.
    async openSession(id) { await core.describe(id); await core.admit(id, () => {}) },
    async close() { await core.dispose() },
  }
}
