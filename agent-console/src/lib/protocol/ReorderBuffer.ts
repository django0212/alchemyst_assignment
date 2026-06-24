export interface SequencedMessage {
  seq: number;
}

// pure class to handle reordering and deduplicating sequence packets
export class ReorderBuffer<T extends SequencedMessage> {
  private buffer: T[] = [];

  constructor(private nextExpectedSeq: number = 1) {}

  public getNextExpectedSeq(): number {
    return this.nextExpectedSeq;
  }

  public setNextExpectedSeq(seq: number): void {
    this.nextExpectedSeq = seq;
    this.buffer = []; // clear stale buffer when seq resets (e.g. new turn)
  }

  public push(message: T): void {
    // drop old or duplicate packets instantly
    if (message.seq < this.nextExpectedSeq) return;
    if (this.buffer.some((m) => m.seq === message.seq)) return;

    this.buffer.push(message);
    this.buffer.sort((a, b) => a.seq - b.seq);
  }

  // extract all packets that are sequential and ready
  public flushReady(): T[] {
    const ready: T[] = [];

    while (this.buffer.length > 0) {
      if (this.buffer[0].seq !== this.nextExpectedSeq) {
        break; // gap found, stop pulling
      }
      const msg = this.buffer.shift()!;
      ready.push(msg);
      this.nextExpectedSeq++;
    }

    return ready;
  }

  public getBuffer(): T[] {
    return this.buffer;
  }
}
