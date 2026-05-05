---
name: weixin-bridge
description: Send text, images, videos, and files through the local WeChat Codex bridge on this machine. Use when a request mentions WeChat notifications, proactive messages, report delivery, bridge status, context-token expiry, watchdog recovery, or handing the local WeChat bridge path and calling convention to another thread or automation.
---

# Weixin Bridge

## Overview

Use the local WeChat bridge installed under `C:\Users\mss\Documents\myai\weixin-agent-demo`.

Trigger this skill when the task is any of:

- Send a proactive WeChat message from a thread or automation
- Send a report image, video, or file to WeChat
- Check whether the WeChat bridge is online
- Restart the bridge or explain how to restart it
- Hand off the correct calling convention to another thread

## Quick Start

Default to the PowerShell wrapper:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\mss\Documents\myai\weixin-agent-demo\send-weixin-message.ps1 --text "Task complete"
```

For richer payloads, use:

- `--image <path-or-url>`
- `--video <path-or-url>`
- `--file <path>`
- `--file-name <name>`
- `--text-file <path>`
- `--stdin`
- `--json <path>`
- `--json-stdin`
- `--account <id>`
- `--route-tag <tag>`
- `--require-recent-context-minutes <n>`

Treat `send-weixin-message.ps1` as the public entrypoint. Use `send-weixin-message.mjs` only when you specifically need the Node entry.

## Send Workflow

1. Assume the bridge should already be running.
2. Call `send-weixin-message.ps1`.
3. Read the JSON result and exit code.
4. If the result is `WECHAT_CONTEXT_EXPIRED` or exit code `7`, tell the user to send any message to the WeChat bot, then retry.
5. If sending fails for another reason, inspect the bridge logs before changing scripts.

## Bridge Health Workflow

Check whether the bridge process is running with a PowerShell process query that matches:

- `weixin-acp ... start -- ... codex-acp.cmd`

If the bridge is down, restart it with:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\mss\Documents\myai\weixin-agent-demo\start-codex-bridge.ps1
```

To stop it cleanly:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\mss\Documents\myai\weixin-agent-demo\stop-codex-bridge.ps1
```

The machine also has a watchdog task that checks the bridge every 5 minutes and restarts it if needed. If a user reports that WeChat stopped replying, confirm the current process state and recent watchdog log entries before changing scripts.

## Result Handling

The sender returns JSON and a meaningful exit code.

Use this mapping:

- `0`: success
- `2`: invalid arguments
- `3`: account not found
- `4`: account config invalid
- `5`: input read failed
- `6`: send failed
- `7`: WeChat context expired or stale

When exit code `7` happens, the bridge is usually fine; the cached WeChat context is stale or missing. Ask the user to send any message to the bot in WeChat, then retry.

## Context Freshness Rule

Proactive sending depends on the cached WeChat `context_token`.

Important facts:

- The token cache lives at `C:\Users\mss\.openclaw\openclaw-weixin\context-tokens.json`
- A user must have messaged the bot recently enough for the cached context to still be valid
- If needed, the sender can enforce freshness with `--require-recent-context-minutes <n>`

Do not promise that proactive sends can work forever without recent inbound WeChat messages.

## Paths And Logs

Use [references/paths.md](references/paths.md) for the canonical paths, scripts, logs, and task names.

Load it when:

- You need to hand off the bridge to another thread
- You need exact file paths
- You need to inspect watchdog or keepalive setup
- You need to explain the system succinctly to another agent or automation

## What Not To Assume

- Do not assume proactive WeChat sending works without a recent inbound WeChat message.
- Do not assume the current Codex desktop thread shares context with the WeChat bridge session.
- Do not change bridge scripts before checking process state and recent logs.
