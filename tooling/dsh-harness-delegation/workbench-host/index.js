/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { Service } from '@deepseek-ai/cordis'
import { createScope, scopeOf } from '@deepseek-ai/dsh-scope'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { WorkbenchCore } from './core.js'

const fileChangesDomain = defineDomain({
  name: 'local_harness_workbench_file_changes',
  version: 1,
  tables: {
    sessions: domainTable(z.object({
      harnessId: z.string().min(1),
      turns: z.array(z.object({
        turn: z.number().int().positive(),
        updatedAtMs: z.number().int().nonnegative(),
        status: z.enum(['running', 'completed', 'failed', 'cancelled']),
        items: z.array(z.object({
          itemId: z.string().min(1).max(256),
          status: z.enum(['inProgress', 'completed', 'failed', 'cancelled']),
          files: z.array(z.object({
            path: z.string().min(1).max(2048),
            pathKey: z.string().min(1).max(4096),
            kind: z.enum(['add', 'update', 'delete']),
            movePath: z.string().max(2048).optional(),
            diff: z.string().max(200000),
          })).max(100),
        })).max(100),
      })).max(50),
      truncated: z.boolean(),
    })),
  },
})

const modelSelections = defineDomain({ name: 'local_harness_workbench_models', version: 1, tables: {
  sessions: domainTable(z.object({ selections: z.record(z.string(), z.object({
    provider: z.string(), model: z.string(), reasoningEffort: z.string().optional(),
    serviceTier: z.enum(['priority']).nullable().optional(),
  })) })),
} })
const importedSessions = defineDomain({ name: 'local_harness_workbench_imports', version: 1, tables: {
  sessions: domainTable(z.object({
    harnessId: z.string(),
    nativeSessionId: z.string(),
    sessionId: z.string(),
    title: z.string().nullable(),
    cwd: z.string(),
    state: z.enum(['reserved', 'ready', 'unknown']),
  })),
} })
const usageRecords = defineDomain({ name: 'local_harness_workbench_usage', version: 1, tables: {
  sessions: domainTable(z.object({
    harnessId: z.string(),
    turns: z.array(z.object({
      turn: z.number().int().positive(),
      recordedAtMs: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative().optional(),
      outputTokens: z.number().int().nonnegative().optional(),
      cachedInputTokens: z.number().int().nonnegative().optional(),
      cacheWriteInputTokens: z.number().int().nonnegative().optional(),
      totalTokens: z.number().int().nonnegative().optional(),
      contextUsedTokens: z.number().int().nonnegative().optional(),
      contextWindowTokens: z.number().int().positive().optional(),
      timeToFirstOutputMs: z.number().int().nonnegative().optional(),
      outputTokensPerSecond: z.number().finite().nonnegative().optional(),
      totalCostUsd: z.number().finite().nonnegative().optional(),
      costSource: z.literal('native').optional(),
    })).max(1000),
    truncated: z.boolean().optional(),
  })),
} })

export default class LocalHarnessWorkbench extends Service {
  static inject = ['agents', 'sessions', 'agentPresets', 'sessionPersistence', 'workspaceRegistry', 'storageDomain']

  constructor(ctx) {
    super(ctx, 'localHarnessWorkbench')
    this.runtime = { ctx }
  }

  async [Service.init]() {
    const ctx = this.runtime.ctx
    const models = await ctx.storageDomain.open(modelSelections)
    let imports, usage, fileChanges
    try {
      imports = await ctx.storageDomain.open(importedSessions)
      usage = await ctx.storageDomain.open(usageRecords)
      fileChanges = await ctx.storageDomain.open(fileChangesDomain)
    } catch (error) {
      await Promise.allSettled([models.close(), imports?.close(), usage?.close(), fileChanges?.close()])
      throw error
    }
    this.runtime.core = new WorkbenchCore(ctx, { createScope, scopeOf, selectionStore: models.table('sessions'),
      importStore: imports.table('sessions'),
      usageStore: usage.table('sessions'),
      fileChangeStore: fileChanges.table('sessions'),
      error: (code, message, details = {}) => new RemoteError(`local-harness/${code}`, message, details),
    })
    ctx.effect(() => async () => {
      try { await this.runtime.core.dispose() }
      finally { await Promise.allSettled([models.close(), imports.close(), usage.close(), fileChanges.close()]) }
    })
  }

  get core() { return this.runtime.core }
  configureIdleRelease(settings) { return this.runtime.core.configureIdleRelease(settings) }
  loadedSessions() { return this.runtime.core.loadedSessions() }
  register(adapter) { return this.runtime.core.register(adapter) }
  describe(sessionId) { return this.runtime.core.describe(sessionId) }
  identity(sessionId) { return this.runtime.core.identity(sessionId) }
  usage(sessionId) { return this.runtime.core.usage(sessionId) }
  recordUsage(input) { return this.runtime.core.recordUsage(input) }
  fileChanges(sessionId) { return this.runtime.core.fileChanges(sessionId) }
  fileChange(sessionId, request) { return this.runtime.core.fileChange(sessionId, request) }
  recordFileChange(input) { return this.runtime.core.recordFileChange(input) }
  recordFileChangeTurn(input) { return this.runtime.core.recordFileChangeTurn(input) }
  switch(request) { return this.runtime.core.switch(request) }
  selectModel(request) { return this.runtime.core.selectModel(request) }
  listSessionImports(request) { return this.runtime.core.listSessionImports(request) }
  sessionImportSources() { return this.runtime.core.sessionImportSources() }
  importSession(request) { return this.runtime.core.importSession(request) }
}
