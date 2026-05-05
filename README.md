# weixin-bridge

`weixin-bridge` is a Codex skill for using a local WeChat bridge that is already installed on a Windows machine.

It is designed for setups where Codex can already talk to WeChat through a local `weixin-acp + codex-acp` bridge, and other threads or automations need a standard way to:

- send proactive WeChat notifications
- send images, videos, or files to WeChat
- check whether the bridge is online
- restart the bridge when it stops
- explain the local calling convention to another thread

## What This Repository Contains

- `SKILL.md`
  Main skill instructions and triggering guidance
- `agents/openai.yaml`
  UI-facing metadata for the skill
- `references/paths.md`
  Canonical paths, logs, scripts, and handoff snippet

## What This Skill Assumes

This skill assumes the target machine already has a local WeChat bridge installed.

In the author's setup, the bridge lives at:

```text
C:\Users\mss\Documents\myai\weixin-agent-demo
```

The default sender entrypoint used by the skill is:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\mss\Documents\myai\weixin-agent-demo\send-weixin-message.ps1 --text "Task complete"
```

## Typical Use Cases

- "Use $weixin-bridge to send a WeChat notification that the report is ready."
- "Use $weixin-bridge to send this PNG report to WeChat."
- "Use $weixin-bridge to check whether the local bridge is online."
- "Use $weixin-bridge to recover the bridge after WeChat stopped replying."

## Important Limitation

Proactive WeChat sending depends on a recent inbound WeChat message and a valid cached `context_token`.

If the sender returns `WECHAT_CONTEXT_EXPIRED` or exit code `7`, the user must first send any message to the WeChat bot, then retry.

## Validation

This skill was validated with the Codex skill validator:

```powershell
python C:\Users\mss\.codex\skills\.system\skill-creator\scripts\quick_validate.py .
```

## Notes

- This repository contains the skill only, not the full bridge implementation.
- Paths in the skill are machine-specific and should be adapted for another environment.
- Do not commit live tokens, account files, or runtime logs from the local bridge.
