/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { writeFile, readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const inject = ['appReady', 'appExit', 'agents', 'sessions', 'agentPresets', 'agentDefaultModel', 'tools', 'skills', 'sandbox', 'sandboxPolicy', 'subprocess']

export function apply(ctx) {
  let pending
  ctx.effect(() => async () => { await pending })
  ctx.appReady.onReady(() => {
    pending = probe(ctx)
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1) })
  })
}

async function probe(ctx) {
  const mode = process.env.CANDIDATE_PROBE_MODE
  const sessionId = process.env.CANDIDATE_PROBE_SESSION
  const drivers = process.env.CANDIDATE_DRIVER_PROBE === '1'
  const workbench = ctx.get('localHarnessWorkbench')
  assert.equal(Boolean(workbench), mode !== 'uninstalled')
  assert.equal(ctx.get('webServer'), undefined)
  const preset = await ctx.agentPresets.resolve()
  assert.equal(preset.broken, undefined, JSON.stringify(preset))
  const selection = ctx.agentDefaultModel.currentSelection()
  assert.deepEqual(selection, { provider: 'deepseek-official', model: 'deepseek-flash' })
  if (workbench) {
    const installedRoot = join(process.env.CANDIDATE_PROBE_ROOT,
      'home/profiles/candidate-test/node_modules/@local/dsh-harness-delegation')
    const manifest = JSON.parse(await readFile(join(installedRoot, 'package.json'), 'utf8'))
    const managementModules = ['management.js', 'general-settings.js', 'plugin-updates.js',
      'usage-statistics.mjs', 'usage-source-io.mjs', 'usage-costs.mjs', 'usage-lifetime.mjs',
      'session-import-id.mjs', 'workbench-driver/codex-import-binding.mjs',
      'workbench-driver/codex-session-import.mjs', 'workbench-driver/harness-session-import.mjs']
    for (const file of managementModules) await import(pathToFileURL(join(installedRoot, file)).href)
    assert.equal(manifest.name, '@local/dsh-harness-delegation')
    assert.equal(typeof workbench.sessionImportSources, 'function')
    const sources = await workbench.sessionImportSources()
    assert.ok(Array.isArray(sources.harnesses))
    assert.ok(sources.harnesses.every(source => ['codex', 'claude'].includes(source.harnessId)))
    const roster = await workbench.describe()
    const { CLI_CATALOG } = await import(pathToFileURL(join(installedRoot, 'cli-catalog.js')).href)
    assert.deepEqual(roster.harnesses.map(item => item.id).sort(), ['native', ...CLI_CATALOG.map(item => item.id)].sort())
    for (const harness of roster.harnesses) {
      if (['native', 'codex', 'claude', 'qwen-code', 'kimi-code'].includes(harness.id)) {
        assert.equal(harness.available, drivers || !['qwen-code','kimi-code'].includes(harness.id))
      } else assert.equal(harness.available, false)
      if(harness.catalog) {
        assert.equal(harness.catalog.id,harness.id)
        assert.equal(harness.catalog.presetId,`local-harness/${harness.id}`)
        assert.equal('argv' in harness.catalog,false)
      }
    }
    const tool = ctx.tools.get('harness_session')
    assert.ok(tool)
    assert.ok(tool.parameters.properties.action.enum.includes('watch'))
    assert.ok(tool.parameters.properties.action.enum.includes('watches'))
    const skill = await ctx.skills.get('harness-delegation')
    assert.ok(skill)
  }
  const handle = mode !== 'create'
    ? await ctx.agents.resume({ resumeSessionId: sessionId })
    : await ctx.agents.create({
      sessionId,
      meta: { cwd: process.cwd() },
      setup(_scope, agent) { agent.model.select(selection) },
    })
  const agent = handle.agent
  if (workbench) {
    assert.ok(ctx.get('xinqiaoCampus'), 'Integrated campus service did not load')
    assert.ok(ctx.tools.get('campus_project'))
    assert.ok(ctx.tools.get('campus_collaboration'))
    assert.ok(await ctx.skills.get('campus-partner'))
    const projects=JSON.parse(await ctx.tools.get('campus_project').execute({action:'list'},{agent}))
    assert.deepEqual(projects.projects,[])
  } else assert.equal(ctx.get('xinqiaoCampus'),undefined)
  assert.equal(agent.status, 'idle')
  assert.deepEqual(agent.model.current(), { provider: 'deepseek-official', model: 'deepseek-flash' })
  if (workbench) {
    assert.equal((await workbench.identity(agent.id)).harnessId, 'native')
    // Read-only operation waits for the installed watch storage/service to initialize.
    const result = JSON.parse(await ctx.tools.get('harness_session').execute({ action: 'watches' }, { agent }))
    assert.deepEqual(result.watches, [])
  }
  await ctx.sessions.flush(agent.session)
  const reader = await ctx.get('sessionPersistence').open(agent.id, 'read')
  let events
  try { events = (await reader.read()).events } finally { await reader.close() }
  assert.equal(events.some(event => event.type === 'turn/start'), false)
  const registered = drivers ? await registeredDrivers(ctx, workbench, mode, selection, agent) : undefined
  let confinement
  if (workbench) {
    const { createTrustedCliExecution } = await import(pathToFileURL(join(
      process.env.CANDIDATE_PROBE_ROOT,
      'home/profiles/candidate-test/node_modules/@local/dsh-harness-delegation/workbench-driver/trusted-execution.mjs',
    )).href)
    const policy={...ctx.sandboxPolicy.resolve({session:agent.session}),mode:'workspace-write',workspaceRoot:process.cwd(),additionalWritableRoots:[]}
    const execution=createTrustedCliExecution({sandboxPolicy:{resolve:()=>policy},sandbox:ctx.sandbox})
    const invoke=async target=>{
      const prepared=await execution.prepare({session:agent.session,cwd:process.cwd(),
        argv:['/bin/sh','-c','printf confined > "$1"','sh',target]})
      const child=ctx.subprocess.spawn({argv:prepared.argv,cwd:process.cwd(),graceMs:1000,stdio:{stdin:'ignore',stdout:'pipe',stderr:{maxBytes:8192}}})
      child.stdout.resume()
      try {
        const result=await child.done
        assert.equal(await child.waitForExit(),true)
        return result.exitCode
      } finally {child.terminate();await prepared.close()}
    }
    const inside=join(process.cwd(),`confined-${mode}.txt`)
    assert.equal(await invoke(inside),0)
    assert.equal(await readFile(inside,'utf8'),'confined')
    const outside=join(process.env.CANDIDATE_PROBE_ROOT,`outside-${mode}.txt`)
    assert.notEqual(await invoke(outside),0)
    await assert.rejects(access(outside))
    policy.mode='read-only'
    const readonly=join(process.cwd(),`readonly-${mode}.txt`)
    assert.notEqual(await invoke(readonly),0)
    await assert.rejects(access(readonly))
    confinement={workspaceWrite:true,outsideDenied:true,readOnlyDenied:true,engine:'installed DSH sandbox',nativeHarnessTest:false}
    const persistence = ctx.get('sessionPersistence')
    const before = await persistence.stat(agent.id)
    assert.ok(before?.revision !== undefined)
    assert.equal((await persistence.stat(agent.id)).revision, before.revision)
    const { UsageStatistics } = await import(pathToFileURL(join(
      process.env.CANDIDATE_PROBE_ROOT,
      'home/profiles/candidate-test/node_modules/@local/dsh-harness-delegation/usage-statistics.mjs',
    )).href)
    let reads = 0
    const statistics = new UsageStatistics({
      sessionPersistence: {
        list: () => persistence.list(),
        stat: id => persistence.stat(id),
        open: (...args) => { reads++; return persistence.open(...args) },
      },
      environment: { HOME: join(process.env.CANDIDATE_PROBE_ROOT, 'user') },
    })
    assert.equal((await statistics.get()).reading.complete, true)
    assert.ok(reads > 0)
    const initialReads = reads
    assert.equal((await statistics.get({}, { refresh: true })).reading.complete, true)
    assert.equal(reads, initialReads, 'unchanged DSH revisions must reuse the parsed statistics')
  }
  await handle.dispose()
  assert.equal(ctx.agents.get(agent.id), undefined)
  const report = { passed: true, mode, sessionId, nativeModel: 'deepseek-flash', drivers: workbench ? ['codex', 'claude', ...(drivers?['qwen-code','kimi-code']:[])] : [], watchLoaded: Boolean(workbench), campusLoaded: Boolean(ctx.get('xinqiaoCampus')), noRealModelRequest: true, controlledNativeChild: drivers, registered,...(confinement?{confinement}:{}) }
  await writeFile(join(process.env.CANDIDATE_PROBE_ROOT, `${mode}.json`), JSON.stringify(report, null, 2))
  process.stdout.write(`CANDIDATE_INSTALLED_RESULT ${JSON.stringify(report)}\n`)
}

