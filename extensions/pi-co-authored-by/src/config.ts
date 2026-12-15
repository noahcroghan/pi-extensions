import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import * as Value from "typebox/value";

export const DEFAULT_CO_AUTHOR_EMAIL = "noreply@pi.dev";

/** Anthropic 官方 noreply 地址：GitHub 关联到 @claude，与 Claude Code 默认一致。 */
export const ANTHROPIC_CO_AUTHOR_EMAIL = "noreply@anthropic.com";
/** OpenAI 官方 noreply 地址：GitHub 关联到 @codex，与 Codex CLI 默认一致。 */
export const OPENAI_CO_AUTHOR_EMAIL = "noreply@openai.com";
/** Gemini Code Assist 机器人的 GitHub noreply 地址：GitHub 关联到 @gemini-code-assist。 */
export const GEMINI_CO_AUTHOR_EMAIL = "200291788+gemini-code-assist@users.noreply.github.com";

/** 插件配置文件相对 agent 目录（全局）或 `<cwd>/.pi`（项目）的路径。 */
export const CONFIG_PATH_SEGMENTS = ["extensions", "pi-co-authored-by", "config.json"] as const;

export type CoAuthoredByConfig = {
	/** 是否写 `Generated-By: pi <version>` trailer。 */
	generatedBy: boolean;
	/** 识别出 Claude / OpenAI / Gemini 模型时，Co-Authored-By 用厂商 noreply 邮箱。 */
	vendorCoAuthor: boolean;
};

export const DEFAULT_CONFIG: CoAuthoredByConfig = {
	generatedBy: true,
	vendorCoAuthor: false,
};

export type ModelIdentity = {
	provider?: string;
	id?: string;
};

export function resolveGeneratorName(configDirName?: string | null): "omp" | "pi" {
	return configDirName === ".omp" ? "omp" : "pi";
}

// 外层只要求是对象；字段逐项校验，类型不对的字段单独忽略，其余字段照常生效
const configLayerSchema = Type.Object({
	generatedBy: Type.Optional(Type.Unknown()),
	vendorCoAuthor: Type.Optional(Type.Unknown()),
});
const booleanSchema = Type.Boolean();

type ConfigLayer = Partial<CoAuthoredByConfig>;

function readConfigLayer(path: string | undefined): ConfigLayer {
	if (!path) return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return {};
	}
	if (!Value.Check(configLayerSchema, parsed)) return {};
	const layer = Value.Parse(configLayerSchema, parsed);
	return {
		generatedBy: Value.Check(booleanSchema, layer.generatedBy) ? layer.generatedBy : undefined,
		vendorCoAuthor: Value.Check(booleanSchema, layer.vendorCoAuthor) ? layer.vendorCoAuthor : undefined,
	};
}

/**
 * 读取全局与项目配置，项目覆盖全局，字段级合并。
 * 文件缺失、JSON 损坏或字段类型不对时忽略该层/该字段，不抛错。
 */
export function loadConfig(globalPath: string | undefined, projectPath?: string): CoAuthoredByConfig {
	const config = { ...DEFAULT_CONFIG };
	for (const layer of [readConfigLayer(globalPath), readConfigLayer(projectPath)]) {
		config.generatedBy = layer.generatedBy ?? config.generatedBy;
		config.vendorCoAuthor = layer.vendorCoAuthor ?? config.vendorCoAuthor;
	}
	return config;
}

const OPENAI_PROVIDERS = new Set(["openai", "openai-codex", "azure-openai-responses"]);
const GOOGLE_PROVIDERS = new Set(["google", "google-vertex", "google-gemini-cli", "google-antigravity"]);

/**
 * 按模型识别厂商 noreply 邮箱；识别不了返回 undefined。
 * 先看 id（覆盖 Bedrock、OpenRouter、Copilot 等转售渠道），再看 provider。
 * gpt-oss / gemma 是开源权重、常由第三方托管，不算 Codex / Gemini。
 */
export function resolveVendorEmail(model: ModelIdentity | undefined): string | undefined {
	if (!model) return undefined;
	const provider = (model.provider ?? "").toLowerCase();
	const id = (model.id ?? "").toLowerCase();
	const name = id.split("/").at(-1) ?? id;

	if (/(^|[^a-z])claude([^a-z]|$)/.test(id) || provider === "anthropic") {
		return ANTHROPIC_CO_AUTHOR_EMAIL;
	}
	if (name.startsWith("gpt-oss")) return undefined;
	if (/^(gpt-|o[0-9]|codex|chatgpt)/.test(name) || OPENAI_PROVIDERS.has(provider)) {
		return OPENAI_CO_AUTHOR_EMAIL;
	}
	if (/(^|[^a-z])gemma([^a-z]|$)/.test(id)) return undefined;
	if (/(^|[^a-z])gemini([^a-z]|$)/.test(id) || GOOGLE_PROVIDERS.has(provider)) {
		return GEMINI_CO_AUTHOR_EMAIL;
	}
	return undefined;
}

/**
 * 解析 Co-Authored-By 邮箱，优先级：环境变量 > 厂商邮箱（传入 vendorModel 且识别成功）> 宿主配置文件 > 默认。
 * agentDir 由宿主 API（getAgentDir()）注入，绝不自行拼接硬编码宿主路径。
 * 任何缺失或解析失败均平滑回退，不抛错。
 */
export function resolveCoAuthorEmail(
	configDirName: string | null | undefined,
	agentDir: string,
	vendorModel?: ModelIdentity,
): string {
	const envEmail = process.env.PI_CO_AUTHORED_BY_EMAIL || process.env.CO_AUTHORED_BY_EMAIL;
	if (envEmail?.trim()) return envEmail.trim();

	const vendorEmail = resolveVendorEmail(vendorModel);
	if (vendorEmail) return vendorEmail;

	const filename =
		configDirName === ".omp" ? "config.yml" : configDirName === ".pi" ? "settings.json" : null;
	if (!filename) return DEFAULT_CO_AUTHOR_EMAIL;

	try {
		const text = readFileSync(join(agentDir, filename), "utf8");
		const match = text.match(/coAuthor[\s\S]*?email["':\s]+([^\s"',}]+)/);
		return match?.[1]?.trim() || DEFAULT_CO_AUTHOR_EMAIL;
	} catch {
		return DEFAULT_CO_AUTHOR_EMAIL;
	}
}
