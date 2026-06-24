#!/usr/bin/env node

// ──────────────────────────────────────────────────────
// Alchemyst Agent Console — Pre-Check Script
// Zero dependencies. Uses Node 23 native WebSocket + fetch.
// ──────────────────────────────────────────────────────

import { execSync, spawn } from "node:child_process";

const SERVER_PORT = 4747;
const WS_URL = `ws://localhost:${SERVER_PORT}/ws`;
const HEALTH_URL = `http://localhost:${SERVER_PORT}/health`;
const LOG_URL = `http://localhost:${SERVER_PORT}/log`;
const RESET_URL = `http://localhost:${SERVER_PORT}/reset`;

// ── pretty output ────────────────────────────────────
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

const pass = (msg) => console.log(`  ${GREEN}✓${RESET} ${msg}`);
const fail = (msg) => console.log(`  ${RED}✗${RESET} ${msg}`);
const info = (msg) => console.log(`  ${DIM}${msg}${RESET}`);
const header = (msg) => console.log(`\n${CYAN}${BOLD}── ${msg} ──${RESET}`);
const subheader = (msg) => console.log(`\n  ${YELLOW}${msg}${RESET}`);

let totalTests = 0;
let passedTests = 0;

function assert(condition, label) {
  totalTests++;
  if (condition) {
    passedTests++;
    pass(label);
  } else {
    fail(label);
  }
  return condition;
}

// ── docker helpers ───────────────────────────────────
function dockerAvailable() {
  try {
    execSync("docker info", { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function imageExists() {
  try {
    const out = execSync("docker images -q agent-server", { encoding: "utf-8" }).trim();
    return out.length > 0;
  } catch {
    return false;
  }
}

function stopContainer(name) {
  try {
    execSync(`docker rm -f ${name} 2>/dev/null`, { stdio: "pipe" });
  } catch { /* ignore */ }
}

function startServer(mode, containerName = "alch-precheck") {
  stopContainer(containerName);
  const proc = spawn("docker", [
    "run", "--rm", "--name", containerName,
    "-p", `${SERVER_PORT}:${SERVER_PORT}`,
    "agent-server",
    ...(mode === "chaos" ? ["--mode", "chaos"] : []),
  ], { stdio: "pipe" });

  proc.stderr.on("data", () => {}); // swallow
  proc.stdout.on("data", () => {}); // swallow
  return { proc, containerName };
}

async function waitForHealth(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(HEALTH_URL);
      if (res.ok) return true;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  return false;
}

async function resetServer() {
  try { await fetch(RESET_URL); } catch { /* ignore */ }
}

// ── websocket test harness ───────────────────────────
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Opens a WebSocket, sends a message, and collects all server events
 * until STREAM_END or timeout. Returns collected events.
 */
function runScenario(userMessage, opts = {}) {
  const { timeoutMs = 30000, respondToPings = true, sendToolAcks = true } = opts;

  return new Promise((resolve) => {
    const events = [];
    const pongs = [];
    let ws;

    const timer = setTimeout(() => {
      try { ws?.close(); } catch {}
      resolve({ events, pongs, timedOut: true });
    }, timeoutMs);

    ws = new WebSocket(WS_URL);

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ type: "USER_MESSAGE", content: userMessage }));
    });

    ws.addEventListener("message", (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }

      events.push(msg);

      // handle PING
      if (msg.type === "PING" && respondToPings) {
        const pong = { type: "PONG", echo: msg.challenge || "" };
        ws.send(JSON.stringify(pong));
        pongs.push({ challenge: msg.challenge, echoSent: msg.challenge || "" });
      }

      // handle TOOL_CALL
      if (msg.type === "TOOL_CALL" && sendToolAcks) {
        ws.send(JSON.stringify({ type: "TOOL_ACK", call_id: msg.call_id }));
      }

      // done when stream ends
      if (msg.type === "STREAM_END") {
        clearTimeout(timer);
        setTimeout(() => {
          try { ws.close(); } catch {}
          resolve({ events, pongs, timedOut: false });
        }, 500); // brief wait for any trailing pings
      }
    });

    ws.addEventListener("error", () => {
      clearTimeout(timer);
      resolve({ events, pongs, timedOut: true, error: true });
    });
  });
}

