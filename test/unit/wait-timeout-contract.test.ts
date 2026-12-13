import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { createChildSafeState } from "../../src/extension/fanout-child.ts";
import { waitForSubagents, type SubagentWaitDeps } from "../../src/runs/background/subagent-wait.ts";
import { createWaitExecute } from "../../src/runs/background/wait-tool.ts";

const ONE_HOUR_MS = 60 * 60 * 1_000;

interface WaitFixture { root: string; deps: SubagentWaitDeps }

function fixture(): WaitFixture {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "pi-wait-timeout-contract-"));
	const state = createChildSafeState();
	state.baseCwd = root;
	state.currentSessionId = "wait-contract-session";
	state.foregroundRuns?.set("detached-run", {
		runId: "detached-run",
		mode: "single",
		cwd: root,
		sessionId: "wait-contract-session",
		updatedAt: 1_000,
		children: [{ agent: "worker", index: 0, status: "detached" }],
	});
	return { root, deps: { state, asyncDirRoot: path.join(root, "runs"), resultsDir: path.join(root, "results") } };
}

function textOf(result: { content: Array<{ type: string; text?: string }> }): string {
	return result.content.map((entry) => entry.text ?? "").join("\n");
}

describe("subagent_wait timeout contract", () => {
	it("uses an unconfigured 60-minute subscription window and never blocks", async (t) => {
		const { root, deps } = fixture();
		t.after(() => fs.rmSync(root, { recursive: true, force: true }));
		let armed: Parameters<NonNullable<SubagentWaitDeps["subscribe"]>>[0] | undefined;
		const result = await waitForSubagents({ id: "detached", nonBlocking: true }, undefined, {
			...deps,
			sleep: async () => { throw new Error("a subscription must not block"); },
			subscribe: (input) => {
				armed = input;
				return { token: "default-window", expiresAt: ONE_HOUR_MS + 1_000 };
			},
		});
		assert.equal(result.isError, undefined);
		assert.equal(armed?.timeoutMs, ONE_HOUR_MS);
		assert.equal(armed?.runId, "detached-run");
		assert.match(textOf(result), /Subscription window:/);
	});

	it("uses an unconfigured 60-minute blocking window with a synthetic clock", async (t) => {
		const { root, deps } = fixture();
		t.after(() => fs.rmSync(root, { recursive: true, force: true }));
		let clock = 1_000;
		const result = await waitForSubagents({ id: "detached-run" }, undefined, {
			...deps,
			now: () => clock,
			pollIntervalMs: ONE_HOUR_MS / 4,
			sleep: async (ms) => { clock += ms; },
		});
		assert.equal(result.isError, undefined);
		assert.equal(clock, ONE_HOUR_MS + 1_000);
		assert.equal(result.details.wait?.reason, "window_elapsed");
		assert.deepEqual(result.details.wait?.activeRunIds, ["detached-run"]);
		assert.equal(deps.state.foregroundRuns?.get("detached-run")?.children[0]?.status, "detached");
	});

	for (const timeoutMs of [1_000, ONE_HOUR_MS]) {
		it(`rejects nonBlocking + timeoutMs=${timeoutMs} before arming any subscription`, async (t) => {
			const { root, deps } = fixture();
			t.after(() => fs.rmSync(root, { recursive: true, force: true }));
			let arms = 0;
			const result = await waitForSubagents({
				id: "detached-run", nonBlocking: true, all: false, timeoutMs, stopOnAttention: true,
			}, undefined, {
				...deps,
				sleep: async () => { throw new Error("invalid subscriptions must not block"); },
				subscribe: () => { arms++; return { token: "must-not-arm", expiresAt: 0 }; },
			});
			assert.equal(result.isError, true);
			assert.match(textOf(result), /timeoutMs.*blocking waits/);
			assert.match(textOf(result), /Omit timeoutMs/);
			assert.equal(arms, 0);
		});
	}

	it("preserves explicit defaultTimeoutMs overrides for non-blocking subscriptions", async (t) => {
		const { root, deps } = fixture();
		t.after(() => fs.rmSync(root, { recursive: true, force: true }));
		for (const configuredMs of [120_000, 240_000]) {
			let armedMs: number | undefined;
			const result = await waitForSubagents({ id: "detached-run", nonBlocking: true }, undefined, {
				...deps,
				defaultTimeoutMs: configuredMs,
				subscribe: (input) => { armedMs = input.timeoutMs; return { token: "configured-window", expiresAt: input.timeoutMs }; },
			});
			assert.equal(result.isError, undefined);
			assert.equal(armedMs, configuredMs);
		}
	});

	it("rejects nonBlocking + timeoutMs through createWaitExecute", async (t) => {
		const { root, deps } = fixture();
		t.after(() => fs.rmSync(root, { recursive: true, force: true }));
		let arms = 0;
		const wait = createWaitExecute({
			events: { on: () => () => {} },
			on() {},
		} as never, deps.state, {
			arm() { arms++; return { token: "must-not-arm", expiresAt: 0 }; },
		});
		await assert.rejects(
			wait("wait", { id: "detached-run", nonBlocking: true, timeoutMs: 1_000 }, undefined, undefined, { hasUI: true } as never),
			/timeoutMs.*blocking waits/,
		);
		assert.equal(arms, 0);
	});
});
