declare module 'classic-level' {
  export class ClassicLevel<K = Buffer, V = Buffer> {
    constructor(
      location: string,
      options?: {
        createIfMissing?: boolean;
        compression?: boolean;
        keyEncoding?: string;
        valueEncoding?: string;
      },
    );
    get(key: K): Promise<V>;
    close(): Promise<void>;
  }
}
