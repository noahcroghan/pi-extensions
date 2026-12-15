---
"@shelken/pi-co-authored-by": minor
---

新增 `config.json`（全局 `{pi-agent-dir}/extensions/pi-co-authored-by/config.json`，项目 `.pi/extensions/pi-co-authored-by/config.json` 覆盖）：`generatedBy: false` 关闭 `Generated-By` trailer；`vendorCoAuthor: true` 让 Claude 模型用 `noreply@anthropic.com`（GitHub @claude）、OpenAI 模型用 `noreply@openai.com`（GitHub @codex）、Gemini 模型用 `200291788+gemini-code-assist@users.noreply.github.com`（GitHub @gemini-code-assist）。默认行为不变。
