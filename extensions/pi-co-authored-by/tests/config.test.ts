import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ANTHROPIC_CO_AUTHOR_EMAIL,
	DEFAULT_CO_AUTHOR_EMAIL,
	DEFAULT_CONFIG,
	GEMINI_CO_AUTHOR_EMAIL,
	loadConfig,
	OPENAI_CO_AUTHOR_EMAIL,
	resolveCoAuthorEmail,
	resolveGeneratorName,
	resolveVendorEmail,
} from "../src/config.ts";

let tempAgentDir: string;

beforeEach(() => {
	tempAgentDir = mkdtempSync(join(tmpdir(), "pi-co-authored-by-agent-"));
	delete process.env.PI_CO_AUTHORED_BY_EMAIL;
	delete process.env.CO_AUTHORED_BY_EMAIL;
});

afterEach(() => {
	rmSync(tempAgentDir, { recursive: true, force: true });
});

describe("resolveGeneratorName", () => {
	it("returns 'omp' when configDirName is .omp", () => {
		expect(resolveGeneratorName(".omp")).toBe("omp");
	});

	it("returns 'pi' when configDirName is .pi or undefined without throwing", () => {
		expect(resolveGeneratorName(".pi")).toBe("pi");
		expect(resolveGeneratorName(undefined)).toBe("pi");
		expect(resolveGeneratorName("")).toBe("pi");
	});
});

describe("resolveCoAuthorEmail", () => {
	function writeConfig(filename: string, email: string): void {
		writeFileSync(join(tempAgentDir, filename), `coAuthor:\n  email: ${email}\n`);
	}

	it("prioritizes PI_CO_AUTHORED_BY_EMAIL environment variable over config file", () => {
		writeConfig("config.yml", "file@example.com");
		process.env.PI_CO_AUTHORED_BY_EMAIL = "env1@example.com";
		expect(resolveCoAuthorEmail(".omp", tempAgentDir)).toBe("env1@example.com");
	});

	it("prioritizes CO_AUTHORED_BY_EMAIL environment variable over config file", () => {
		writeConfig("settings.json", "file@example.com");
		process.env.CO_AUTHORED_BY_EMAIL = "env2@example.com";
		expect(resolveCoAuthorEmail(".pi", tempAgentDir)).toBe("env2@example.com");
	});

	it("reads email from config.yml when host is omp", () => {
		writeConfig("config.yml", "agent@example.com");
		expect(resolveCoAuthorEmail(".omp", tempAgentDir)).toBe("agent@example.com");
	});

	it("reads email from settings.json when host is pi", () => {
		writeConfig("settings.json", "agent@example.com");
		expect(resolveCoAuthorEmail(".pi", tempAgentDir)).toBe("agent@example.com");
	});

	it("falls back to default email when host is unknown or config missing without throwing", () => {
		expect(resolveCoAuthorEmail("unknown-host", tempAgentDir)).toBe(DEFAULT_CO_AUTHOR_EMAIL);
		expect(resolveCoAuthorEmail(".omp", tempAgentDir)).toBe(DEFAULT_CO_AUTHOR_EMAIL);
		expect(resolveCoAuthorEmail(".pi", tempAgentDir)).toBe(DEFAULT_CO_AUTHOR_EMAIL);
	});

	it("uses the vendor email for a recognised model over the config file", () => {
		writeConfig("settings.json", "file@example.com");
		const claude = { provider: "anthropic", id: "claude-opus-5-5" };
		expect(resolveCoAuthorEmail(".pi", tempAgentDir, claude)).toBe(ANTHROPIC_CO_AUTHOR_EMAIL);
	});

	it("keeps the environment variable above the vendor email", () => {
		process.env.PI_CO_AUTHORED_BY_EMAIL = "env@example.com";
		const claude = { provider: "anthropic", id: "claude-opus-5-5" };
		expect(resolveCoAuthorEmail(".pi", tempAgentDir, claude)).toBe("env@example.com");
	});

	it("falls back to the config file for an unrecognised vendor model", () => {
		writeConfig("settings.json", "file@example.com");
		const other = { provider: "deepseek", id: "deepseek-v4" };
		expect(resolveCoAuthorEmail(".pi", tempAgentDir, other)).toBe("file@example.com");
	});
});

describe("resolveVendorEmail", () => {
	it.each([
		["anthropic", "claude-opus-5-5"],
		["anthropic", "claude-fable-5-2"],
		["amazon-bedrock", "us.anthropic.claude-sonnet-4-5-20250929-v1:0"],
		["openrouter", "anthropic/claude-haiku-4.5"],
		["github-copilot", "claude-sonnet-4.5"],
	])("maps %s/%s to Anthropic", (provider, id) => {
		expect(resolveVendorEmail({ provider, id })).toBe(ANTHROPIC_CO_AUTHOR_EMAIL);
	});

	it.each([
		["openai", "gpt-6.2-sol"],
		["openai-codex", "gpt-5.3-codex"],
		["azure-openai-responses", "gpt-6.2-sol"],
		["github-copilot", "gpt-6.2-sol"],
		["openrouter", "openai/o4-mini"],
	])("maps %s/%s to OpenAI", (provider, id) => {
		expect(resolveVendorEmail({ provider, id })).toBe(OPENAI_CO_AUTHOR_EMAIL);
	});

	it.each([
		["google", "gemini-4-neon"],
		["google", "deep-research-preview-04-2026"],
		["google-vertex", "gemini-3.1-pro-preview"],
		["google-gemini-cli", "gemini-3-flash"],
		["opencode", "gemini-3.5-flash"],
		["openrouter", "google/gemini-3.1-pro-preview"],
		["github-copilot", "gemini-3-pro-preview"],
	])("maps %s/%s to Gemini", (provider, id) => {
		expect(resolveVendorEmail({ provider, id })).toBe(GEMINI_CO_AUTHOR_EMAIL);
	});

	it.each([
		["google", "gemma-4-31b-it"],
		["amazon-bedrock", "google.gemma-4-26b-a4b"],
		["groq", "openai/gpt-oss-120b"],
		["openrouter", "deepseek/deepseek-v4"],
	])("leaves %s/%s unmapped", (provider, id) => {
		expect(resolveVendorEmail({ provider, id })).toBeUndefined();
	});

	it("returns undefined without a model", () => {
		expect(resolveVendorEmail(undefined)).toBeUndefined();
	});
});

describe("loadConfig", () => {
	function writeRaw(name: string, text: string): string {
		const path = join(tempAgentDir, name);
		writeFileSync(path, text);
		return path;
	}

	function writeJson(name: string, value: Record<string, string | boolean>): string {
		return writeRaw(name, JSON.stringify(value));
	}

	it("returns defaults when no file exists", () => {
		expect(loadConfig(join(tempAgentDir, "missing.json"))).toEqual(DEFAULT_CONFIG);
	});

	it("lets the project layer override the global layer field by field", () => {
		const global = writeJson("global.json", { generatedBy: false, vendorCoAuthor: true });
		const project = writeJson("project.json", { generatedBy: true });
		expect(loadConfig(global, project)).toEqual({ generatedBy: true, vendorCoAuthor: true });
	});

	it("ignores malformed files and wrongly typed fields", () => {
		const global = writeJson("global.json", { $schema: "./x.json", generatedBy: "no", vendorCoAuthor: true });
		const project = writeRaw("project.json", "{ not json");
		expect(loadConfig(global, project)).toEqual({ generatedBy: true, vendorCoAuthor: true });
	});
});
