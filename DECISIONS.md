# Why I Built Things the Way I Did

I put this document together to capture my main design decisions and explain how I handled the chaos mode requirements for the console.

---

## 1. Sorting Out-of-Order Packets & Deduplicating

### What was the issue?
In chaos mode, the server drops connections, duplicates sequence numbers, and shuffles the packet order. If I just blindly pushed packets to React as they arrived, the text would render scrambled, cards would duplicate, and things would crash.

### How I solved it
I built a reordering buffer inside my `AgentClient` using a simple JavaScript array.
- **Filtering duplicates**: Whenever a frame arrives, I check if its `seq` is less than or equal to `lastProcessedSeq`. If it is, I throw it away. I also run a quick `.some()` check on the buffer array itself to drop any exact duplicates.
- **Sorting**: If it's a new, higher sequence, I push it to my buffer array and sort it (`buffer.sort((a, b) => a.seq - b.seq)`).
- **Processing**: I run a loop that pulls items from the buffer *only if* the next packet sequence matches `lastProcessedSeq + 1`. If there's a gap, the loop breaks and I wait for the missing frame to land.

### Why I didn't write a Min-Heap
Yeah, a Min-Heap is technically faster ($O(\log N)$ inserts), but honestly, the buffer size is tiny here. Even with latency spikes, you only ever hold onto maybe 5 to 20 packets. A simple array sort is extremely fast, much easier to read, and means I didn't have to pull in a heap dependency.

---

## 2. Dealing with Layout Jumps on Tool Calls

### What was the issue?
Mid-sentence tool calls are super annoying to render. If you just append strings, the text jumps around, or you have to write complex parser code to figure out where the text ends and the tool card starts.

### How I solved it
Instead of storing chat streams as one long string, I modeled the Zustand store as an array of discrete `Block` items.
- A block is either typed as a `text` block or a `tool` block.
- While tokens are streaming, I just keep appending characters to the very last block in the array *if* it is a text block.
- When the socket gets a `TOOL_CALL`, I push a brand new `tool` block onto the array.
- Once the tool resolves and tokens start streaming again, the client creates a new `text` block underneath the tool card.

This makes rendering simple. React just maps over the blocks in order. The text above the card stays exactly as it was, and the tool card sits perfectly in between the text nodes without causing layout shifts.

---

## 3. Reconnection: Socket Receipt vs. DOM Consumption

### What was the issue?
If the network drops mid-stream, I need to send a `RESUME` message with the last sequence number I processed. If I just used the last sequence number the *socket* saw, I could lose data. For instance, if the socket gets a frame but the tab unmounts or crashes before React can actually render it, that message is gone forever if I resume past it.

### How I solved it
I split message receipt from message consumption:
- **Receipt**: The socket receives the raw packet. If it's a `PING`, I pong back immediately on the network loop to prevent timeouts, even if the main thread is busy rendering.
- **Consumption**: The packet is put in the reorder buffer. I only increment my `lastProcessedSeq` state *after* the packet is successfully popped from the buffer and applied to my Zustand store (which triggers the UI update).
- **Recovery**: When the socket reconnects and fires `onopen`, I grab the current `lastProcessedSeq` straight from Zustand and send it with the `RESUME` frame. This guarantees the server replays everything I actually failed to draw.

---

## 4. What if I had to scale to 50 concurrent streams?

If I had to show 50 active streams on a single page, I'd make a few changes:
1. **Zustand selectors**: Right now, any stream update triggers updates across the main list. I'd refactor component bindings to use shallow selectors (like `useAppStore(state => state.chatStreams[streamId], shallow)`) so each stream only renders when its own data actually changes.
2. **CSS layout rules**: I'd add `content-visibility: auto` and `contain: layout paint` to the individual stream components so the browser skips layout calculations for off-screen chats.
3. **Throttled trace logging**: 50 streams streaming at once would generate thousands of trace events a second. I'd batch trace updates in my store and flush them every 100ms instead of doing a state write for every single packet.

---

## 5. What if responses were 100x longer?

For massive document generation tasks:
1. **Virtual chat rendering**: I'd slice the text blocks into paragraphs and use windowing/virtualization so only the visible paragraphs are actually mounted in the DOM.
2. **Backpressure control**: If the DOM parser gets bottlenecked and starts lagging, I'd write a mechanism to throttle the socket read speed so the tab memory doesn't blow up.
3. **Chunked Markdown parsing**: Running markdown parsing on the entire accumulated text block on every token is $O(N^2)$. I'd switch to a parser that only compiles the newly arrived markdown blocks.

---

## 6. That one protocol race condition I found

I noticed a pretty big issue in how the protocol handles `TOOL_ACK`:
- The server expects a `TOOL_ACK` within 5 seconds of a `TOOL_CALL`, or it flags a violation.
- But in chaos mode, if a connection drop happens right after the server sends `TOOL_CALL`, the client can't send `TOOL_ACK` because it's offline.
- When the client reconnects and sends `RESUME`, the server replays the `TOOL_CALL`, and the client instantly sends `TOOL_ACK`.
- However, if the 5-second window expired on the server while the client was offline, the server logs a protocol violation anyway.
- **Fix**: The server timeout should pause while the socket is offline, or it should wait for `TOOL_ACK` after a resume before logging a violation.
