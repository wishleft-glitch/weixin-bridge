# Weixin Bridge Paths

## Main directory

- `C:\Users\mss\Documents\myai\weixin-agent-demo`

## Public sender entrypoints

- `C:\Users\mss\Documents\myai\weixin-agent-demo\send-weixin-message.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\send-weixin-message.mjs`

## Bridge lifecycle scripts

- `C:\Users\mss\Documents\myai\weixin-agent-demo\start-codex-bridge.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\stop-codex-bridge.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\monitor-codex-bridge.ps1`

## Bridge logs

- `C:\Users\mss\Documents\myai\weixin-agent-demo\codex-bridge-logs\bridge.out.log`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\codex-bridge-logs\bridge.err.log`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\codex-bridge-logs\bridge-monitor.log`

## WeChat/OpenClaw state

- `C:\Users\mss\.openclaw\openclaw-weixin\accounts.json`
- `C:\Users\mss\.openclaw\openclaw-weixin\context-tokens.json`

## Reminder and watchdog tasks

- Keepalive reminder task: `Codex-Weixin-Keepalive-Reminder`
- Watchdog task: `Codex-Weixin-Bridge-Watchdog`

Related scripts:

- `C:\Users\mss\Documents\myai\weixin-agent-demo\show-weixin-keepalive-reminder.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\install-weixin-keepalive-reminder.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\remove-weixin-keepalive-reminder.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\install-codex-bridge-watchdog.ps1`
- `C:\Users\mss\Documents\myai\weixin-agent-demo\remove-codex-bridge-watchdog.ps1`

## Standard handoff snippet

Use this when another thread only needs the sender:

```text
WeChat sender entrypoint:
powershell -ExecutionPolicy Bypass -File C:\Users\mss\Documents\myai\weixin-agent-demo\send-weixin-message.ps1 --text "your message"

Outputs JSON. Exit code 0 means success. Exit code 7 means WeChat context expired; send any message to the WeChat bot first, then retry.
```
