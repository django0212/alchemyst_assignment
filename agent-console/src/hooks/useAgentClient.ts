"use client";

import { useEffect, useRef } from "react";
import { agentClient } from "../lib/protocol/AgentClient";

export function useAgentClient() {
  const clientRef = useRef(agentClient);

  useEffect(() => {
    // boot connection
    clientRef.current.connect();

    // clean it up
    return () => {
      clientRef.current.disconnect();
    };
  }, []);

  return clientRef.current;
}
