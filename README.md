# Alchemyst Agent Console

Hey, so this is my frontend console built for Next.js to handle the mock streaming AI agent. I spent a bunch of time making sure it doesn't fall over when you flip the backend into chaos mode (which drops connections, shuffles packets, sends duplicate sequence numbers, and throws corrupt pings at it).

---

## My Architectural Approach

Basically, I separated the **networking logic** from the **React render cycle**. I wrote a custom TypeScript engine called `AgentClient` that deals with raw socket connections, orders out-of-order sequence numbers, and handles heartbeat keepalives. The UI (chat, timeline, context snapshots) just listens to a `Zustand` store. I structured the message stream as an array of discrete content blocks (either text blocks or tool cards) instead of just appending strings. Doing it this way stops layout reflows when tools interrupt the stream.

---

## WebSocket State Machine

Here's a quick look at how the connection states shift around:

```mermaid
stateDiagram-v2
    [*] --> DISCONNECTED
    
    DISCONNECTED --> CONNECTING : connect()
    
    CONNECTING --> CONNECTED : onopen / send RESUME if seq > 0
    CONNECTING --> RECONNECTING : onerror / onclose
    
    CONNECTED --> RECONNECTING : onclose (unintentional drop)
    CONNECTED --> DISCONNECTED : disconnect() (manual)
    
    RECONNECTING --> CONNECTING : timeout (exponential backoff)
    RECONNECTING --> DISCONNECTED : disconnect() (manual)
```

---

## How to Run It

Here's how I get both the server and the frontend up and running.

### What you need
- **Node.js 20+**
- `npm`

### Step 1: Fire up the Agent Server
I just use Docker to run the server.
1. Build the Docker image:
   ```bash
   docker build -t agent-server ./agent-server
   ```
2. Start the container in normal/default mode:
   ```bash
   docker run -p 4747:4747 agent-server
   ```
   *Or spin it up in chaos mode:*
   ```bash
   docker run -p 4747:4747 agent-server --mode chaos
   ```

### Step 2: Spin up the Console UI
1. Open a new terminal tab and go to the client folder:
   ```bash
   cd agent-console
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the dev server:
   ```bash
   npm run dev
   ```
4. Open the browser to:
   [http://localhost:3000](http://localhost:3000)

---

## What I Built

1. **Interleaved Chat Renderer**: Streams tokens on the fly. As soon as a `TOOL_CALL` comes in, the text freezes (no flickering or jumping), it instantly kicks back a `TOOL_ACK` within 2 seconds, and resumes typing nicely once `TOOL_RESULT` comes back.
2. **Virtualized Trace Timeline**: Renders all raw WebSocket packets. I used `@tanstack/react-virtual` here because logging 30+ frames/sec makes the DOM lag. I also grouped consecutive tokens into single rows you can expand so the timeline isn't just a wall of text.
3. **Lazy JSON Context Inspector**: A tree viewer that diffs snapshots on the fly. It highlights what was added, removed, or changed. I set it up to expand lazily so huge 500KB+ payloads don't freeze the main thread.
4. **Auto State Recovery & Sequence Reordering**: If the socket dies, I use exponential backoff to reconnect. On reconnection, I send a `RESUME` frame with my last processed sequence number. I also built a `ReorderBuffer` that caches out-of-order packets and processes them in sequence, making it immune to chaos mode packet drops.
5. **Manual Stream Override**: In chaos mode, the backend sometimes traps `STREAM_END` packets in its engine, leaving the UI hanging indefinitely. I implemented a bypass where sending a new message immediately resets the sequence tracking and forces the server to abort the dead stream.

---

## Chaos Mode Video Demo

Here's my screen recording of the console surviving Chaos Mode (handling the connection drops, unordered packets, and rapid tool calls):

**Watch the Demo on YouTube:** [https://www.youtube.com/watch?v=elcCdPcyP9c](https://www.youtube.com/watch?v=elcCdPcyP9c)