// ── test scenarios ───────────────────────────────────

async function testGreeting() {
  subheader("Test 1: Greeting (trigger: 'hello')");
  const { events, timedOut } = await runScenario("hello");

  assert(!timedOut, "STREAM_END arrived (not timed out)");

  const types = events.map((e) => e.type);
  assert(types.includes("CONTEXT_SNAPSHOT"), "CONTEXT_SNAPSHOT received");
  assert(types.filter((t) => t === "TOKEN").length > 5, "Multiple TOKENs received");
  assert(types.includes("STREAM_END"), "STREAM_END received");

  const context = events.find((e) => e.type === "CONTEXT_SNAPSHOT");
  if (context) {
    assert(context.data?.session_type === "conversational", "Context has session_type=conversational");
  }

  // Check tokens are coherent
  const fullText = events
    .filter((e) => e.type === "TOKEN")
    .map((e) => e.text)
    .join("");
  assert(fullText.includes("Alchemyst Agent"), "Greeting text contains 'Alchemyst Agent'");
  info(`Full text: "${fullText.slice(0, 80)}..."`);
}

async function testReportSummary() {
  subheader("Test 2: Report Summary (trigger: 'Summarize the Q3 report')");
  const { events, timedOut } = await runScenario("Summarize the Q3 report");

  assert(!timedOut, "STREAM_END arrived");

  const toolCalls = events.filter((e) => e.type === "TOOL_CALL");
  const toolResults = events.filter((e) => e.type === "TOOL_RESULT");
  const contexts = events.filter((e) => e.type === "CONTEXT_SNAPSHOT");

  assert(toolCalls.length === 1, `1 TOOL_CALL received (got ${toolCalls.length})`);
  assert(toolResults.length === 1, `1 TOOL_RESULT received (got ${toolResults.length})`);
  assert(contexts.length === 2, `2 CONTEXT_SNAPSHOTs received (got ${contexts.length}) — enables diff`);

  if (toolCalls[0]) {
    assert(toolCalls[0].tool_name === "lookup_metric", "Tool is lookup_metric");
  }
  if (toolResults[0]) {
    assert(toolResults[0].result?.value === "23.4%", "Tool result contains 23.4%");
  }

  // verify TOOL_CALL seq < TOOL_RESULT seq (ordering)
  if (toolCalls[0] && toolResults[0]) {
    assert(toolCalls[0].seq < toolResults[0].seq, "TOOL_CALL seq < TOOL_RESULT seq");
  }
}

async function testMultiTool() {
  subheader("Test 3: Multi-Tool Analysis (trigger: 'Analyze the correlation...')");
  const { events, timedOut } = await runScenario(
    "Analyze the correlation between user growth and revenue"
  );

  assert(!timedOut, "STREAM_END arrived");

  const toolCalls = events.filter((e) => e.type === "TOOL_CALL");
  const toolResults = events.filter((e) => e.type === "TOOL_RESULT");

  assert(toolCalls.length === 2, `2 TOOL_CALLs received (got ${toolCalls.length})`);
  assert(toolResults.length === 2, `2 TOOL_RESULTs received (got ${toolResults.length})`);

  if (toolCalls.length === 2) {
    assert(toolCalls[0].tool_name === "fetch_dataset", `First tool: fetch_dataset`);
    assert(toolCalls[1].tool_name === "compute_correlation", `Second tool: compute_correlation`);
  }
}

async function testLargeContext() {
  subheader("Test 4: Large Context (~550KB) (trigger: 'Show me the full database schema')");
  const startTime = Date.now();
  const { events, timedOut } = await runScenario("Show me the full database schema", {
    timeoutMs: 45000, // large payload may take longer
  });

  assert(!timedOut, "STREAM_END arrived");

  const contexts = events.filter((e) => e.type === "CONTEXT_SNAPSHOT");
  assert(contexts.length >= 1, `At least 1 CONTEXT_SNAPSHOT received (got ${contexts.length})`);

  if (contexts[0]) {
    const payloadSize = JSON.stringify(contexts[0].data).length;
    assert(payloadSize > 100_000, `Context payload is large (${(payloadSize / 1024).toFixed(0)}KB)`);
    assert(contexts[0].data?.total_tables === 64, "Context has 64 tables");
  }

  const elapsed = Date.now() - startTime;
  info(`Completed in ${(elapsed / 1000).toFixed(1)}s`);
}