async function registeredDrivers(ctx, workbench, mode, parentSelection, parent) {
  const root = process.env.CANDIDATE_PROBE_ROOT, restore = mode === 'drivers-restore'
  const statePath = join(root, 'registered-references.json')
  const previous = restore ? JSON.parse(await readFile(statePath,'utf8')) : {}
  const reports = {}, references = {}
  for(const id of ['qwen-code','kimi-code']) {
    const sessionId = `registered-${id}`
    const adapter = workbench.core.adapters.get(id)
    assert.equal(typeof adapter.factory.createAgent,'function')
    if(id==='kimi-code') {
      assert.equal(typeof adapter.modelState,'function')
      assert.deepEqual(adapter.models.groups,[])
      assert.deepEqual(adapter.defaultSelection,{})
    } else assert.equal(adapter.modelState,undefined)
    if(restore) {
      const cold = await workbench.describe(sessionId)
      assert.equal(cold.session.harnessId,id)
      assert.deepEqual(cold.selected,previous[id].selected)
      assert.equal(ctx.agents.get(sessionId),undefined)
    }
    const handle = restore ? await ctx.agents.resume({resumeSessionId:sessionId})
      : await ctx.agents.create({sessionId,meta:{cwd:process.cwd(),agentPreset:`local-harness/${id}`}})
    const agent = handle.agent
    const reference = agent.record.reference
    if(restore)assert.equal(reference,previous[id].reference)
    const selected=agent.model.current()
    assert.equal(selected.provider,id)
    if(id==='qwen-code')assert.equal(selected.model,restore?'qwen-other':'qwen-max')
    if(id==='kimi-code')assert.equal(selected.model,'kimi.cmVsYXk')
    assert.equal((await workbench.describe(sessionId)).session.harnessId,id)
    if(!restore&&id==='qwen-code')await workbench.selectModel({sessionId,provider:id,model:'qwen-other'})
    for(let turn=0;turn<2;turn++) {
      const prior=agent.lastTurn
      agent.followup({content:[{type:'text',text:`registered ${mode} ${id} ${turn}`}],source:{kind:'user'}})
      const deadline=Date.now()+15000
      while(agent.lastTurn===prior||agent.status!=='idle') {
        if(agent.blocked)throw agent.blocked
        assert.ok(Date.now()<deadline,`${id} did not finish its controlled turn`)
        await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(agent.record.reference,reference)
      assert.deepEqual(parent.model.current(),parentSelection)
      const description=await workbench.describe(sessionId)
      assert.deepEqual(description.selected,agent.model.current())
    }
    references[id]={reference,selected:agent.model.current()}
    await ctx.sessions.flush(agent.session)
    await handle.dispose()
    const cold=await workbench.describe(sessionId)
    assert.deepEqual(cold.selected,references[id].selected)
    reports[id]={sameNativeReference:true,scoped:id==='kimi-code',twoControlledTurns:true,
      coldDescription:true,actualRegistration:true,productionSdkLoader:true,realDshSandbox:true}
  }
  await writeFile(statePath,JSON.stringify(references,null,2))
  assert.equal(parent.session.snapshotEvents().some(event=>event.type==='turn/start'),false)
  return reports
}
