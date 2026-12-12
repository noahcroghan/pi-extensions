import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { CONFIG_DIR_NAME, getAgentDir, isToolCallEventType, VERSION } from "@earendil-works/pi-coding-agent";
import {
	createCommitHookDirectory,
	removeCommitHookDirectory,
	wrapBashWithCommitHook,
} from "./commit.ts";
import {
	CONFIG_PATH_SEGMENTS,
	loadConfig,
	resolveCoAuthorEmail,
	resolveGeneratorName,
} from "./config.ts";
import { isGitCommitCommand } from "./git-commit.ts";

export default function (pi: ExtensionAPI) {
	let hooksDir: string | undefined;

	function ensureHooksDir(): string {
		hooksDir ??= createCommitHookDirectory();
		return hooksDir;
	}

	pi.on("session_start", async () => {
		ensureHooksDir();
	});

	pi.on("session_shutdown", async () => {
		removeCommitHookDirectory(hooksDir);
		hooksDir = undefined;
	});

	pi.on("tool_call", async (event, ctx) => {
		if (!isToolCallEventType("bash", event)) return;
		// 只包装直接执行的 git commit；其他命令原样放行，避免影响其他扩展
		if (!isGitCommitCommand(event.input.command)) return;

		const model = ctx.model;
		const modelName = model ? (model.name || `${model.provider}/${model.id}`) : "unknown";

		// 每次 commit 现读配置：文件很小，改配置无需 /reload
		const agentDir = getAgentDir();
		const config = loadConfig(
			join(agentDir, ...CONFIG_PATH_SEGMENTS),
			ctx.cwd ? join(ctx.cwd, CONFIG_DIR_NAME, ...CONFIG_PATH_SEGMENTS) : undefined,
		);
		const generatorName = resolveGeneratorName(CONFIG_DIR_NAME);
		const coAuthorEmail = resolveCoAuthorEmail(
			CONFIG_DIR_NAME,
			agentDir,
			config.vendorCoAuthor ? model : undefined,
		);

		event.input.command = wrapBashWithCommitHook(
			event.input.command,
			ensureHooksDir(),
			modelName,
			VERSION,
			{
				generatorName,
				coAuthorEmail,
				generatedBy: config.generatedBy,
			},
		);
	});
}
