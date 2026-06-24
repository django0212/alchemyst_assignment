# Alchemyst Agent Console

A Next.js frontend console built to interface with the Alchemyst mock streaming AI agent. The application is designed to maintain state synchronization and UI stability even when the backend is run in Chaos Mode (which simulates connection drops, unordered packets, duplicate sequence numbers, and corrupted heartbeats).

---

## Architectural Approach

The system architecture separates the networking logic from the React render cycle. A custom TypeScript class (`AgentClient`) manages the WebSocket connection, enforces packet ordering, handles duplicates, and responds to heartbeat pings. The UI components (chat, timeline, context snapshots) read their state from a global `Zustand` store. 

To prevent the UI from jumping when tools interrupt the text stream, the message history is stored as an array of discrete content blocks (text blocks or tool cards) rather than a single continuous string.

---

## WebSocket State Machine

The client manages connection stability using the following state machine:

```mermaid
stateDiagram-v2
    [*] --> DISCONNECTED
    
    DISCONNECTED --> CONNECTING : connect()
    
    CONNECTING --> CONNECTED : onopen / send RESUME if seq > 0
    CONNECTING --> RECONNECTING : onerror / onclose
    
    CONNECTED --> RECONNECTING : onclose (unintentional drop)
    CONNECTED --> DISCONNECTED : disconnect() (manual)
    
    RECONNECTING --> CONNECTING : timeout (increasing delays)
    RECONNECTING --> DISCONNECTED : disconnect() (manual)
```

---

## Setup Instructions

The following steps outline how to initialize both the mock server and the frontend console.

### Prerequisites
- **Node.js 20+**
- `npm`
- **Docker**

### Step 1: Initialize the Agent Server
1. Build the Docker image:
   ```bash
   docker build -t agent-server ./agent-server
   ```
2. Start the container in normal mode:
   ```bash
   docker run -p 4747:4747 agent-server
   ```
   *Or start the container in chaos mode:*
   ```bash
   docker run -p 4747:4747 agent-server --mode chaos
   ```

### Step 2: Initialize the Console UI
1. Navigate to the client directory:
   ```bash
   cd agent-console
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Access the application at:
   [http://localhost:3000](http://localhost:3000)

---

## Core Features

1. **Interleaved Chat Renderer**: Streams tokens incrementally. When a `TOOL_CALL` is received, the text stream pauses, the client sends a `TOOL_ACK`, and text resumes cleanly once the `TOOL_RESULT` is returned.
2. **Virtualized Trace Timeline**: Renders all WebSocket packets. Built with `@tanstack/react-virtual` to ensure smooth scrolling when logging many frames per second. Consecutive tokens are grouped into single expandable rows to keep the timeline readable.
3. **Lazy JSON Context Inspector**: An interactive tree viewer that highlights added, removed, or changed keys in context snapshots. The tree expands lazily so that large payloads do not freeze the browser.
4. **Auto State Recovery & Sequence Reordering**: Automatically attempts to reconnect if the socket drops, using increasing time delays between attempts. Upon reconnection, the client sends a `RESUME` frame with the last processed sequence number. A `ReorderBuffer` caches out-of-order packets and processes them sequentially to handle chaos mode scrambling.
5. **Manual Stream Override**: Mitigates a known backend issue where `STREAM_END` packets occasionally get stuck in the chaos engine. A manual bypass allows users to send a new message, which clears the client queue and forces the server to reset the dead stream.

---

## Chaos Mode Video Demo

A comprehensive screen recording demonstrating the console successfully surviving Chaos Mode (handling connection drops, unordered packets, and rapid tool calls) is available below.

**Watch the Demo on YouTube:** [https://www.youtube.com/watch?v=elcCdPcyP9c](https://www.youtube.com/watch?v=elcCdPcyP9c)
