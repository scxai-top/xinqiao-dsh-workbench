// Local transport peer only; no SSH connection or native Harness is launched.
let script = ''
for await (const chunk of process.stdin) script += chunk
if (!script.startsWith('printf "DSH_REMOTE_DIAG_V1\\n"') || !script.includes('codex --version')) process.exit(2)
if (process.env.DSH_REMOTE_FIXTURE_HOLD === '1') setInterval(() => {}, 1000)
else {
  process.stdout.write('DSH_REMOTE_DIAG_')
  process.stdout.write('V1\nLinux\nv24.2.1\ncodex-cli 0.166.0\n2.1.259 (Claude Code)\nDSH_REMOTE_DIAG_END\n')
}
