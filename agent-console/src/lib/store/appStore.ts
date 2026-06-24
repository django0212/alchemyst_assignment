import { create } from "zustand";
import { ServerMessage, ClientMessage } from "../types/protocol";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export type Block =
  | { type: "text"; content: string; status?: "pending" | "sent" }
  | { type: "tool"; callId: string; toolName: string; args: unknown; result?: unknown; status: "pending" | "resolved" };

export interface ChatStream {
  id: string;
  role: "user" | "agent";
  blocks: Block[];
}

export interface TraceEvent {
  id: string;
  timestamp: number;
  direction: "in" | "out" | "system";
  message: ServerMessage | ClientMessage | { type: "SYSTEM"; info: string };
  isGrouped?: boolean;
  groupedCount?: number;
}

export interface AppState {
  connectionState: ConnectionState;
  setConnectionState: (state: ConnectionState) => void;

  isStreaming: boolean;
  setIsStreaming: (isStreaming: boolean) => void;

  lastProcessedSeq: number;
  setLastProcessedSeq: (seq: number) => void;

  chatStreams: Record<string, ChatStream>;
  chatOrder: string[];

  addUserMessage: (streamId: string, content: string, status?: "pending" | "sent") => void;
  updateUserMessageStatus: (streamId: string, status: "sent") => void;
  processServerMessage: (msg: ServerMessage) => void;

  traceEvents: TraceEvent[];
  addTraceEvent: (direction: "in" | "out" | "system", message: TraceEvent["message"]) => void;

  contextSnapshots: Record<string, Record<string, unknown>[]>;
  addContextSnapshot: (contextId: string, data: Record<string, unknown>) => void;

  selectedTraceId: string | null;
  setSelectedTraceId: (id: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  connectionState: "disconnected",
  setConnectionState: (connectionState) => set({ connectionState }),

  isStreaming: false,
  setIsStreaming: (isStreaming) => set({ isStreaming }),

  lastProcessedSeq: 0,
  setLastProcessedSeq: (lastProcessedSeq) => set({ lastProcessedSeq }),

  chatStreams: {},
  chatOrder: [],

  addUserMessage: (streamId, content, status = "sent") =>
    set((state) => {
      const chatStreams = { ...state.chatStreams };
      chatStreams[streamId] = {
        id: streamId,
        role: "user",
        blocks: [{ type: "text", content, status }],
      };
      return {
        chatStreams,
        chatOrder: [...state.chatOrder, streamId],
      };
    }),

  updateUserMessageStatus: (streamId, status) =>
    set((state) => {
      const chatStreams = { ...state.chatStreams };
      const stream = chatStreams[streamId];
      if (stream && stream.blocks[0]?.type === "text") {
        stream.blocks[0] = { ...stream.blocks[0], status };
      }
      return { chatStreams };
    }),

  processServerMessage: (msg) =>
    set((state) => {
      const chatStreams = { ...state.chatStreams };
      let chatOrder = [...state.chatOrder];

      switch (msg.type) {
        case "TOKEN": {
          const stream = chatStreams[msg.stream_id];
          if (stream) {
            const lastBlock = stream.blocks[stream.blocks.length - 1];
            if (lastBlock && lastBlock.type === "text") {
              // append text if we're already on a text block
              lastBlock.content += msg.text;
            } else {
              // new block
              stream.blocks.push({ type: "text", content: msg.text });
            }
          } else {
            // startup new agent stream
            chatStreams[msg.stream_id] = {
              id: msg.stream_id,
              role: "agent",
              blocks: [{ type: "text", content: msg.text }],
            };
            chatOrder.push(msg.stream_id);
          }
          break;
        }

        case "TOOL_CALL": {
          const stream = chatStreams[msg.stream_id];
          const newToolBlock: Block = {
            type: "tool",
            callId: msg.call_id,
            toolName: msg.tool_name,
            args: msg.args,
            status: "pending",
          };

          if (stream) {
            stream.blocks.push(newToolBlock);
          } else {
            chatStreams[msg.stream_id] = {
              id: msg.stream_id,
              role: "agent",
              blocks: [newToolBlock],
            };
            chatOrder.push(msg.stream_id);
          }
          break;
        }

        case "TOOL_RESULT": {
          const stream = chatStreams[msg.stream_id];
          if (stream) {
            stream.blocks = stream.blocks.map((block) => {
              if (block.type === "tool" && block.callId === msg.call_id) {
                return {
                  ...block,
                  result: msg.result,
                  status: "resolved" as const,
                };
              }
              return block;
            });
          }
          break;
        }
      }

      return {
        chatStreams,
        chatOrder,
      };
    }),

  traceEvents: [],
  addTraceEvent: (direction, message) =>
    set((state) => {
      const ts = Date.now();
      const lastTrace = state.traceEvents[state.traceEvents.length - 1];

      // group tokens so the timeline doesnt get huge
      if (
        direction === "in" &&
        "type" in message &&
        message.type === "TOKEN" &&
        lastTrace &&
        lastTrace.direction === "in" &&
        "type" in lastTrace.message &&
        lastTrace.message.type === "TOKEN" &&
        lastTrace.message.stream_id === message.stream_id
      ) {
        const traceEvents = [...state.traceEvents];
        const updatedMsg = {
          ...lastTrace.message,
          text: lastTrace.message.text + message.text,
          seq: message.seq, // tracking last seq
        };
        traceEvents[traceEvents.length - 1] = {
          ...lastTrace,
          isGrouped: true,
          groupedCount: (lastTrace.groupedCount || 1) + 1,
          message: updatedMsg,
        };
        return { traceEvents };
      }

      return {
        traceEvents: [
          ...state.traceEvents,
          { id: crypto.randomUUID(), timestamp: ts, direction, message },
        ],
      };
    }),

  contextSnapshots: {},
  addContextSnapshot: (contextId, data) =>
    set((state) => {
      const snapshots = { ...state.contextSnapshots };
      if (!snapshots[contextId]) {
        snapshots[contextId] = [];
      }
      snapshots[contextId].push(data);
      return { contextSnapshots: snapshots };
    }),

  selectedTraceId: null,
  setSelectedTraceId: (selectedTraceId) => set({ selectedTraceId }),
}));
