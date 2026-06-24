import { describe, it, expect, beforeEach } from 'vitest';
import { ReorderBuffer } from './ReorderBuffer';

describe('ReorderBuffer', () => {
  let buffer: ReorderBuffer<{ seq: number; data: string }>;

  beforeEach(() => {
    buffer = new ReorderBuffer(1); // Expecting seq 1 first
  });

  it('handles an empty buffer gracefully', () => {
    const ready = buffer.flushReady();
    expect(ready).toEqual([]);
    expect(buffer.getNextExpectedSeq()).toBe(1);
  });

  it('handles a single in-order element', () => {
    buffer.push({ seq: 1, data: 'A' });
    const ready = buffer.flushReady();
    
    expect(ready).toEqual([{ seq: 1, data: 'A' }]);
    expect(buffer.getNextExpectedSeq()).toBe(2);
  });

  it('handles duplicates correctly', () => {
    buffer.push({ seq: 1, data: 'A' });
    buffer.push({ seq: 1, data: 'A' }); // Duplicate
    buffer.push({ seq: 2, data: 'B' });
    buffer.push({ seq: 2, data: 'B' }); // Duplicate
    
    const ready = buffer.flushReady();
    expect(ready).toEqual([
      { seq: 1, data: 'A' },
      { seq: 2, data: 'B' }
    ]);
  });

  it('handles dropping packets that are older than expected seq', () => {
    buffer.setNextExpectedSeq(5);
    buffer.push({ seq: 2, data: 'old' }); // Should drop
    buffer.push({ seq: 4, data: 'old' }); // Should drop
    buffer.push({ seq: 5, data: 'new' }); // Should accept

    const ready = buffer.flushReady();
    expect(ready).toEqual([{ seq: 5, data: 'new' }]);
  });

  it('handles a fully reversed sequence', () => {
    // Send 5, 4, 3, 2, 1
    buffer.push({ seq: 5, data: 'E' });
    buffer.push({ seq: 4, data: 'D' });
    buffer.push({ seq: 3, data: 'C' });
    buffer.push({ seq: 2, data: 'B' });

    // Nothing should be ready yet, waiting for 1
    let ready = buffer.flushReady();
    expect(ready).toEqual([]);

    // Finally send 1
    buffer.push({ seq: 1, data: 'A' });

    ready = buffer.flushReady();
    expect(ready).toEqual([
      { seq: 1, data: 'A' },
      { seq: 2, data: 'B' },
      { seq: 3, data: 'C' },
      { seq: 4, data: 'D' },
      { seq: 5, data: 'E' },
    ]);
  });

  it('handles a gap and resumes when gap is filled', () => {
    buffer.push({ seq: 1, data: 'A' });
    buffer.push({ seq: 3, data: 'C' });
    buffer.push({ seq: 4, data: 'D' });

    let ready = buffer.flushReady();
    expect(ready).toEqual([{ seq: 1, data: 'A' }]); // Gets 1, stops at 3

    buffer.push({ seq: 2, data: 'B' }); // Fill the gap

    ready = buffer.flushReady();
    expect(ready).toEqual([
      { seq: 2, data: 'B' },
      { seq: 3, data: 'C' },
      { seq: 4, data: 'D' }
    ]);
  });
});
