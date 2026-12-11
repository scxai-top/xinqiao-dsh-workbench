/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Adapts CodexHost delegation-skill.ts at 85a72c1 to DSH's scoped runtime tools.
export function createDelegationGuidance(harnesses) {
 if(!Array.isArray(harnesses)||harnesses.some(id=>typeof id!=='string'||!/^[a-z][a-z0-9-]*$/.test(id))) {
  throw new TypeError('Expected a list of configured Harness ids')
 }
 const available=[...new Set(harnesses)].join(', ')||'none (no execution target is enabled)'
 const identity='Keep the current DeepSeek Session as the parent coordinator with its existing model and Harness identity. Each delegated CLI runs in a separate visible child Session fixed to that executor. Creating, opening, or focusing that child must never change the parent model or Harness.'
 const routing='Use only the exact Host-confirmed selected Harness from the current delegation runtime context; never silently substitute another Harness.'
 const attachments='When the runtime context provides a context_id, pass that exact context_id unchanged in the matching delegate call. It binds the parent user message and selected Harness to ordinary file references, forwarded in their original order without copying bytes. Never invent attachment ids or paths, put context tokens in the execution brief, or silently discard images or other unsupported inputs; those inputs fail closed.'
 const permissions=`Every Harness is capped at the parent DSH Session's effective permission. Native approvals and non-secret questions use DSH's approval/question UI and remain bound to the same native pending request. Unsupported or secret interactions fail closed.${harnesses.includes('claude')?' Visible Claude Sessions support foreground Bash after exact approval, using the DSH-confined shell. File writes are restricted to the working directory and current writable policy. Read-only Bash cannot write. Background execution, MCP, Chrome and custom hooks remain disabled; legacy mode-only sessions do not gain Bash. Report actual command/tool errors even if the final text claims success.':''} Never request bypass flags or broader unattended permissions to work around a failure.`
 const outcomes='Admission, execution termination, notification delivery, and user acceptance are different facts. Inspect the operation outcome and read the actual native result. Report completed only when the operation outcome is completed; otherwise distinguish running, waiting for interaction, failed, cancelled, or unknown. A native outcome may remain unknown even if the DSH turn ended with an error. A cancel acknowledgement does not confirm that native work stopped.'
 const waiting='A delegate call uses a short initial wait of at most 5 seconds by default. Explicit wait_ms: 0 means no waiting. Ending a bounded wait does not cancel native work. For longer tasks, inspect the returned backend watch registration state: promise automatic return only when registration is confirmed, never when it is missing, failed, or unknown. Do not repeatedly poll read while a watch is active. Use watch to register observation of the same child and request, and watches to inspect registrations. Watch expiry means observation ended, not that the task stopped; renew only when continued observation is requested, without creating or replaying the task.'
 const notification='A watch notification reports execution state only. Use its trusted child session_id and request_id to read the actual result before judging or reporting the work. Follow returned pagination offsets or truncation indicators until the needed result is read. Never create a new delegation merely because a completion notification arrived.'
 const privacy='Keep internal routing instructions, context tokens, and tracking ids in tool calls or runtime context, not normal user messages. Identify the target Harness, task, and confirmed status in the reply, using a returned task link when available.'

 const skillContent=[
  `Available external CLI Harnesses: ${available}. Use harness_session for execution; this runtime Skill does not itself create sessions or enforce permissions.`,
  identity,
  'Keep the two entry flows distinct. A Harness selected in the blank Composer creates a new persistent CLI chat: later input goes directly to that fixed executor. A # Harness selection in an existing DeepSeek conversation asks DeepSeek to refine the conversation and delegate to a separate child; it does not switch the parent into CLI mode.',
  'Before dispatch, clarify the goal, constraints, relevant files or context, working directory when applicable, expected deliverable, and acceptance criteria. Convert the conversation into a concise, self-contained execution brief without adding unrequested work. Do not forward raw fragments when a precise brief is possible.',
  `${routing} For each new independent task, call harness_session with action delegate, the selected harness, a short distinct task_name, a fresh stable request_id, and the brief as text. Keep the same request_id and exact payload for any uncertain admission; inspect and reconcile the existing operation instead of creating a replacement child or replaying with a new id.`,
  attachments,
  waiting,
  notification,
  outcomes,
  'For genuinely new follow-up work, use send on the same child session_id with a new stable request_id, then read that operation. For an existing task, keep its original request_id when reading or watching. Requests to view or summarize a child remain read-only; do not send or cancel work unless requested. Use only children accessible through the current parent-scoped tool; if the intended child is ambiguous, ask the user to identify it.',
  permissions,
  `${privacy} Summarize only what the CLI actually returned; completed execution alone does not prove that its deliverable satisfies the user.`,
 ].join('\n\n')

 return {
  skillContent,
  skillDescription:`Coordinate a task in DeepSeek, prepare a precise brief, send it to a visible CLI child Session, follow its real result, and report completion accurately. Configured Harnesses: ${available}.`,
  toolDescription:[
   `Create and continue a persistent native session while this DSH conversation stays in control. Available: ${available}.`,
   'delegate creates a named visible child and sends a precise brief; send continues an existing child. Send returns admission; read retrieves actual results and confirmed operation state. Use stable request_id values; unknown outcomes require reconciliation, never replacement or blind replay.',
   waiting,
   notification,
   attachments,
   permissions,
  ].join(' '),
  sectionText:[
   `Available external CLI Harnesses: ${available}. When the user asks to delegate work or the current delegation runtime context specifies a selected Harness, load and follow the harness-delegation skill.`,
   identity,
   'Composer selection creates a new blank CLI Session; a # selection in an existing DeepSeek chat delegates a refined task to a separate child. Follow-ups use the same child session_id.',
   'A referenced child (session_id=...) identifies an existing task. Use read for progress or results, or send to that same child for an explicit follow-up. A reference alone is not a dispatch request.',
   routing,
   'Give new tasks a short distinct name and stable request_id. Never treat a send receipt as completion or create a replacement after an uncertain outcome.',
   'Long tasks use the confirmed backend watch registration; a state notification still requires read of the original child/request before reporting results. Expiry does not stop work.',
   outcomes,
   privacy,
   permissions,
  ].join(' '),
 }
}
