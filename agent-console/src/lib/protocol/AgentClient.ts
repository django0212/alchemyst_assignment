import { useAppStore } from "../store/appStore";
import { ServerMessage, ClientMessage } from "../types/protocol";
import { ReorderBuffer } from "./ReorderBuffer";

// websocket client to talk to the agent. handles sequence ordering and buffering for chaos mode.
export class AgentClient {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectAttempts = 0;
  private isConnecting = false;
  private manualDisconnect = false;

  // store packet buffer here to reorder them later
  private messageBuffer = new ReorderBuffer<ServerMessage>(1);

  // tracking stream state so we queue double-sends
  private locked = false; 
  private pendingQueue: { streamId: string; content: string }[] = [];

  constructor(url: string = "ws://localhost:4747/ws") {
    this.url = url;
  }

  // connect socket
  public connect() {
    if (this.ws || this.isConnecting) return;
    this.manualDisconnect = false;
    this.isConnecting = true;
    useAppStore.getState().setConnectionState("connecting");

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.isConnecting = false;
        
        // orbstack/docker proxy sometimes accepts the tcp connection for a dead container
        // and instantly drops it. wait 200ms to ensure the connection is actually alive.
        setTimeout(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.reconnectAttempts = 0;
            useAppStore.getState().setConnectionState("connected");
            useAppStore.getState().addTraceEvent("system", {
              type: "SYSTEM",
              info: "WebSocket connection established.",
            });

            // retry state sync
            const lastSeq = useAppStore.getState().lastProcessedSeq;
            if (lastSeq > 0) {
              this.send({ type: "RESUME", last_seq: lastSeq });
              useAppStore.getState().addTraceEvent("system", {
                type: "SYSTEM",
                info: `Sent RESUME message with last_seq=${lastSeq}`,
              });
            }
          }
        }, 200);
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as ServerMessage;
          this.handleIncoming(message);
        } catch (e) {
          console.error("Failed to parse server message:", e);
        }
      };

      this.ws.onclose = () => {
        this.isConnecting = false;
        this.ws = null;

        // reset lock if socket dies, flush queue so UI updates
        this.locked = false;
        while (this.pendingQueue.length > 0) {
          const msg = this.pendingQueue.shift()!;
          useAppStore.getState().updateUserMessageStatus(msg.streamId, "sent");
        }

        if (!this.manualDisconnect) {
          this.reconnect();
        } else {
          useAppStore.getState().setConnectionState("disconnected");
        }
      };

      this.ws.onerror = (err) => {
        console.error("WebSocket error:", err);
      };
    } catch {
      this.isConnecting = false;
      this.reconnect();
    }
  }

  public disconnect() {
    this.manualDisconnect = true;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    useAppStore.getState().setConnectionState("disconnected");
  }

  public send(message: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      useAppStore.getState().addTraceEvent("out", message);
    } else {
      console.warn("[AgentClient] send() called while disconnected:", message);
    }
  }

  // send user msg immediately, breaking any stuck streams
  public sendUserMessage(content: string) {
    const streamId = `user_${crypto.randomUUID()}`;

    if (this.locked) {
      console.log(`[AgentClient] Breaking stuck stream with new message "${content}"`);
      useAppStore.getState().addTraceEvent("system", {
        type: "SYSTEM",
        info: "Aborting previous stuck stream. Starting fresh.",
      });
      // clear queue if any existed
      this.pendingQueue = [];
    }

    this.dispatchMessage(streamId, content);
  }

  // send frame and flip lock
  private dispatchMessage(streamId: string, content: string) {
    console.log(`[AgentClient] Dispatching message "${content}" — locking state`);

    useAppStore.getState().addUserMessage(streamId, content, "sent");
    useAppStore.getState().setIsStreaming(true);
    this.send({ type: "USER_MESSAGE", content });

    // clean buffer and reset turn sequence
    useAppStore.getState().setLastProcessedSeq(0);
    this.messageBuffer.setNextExpectedSeq(1);

    // block future sends
    this.locked = true;
  }

  // backoff reconnect
  private reconnect() {
    useAppStore.getState().setConnectionState("reconnecting");
    useAppStore.getState().addTraceEvent("system", {
      type: "SYSTEM",
      info: "Connection lost. Reconnecting...",
    });

    let backoff = 500 * Math.pow(2, this.reconnectAttempts);
    if (backoff > 10000) backoff = 10000;
    this.reconnectAttempts++;

    setTimeout(() => {
      this.connect();
    }, backoff);
  }

  // filter duplicate/old messages, buffer the rest
  private handleIncoming(message: ServerMessage) {
    // reply pongs immediately — don't wait for seq ordering
    if (message.type === "PING") {
      this.send({ type: "PONG", echo: message.challenge || "" });
    }

    // push everything into the reorder buffer including PINGs.
    // PINGs share the server's global seq counter, so excluding them
    // would cause the buffer to stall waiting for a seq that never arrives.
    // PONG was already sent above; when the PING flushes in order,
    // applyMessageToStore just skips it.
    this.messageBuffer.push(message);

    // try to process
    this.flushBuffer();
  }

  // process packets in seq order using the buffer
  private flushBuffer() {
    const readyMessages = this.messageBuffer.flushReady();

    for (const next of readyMessages) {
      // log trace
      useAppStore.getState().addTraceEvent("in", next);

      // apply to app state
      const turnReset = this.applyMessageToStore(next);

      if (turnReset) {
        // sent next queued message, stop processing stale items for old turn
        return;
      }

      // bump seq
      useAppStore.getState().setLastProcessedSeq(next.seq);
    }
  }

  // handle frames by type, return reset status
  private applyMessageToStore(msg: ServerMessage): boolean {
    const store = useAppStore.getState();

    switch (msg.type) {
      case "TOKEN":
        store.processServerMessage(msg);
        break;

      case "TOOL_CALL":
        store.processServerMessage(msg);
        this.send({ type: "TOOL_ACK", call_id: msg.call_id });
        break;

      case "TOOL_RESULT":
        store.processServerMessage(msg);
        break;

      case "CONTEXT_SNAPSHOT":
        store.addContextSnapshot(msg.context_id, msg.data);
        break;

      case "PING":
        // done in incoming
        break;

      case "ERROR":
        store.addTraceEvent("system", {
          type: "SYSTEM",
          info: `Server error: ${msg.code} - ${msg.message}`,
        });
        break;

      case "STREAM_END":
        console.log(`[AgentClient] STREAM_END received. Queue has ${this.pendingQueue.length} pending messages.`);

        if (this.pendingQueue.length > 0) {
          // grab next from queue
          const nextMsg = this.pendingQueue.shift()!;
          console.log(`[AgentClient] Dispatching queued message "${nextMsg.content}" — staying locked`);

          useAppStore.getState().updateUserMessageStatus(nextMsg.streamId, "sent");
          this.send({ type: "USER_MESSAGE", content: nextMsg.content });

          // reset turn seq
          useAppStore.getState().setLastProcessedSeq(0);
          this.messageBuffer.setNextExpectedSeq(1);

          store.addTraceEvent("system", {
            type: "SYSTEM",
            info: `Dispatched queued message. ${this.pendingQueue.length} remaining.`,
          });

          // lock stays true, still streaming
          return true; // reset
        } else {
          // queue empty, unlock input
          console.log("[AgentClient] Queue empty — unlocking state");
          this.locked = false;
          store.setIsStreaming(false);
          return false;
        }
    }

    return false;
  }
}

export const agentClient = new AgentClient();
export default agentClient;
