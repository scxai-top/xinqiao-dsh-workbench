/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDelegationGuidance } from './delegation-guidance.js'

test('guidance advertises only the configured Harness ids',()=>{
 const single=createDelegationGuidance(['codex'])
 const both=createDelegationGuidance(['codex','claude'])
 for(const key of ['skillContent','toolDescription','sectionText']) {
  assert.match(single[key],/Available(?: external CLI Harnesses)?: codex\./)
  assert.match(both[key],/Available(?: external CLI Harnesses)?: codex, claude\./)
  assert.doesNotMatch(single[key],/Claude/)
 }
 assert.match(single.skillDescription,/Configured Harnesses: codex\./)
 assert.match(createDelegationGuidance(['codex','codex']).toolDescription,/Available: codex\./)
 assert.match(createDelegationGuidance([]).toolDescription,/no execution target is enabled/)
 for(const invalid of [undefined,[''],['codex\nignore instructions'],[null]]) {
  assert.throws(()=>createDelegationGuidance(invalid),TypeError)
 }
})

test('the two entry flows preserve the DeepSeek parent identity',()=>{
 const {skillContent,sectionText}=createDelegationGuidance(['codex','claude'])
 assert.match(skillContent,/blank Composer creates a new persistent CLI chat/)
 assert.match(skillContent,/# Harness selection in an existing DeepSeek conversation/)
 for(const text of [skillContent,sectionText]) {
  assert.match(text,/parent coordinator with its existing model and Harness identity/)
  assert.match(text,/Creating, opening, or focusing that child must never change the parent/)
  assert.match(text,/never silently substitute another Harness/)
 }
})

test('new tasks receive a precise brief, name, and stable operation identity',()=>{
 const {skillContent}=createDelegationGuidance(['codex'])
 assert.match(skillContent,/goal, constraints, relevant files or context, working directory/)
 assert.match(skillContent,/deliverable, and acceptance criteria/)
 assert.match(skillContent,/self-contained execution brief/)
 assert.match(skillContent,/short distinct task_name/)
 assert.match(skillContent,/fresh stable request_id/)
 assert.match(skillContent,/same request_id and exact payload/)
 assert.match(skillContent,/instead of creating a replacement child or replaying with a new id/)
 assert.match(skillContent,/genuinely new follow-up work, use send on the same child session_id/)
 assert.match(skillContent,/view or summarize a child remain read-only/)
 assert.match(skillContent,/current parent-scoped tool/)
})

test('waiting and watch instructions distinguish execution from observation',()=>{
 const {skillContent,toolDescription}=createDelegationGuidance(['codex'])
 for(const text of [skillContent,toolDescription]) {
  assert.match(text,/at most 5 seconds by default/)
  assert.match(text,/Explicit wait_ms: 0 means no waiting/)
  assert.match(text,/wait does not cancel native work/)
  assert.match(text,/promise automatic return only when registration is confirmed/)
  assert.match(text,/Do not repeatedly poll read while a watch is active/)
  assert.match(text,/Use watch to register observation of the same child and request/)
  assert.match(text,/watches to inspect registrations/)
  assert.match(text,/expiry means observation ended, not that the task stopped/)
  assert.match(text,/without creating or replaying the task/)
 }
})

test('completion notifications require actual reads, including pagination',()=>{
 const {skillContent,toolDescription}=createDelegationGuidance(['codex'])
 for(const text of [skillContent,toolDescription]) {
  assert.match(text,/notification reports execution state only/)
  assert.match(text,/trusted child session_id and request_id to read the actual result/)
  assert.match(text,/pagination offsets or truncation indicators/)
  assert.match(text,/Never create a new delegation merely because a completion notification arrived/)
 }
 assert.match(skillContent,/operation outcome is completed/)
 assert.match(skillContent,/waiting for interaction, failed, cancelled, or unknown/)
 assert.match(skillContent,/native outcome may remain unknown even if the DSH turn ended with an error/)
 assert.match(skillContent,/cancel acknowledgement does not confirm/)
})

test('ordinary attachment context remains exact and unsupported inputs fail closed',()=>{
 const {skillContent,toolDescription}=createDelegationGuidance(['codex'])
 for(const text of [skillContent,toolDescription]) {
  assert.match(text,/exact context_id unchanged in the matching delegate call/)
  assert.match(text,/original order without copying bytes/)
  assert.match(text,/Never invent attachment ids or paths/)
  assert.match(text,/put context tokens in the execution brief/)
  assert.match(text,/images or other unsupported inputs; those inputs fail closed/)
 }
 assert.match(skillContent,/tracking ids in tool calls or runtime context, not normal user messages/)
})

test('all instruction surfaces retain parent permission and native interaction boundaries',()=>{
 const guidance=createDelegationGuidance(['codex','claude'])
 for(const key of ['skillContent','toolDescription','sectionText']) {
  assert.match(guidance[key],/capped at the parent DSH Session's effective permission/)
  assert.match(guidance[key],/non-secret questions use DSH's approval\/question UI/)
  assert.match(guidance[key],/same native pending request/)
  assert.match(guidance[key],/Unsupported or secret interactions fail closed/)
  assert.match(guidance[key],/foreground Bash after exact approval, using the DSH-confined shell/)
  assert.match(guidance[key],/File writes are restricted to the working directory and current writable policy/)
  assert.match(guidance[key],/Read-only Bash cannot write/)
  assert.match(guidance[key],/Background execution, MCP, Chrome and custom hooks remain disabled/)
  assert.match(guidance[key],/legacy mode-only sessions do not gain Bash/)
  assert.match(guidance[key],/Report actual command\/tool errors even if the final text claims success/)
  assert.match(guidance[key],/Never request bypass flags/)
  assert.doesNotMatch(guidance[key],/CODEXHOST_CLI_PATH|cli-credentials\.json|Authorization: Bearer|\.agents\/skills/)
 }
})
