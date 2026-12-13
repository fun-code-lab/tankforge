// The share codec uses these primitives in both the browser and Node.
declare class TextEncoder {
  encode(input?: string): Uint8Array<ArrayBuffer>;
}

declare class CompressionStream {
  constructor(format: 'deflate' | 'deflate-raw' | 'gzip');
  readonly readable: {
    getReader(): {
      read(): Promise<
        { done: false; value: Uint8Array<ArrayBuffer> } | { done: true }
      >;
      cancel(): Promise<void>;
    };
  };
  readonly writable: {
    getWriter(): {
      write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    };
  };
}

declare function atob(data: string): string;