async function testHeartbeat() {
  subheader("Test 5: Heartbeat (PING/PONG)");
  info("Connecting and waiting ~15s for heartbeats...");

  const { pongs } = await runScenario("hello", { timeoutMs: 25000 });

  // Heartbeat interval is 12s, so in 25s we should get at least 1
  assert(pongs.length >= 1, `At least 1 PING received and PONG sent (got ${pongs.length})`);

  // Check corrupt ping handling
  const emptyChallenge = pongs.filter((p) => p.challenge === "");
  if (emptyChallenge.length > 0) {
    pass(`Handled ${emptyChallenge.length} corrupt PING(s) (empty challenge)`);
    totalTests++;
    passedTests++;
  } else {
    info("No corrupt PINGs received this run (random — OK)");
  }
}

async function testLookup() {
  subheader("Test 6: Knowledge Lookup (trigger: 'Look up deployment SLA')");
  const { events, timedOut } = await runScenario("Look up the deployment SLA requirements");

  assert(!timedOut, "STREAM_END arrived");

  const toolCalls = events.filter((e) => e.type === "TOOL_CALL");
  assert(toolCalls.length === 1, `1 TOOL_CALL received`);

  if (toolCalls[0]) {
    assert(toolCalls[0].tool_name === "search_knowledge_base", "Tool: search_knowledge_base");

    // this script fires tool BEFORE tokens — verify
    const firstToken = events.findIndex((e) => e.type === "TOKEN");
    const firstTool = events.findIndex((e) => e.type === "TOOL_CALL");
    assert(firstTool < firstToken, "TOOL_CALL arrives before first TOKEN");
  }
}

async function testSeqOrdering(mode) {
  subheader(`Test 7: Sequence Ordering (${mode} mode)`);
  const { events, timedOut } = await runScenario("Summarize the Q3 report");

  assert(!timedOut, "STREAM_END arrived");

  // Check that seq numbers are monotonically increasing across all events
  const seqs = events.filter((e) => e.seq != null).map((e) => e.seq);
  if (mode === "normal") {
    let monotonic = true;
    for (let i = 1; i < seqs.length; i++) {
      if (seqs[i] <= seqs[i - 1]) { monotonic = false; break; }
    }
    assert(monotonic, "Seq numbers are strictly monotonic in normal mode");
  } else {
    // In chaos mode, seq may arrive out of order — just verify they all exist
    const sorted = [...new Set(seqs)].sort((a, b) => a - b);
    const hasGaps = sorted.some((s, i) => i > 0 && s !== sorted[i - 1] + 1);
    info(`Received ${seqs.length} seq numbers (${sorted.length} unique, range ${sorted[0]}–${sorted[sorted.length - 1]})`);
    if (hasGaps) {
      info("Gaps in received seqs — chaos mode may have reordered or PINGs consumed slots");
    }
    assert(sorted.length > 5, "Sufficient unique seq numbers received");
  }
}

async function testServerLog() {
  subheader("Test 8: Server Protocol Log (/log endpoint)");
  try {
    const res = await fetch(LOG_URL);
    const log = await res.json();

    assert(Array.isArray(log), "/log returns a JSON array");
    assert(log.length > 0, "Log has entries");

    const toolAcks = log.filter((e) => e.type === "TOOL_ACK" && e.verdict === "ok");
    const pongOks = log.filter((e) => e.type === "PONG" && e.verdict === "ok");

    assert(toolAcks.length > 0, `Server recorded TOOL_ACK(s) with verdict=ok (${toolAcks.length})`);
    assert(pongOks.length > 0, `Server recorded PONG(s) with verdict=ok (${pongOks.length})`);

    const violations = log.filter((e) => e.verdict === "violation");
    if (violations.length === 0) {
      pass("No protocol violations recorded");
      totalTests++;
      passedTests++;
    } else {
      fail(`${violations.length} protocol violation(s) recorded`);
      totalTests++;
      for (const v of violations) {
        info(`  violation: ${v.type} — ${JSON.stringify(v.data)}`);
      }
    }
  } catch (e) {
    fail(`Could not reach /log: ${e.message}`);
    totalTests++;
  }
}

