export interface EventLike {
  preventDefault(): void;
  target: unknown;
}

export interface ElementLike {
  value: string;
  textContent: string;
  innerHTML: string;
  dataset: Record<string, string>;
  querySelectorAll(selector: string): Iterable<ElementLike>;
  addEventListener(type: string, listener: (event: EventLike) => void): void;
}
