/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const inject = ['appReady', 'appExit', 'localHarnessWorkbench', 'tools']

export function apply(ctx) {
  let pending
  ctx.effect(() => async () => { await pending })
  ctx.appReady.onReady(() => {
    pending = runProbe(ctx)
    void pending.then(code => ctx.appExit(code), error => {
      process.stderr.write(JSON.stringify({ event: 'probe-error', error: error.stack }) + '\n')
      ctx.appExit(1)
    })
  })
}

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function runProbe(ctx) {
  const {
    SOURCE_ROOT: sourceRoot, PLUGIN_UPDATE_PROBE_ROOT: root, PLUGIN_UPDATE_PROBE_MODE: mode,
    PLUGIN_UPDATE_PROBE_PROFILE: profileName, PLUGIN_UPDATE_PROBE_NEW_ARCHIVE: newArchive,
    PLUGIN_UPDATE_PROBE_OLD_VERSION: oldVersion, PLUGIN_UPDATE_PROBE_NEW_VERSION: newVersion,
  } = process.env
  assert.ok(root && (mode === 'update' || mode === 'restart'))
  const report = { mode, passed: false, pid: process.pid }
  const name = '@local/dsh-harness-delegation'
  const directory = join(root, 'updates')
  try {
    const profile = ctx.get('profileContext')
    const home = join(root, 'home')
    const profileDir = join(home, 'profiles', profileName)
    assert.equal(profile?.name, profileName)
    assert.equal(await realpath(profile.home), home)
    assert.equal(await realpath(profile.dir), profileDir)
    assert.equal(ctx.get('hmr'), undefined)
    assert.equal(ctx.get('webServer'), undefined)
    const runtime = ctx.get('localHarnessRuntime')
    assert.ok(runtime?.generation && runtime.controller, 'installed delegation runtime did not load')
    assert.ok(ctx.tools.get('harness_session'), 'installed delegation tool did not load')

    const installedManifest = join(profileDir, 'node_modules', name, 'package.json')
    const installed = await readJson(installedManifest)
    assert.equal(installed.name, name)
    assert.equal(installed.version, mode === 'update' ? oldVersion : newVersion)
    report.loadedVersion = installed.version

    const { createProfilePluginInstaller } = await import(pathToFileURL(join(sourceRoot, 'profile-plugin-installer.js')).href)
    const { installer, reason } = createProfilePluginInstaller(ctx, { directory, currentVersion: installed.version })
    assert.ok(installer, reason)
    report.recovery = installer.recovery()
    assert.equal(report.recovery, null)

    if (mode === 'update') {
      const { createPluginUpdates } = await import(pathToFileURL(join(sourceRoot, 'plugin-updates.js')).href)
      const bytes = await readFile(newArchive)
      const release = {
        name, version: newVersion, platform: process.platform, arch: process.arch,
        size: bytes.length, sha256: sha256(bytes), releaseNotes: 'Local installed update fixture',
      }
      const provider = {
        async check({ signal }) {
          signal.throwIfAborted()
          return release
        },
        async download({ release: selected, destination, signal }) {
          signal.throwIfAborted()
          assert.deepEqual(selected, release)
          await copyFile(newArchive, destination)
          signal.throwIfAborted()
        },
      }
      const updates = createPluginUpdates({ directory, currentVersion: installed.version, provider, installer, timeoutMs: 75_000 })
      updates.start('check', updates.view().revision)
      await updates.drain()
      report.check = updates.view()
      assert.equal(report.check.operation?.phase, 'succeeded')
      assert.equal(report.check.latest?.version, newVersion)
      assert.equal(report.check.updateAvailable, true)

      updates.start('start', report.check.revision)
      await updates.drain()
      report.update = updates.view()
      report.receipt = await readJson(join(directory, 'desktop-install.json')).catch(error => {
        if (error.code !== 'ENOENT') throw error
        return null
      })
      assert.equal(report.update.operation?.phase, 'restart-required')
      assert.equal(report.update.installation?.application, 'restart-required')
      assert.equal(report.update.installation?.version, newVersion)
      assert.equal(report.receipt?.application, 'restart-required')
      assert.equal(report.receipt?.version, newVersion)
      const replaced = await readJson(installedManifest)
      assert.equal(replaced.name, name)
      assert.equal(replaced.version, newVersion)
      report.installedVersion = replaced.version

      const releaseDir = join(directory, 'releases', newVersion)
      const operations = await readdir(releaseDir)
      assert.equal(operations.length, 1)
      const retained = join(releaseDir, operations[0], 'plugin.tgz')
      assert.equal(sha256(await readFile(retained)), release.sha256)
      assert.equal((await readdir(directory)).some(entry => entry.startsWith('plugin-update-')), false)
      report.retainedArchive = retained
      report.sha256 = release.sha256
    }
    report.passed = true
  } catch (error) {
    report.error = error.stack
  }
  await writeFile(join(root, mode + '.json'), JSON.stringify(report, null, 2) + '\n')
  process.stdout.write(JSON.stringify({ event: 'probe', ...report }) + '\n')
  return report.passed ? 0 : 1
}