// ── main ─────────────────────────────────────────────

async function main() {
  console.log(`\n${BOLD}╔══════════════════════════════════════════════╗${RESET}`);
  console.log(`${BOLD}║  Alchemyst Agent Console — Pre-Check Script  ║${RESET}`);
  console.log(`${BOLD}╚══════════════════════════════════════════════╝${RESET}`);

  // ── Step 1: Environment checks ──
  header("ENVIRONMENT CHECKS");

  if (!assert(dockerAvailable(), "Docker is running")) {
    console.log(`\n${RED}  → Open OrbStack first, then re-run this script.${RESET}\n`);
    process.exit(1);
  }

  if (!imageExists()) {
    info("Docker image 'agent-server' not found — building...");
    try {
      execSync("docker build -t agent-server ./agent-server", {
        cwd: "/Users/nabagato/Development/alchemyst",
        stdio: "inherit",
      });
      assert(true, "Docker image built successfully");
    } catch {
      assert(false, "Docker image build failed");
      process.exit(1);
    }
  } else {
    pass("Docker image 'agent-server' exists");
    totalTests++;
    passedTests++;
  }

  // ═══════════════════════════════════════════════════
  // NORMAL MODE
  // ═══════════════════════════════════════════════════
  header("NORMAL MODE TESTS");
  info("Starting server in normal mode...");

  const normal = startServer("normal");
  if (!await waitForHealth()) {
    fail("Server failed to start (health check timed out)");
    stopContainer(normal.containerName);
    process.exit(1);
  }
  pass("Server is healthy");
  totalTests++;
  passedTests++;

  await testGreeting();
  await resetServer();
  await testReportSummary();
  await resetServer();
  await testMultiTool();
  await resetServer();
  await testLargeContext();
  await resetServer();
  await testLookup();
  await resetServer();
  await testSeqOrdering("normal");
  await testServerLog();

  stopContainer(normal.containerName);
  await sleep(2000);

  // ═══════════════════════════════════════════════════
  // CHAOS MODE
  // ═══════════════════════════════════════════════════
  header("CHAOS MODE TESTS");
  info("Starting server in chaos mode...");

  const chaos = startServer("chaos");
  if (!await waitForHealth()) {
    fail("Chaos server failed to start");
    stopContainer(chaos.containerName);
    process.exit(1);
  }
  pass("Chaos server is healthy");
  totalTests++;
  passedTests++;

  await testGreeting();
  await resetServer();
  await testReportSummary();
  await resetServer();
  await testMultiTool();
  await resetServer();
  await testLargeContext();
  await resetServer();
  await testHeartbeat();
  await resetServer();
  await testSeqOrdering("chaos");
  await testServerLog();

  stopContainer(chaos.containerName);

  // ── Summary ──
  header("RESULTS");
  const pct = ((passedTests / totalTests) * 100).toFixed(0);
  const color = passedTests === totalTests ? GREEN : passedTests > totalTests * 0.8 ? YELLOW : RED;
  console.log(`\n  ${color}${BOLD}${passedTests}/${totalTests} tests passed (${pct}%)${RESET}\n`);

  if (passedTests === totalTests) {
    console.log(`  ${GREEN}${BOLD}All clear! You're good to record the video.${RESET}\n`);
  } else {
    console.log(`  ${YELLOW}Some tests failed. Fix issues before recording.${RESET}\n`);
  }

  process.exit(passedTests === totalTests ? 0 : 1);
}

main().catch((e) => {
  console.error(`\n${RED}Fatal error: ${e.message}${RESET}`);
  stopContainer("alch-precheck");
  process.exit(1);
});
