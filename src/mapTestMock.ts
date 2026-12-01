import { vi } from "vitest";
type Handler = (event: {
  point: { x: number; y: number };
  lngLat: [number, number];
  originalEvent: MouseEvent;
}) => void | Promise<void>;
export class MockMap {
  static instances: MockMap[] = [];
  handlers: Record<string, Handler> = {};
  canvas = document.createElement("canvas");
  hit: string | null = "E1";
  addControl = vi.fn();
  addSource = vi.fn();
  layerIds = new Set<string>();
  layerOrder: string[] = [];
  addLayer = vi.fn((layer: { id: string }, before?: string) => {
    this.layerIds.add(layer.id);
    const index = before ? this.layerOrder.indexOf(before) : -1;
    this.layerOrder.splice(
      index < 0 ? this.layerOrder.length : index,
      0,
      layer.id,
    );
  });
  moveLayer = vi.fn((id: string) => {
    this.layerOrder = this.layerOrder.filter((i) => i !== id);
    this.layerOrder.push(id);
  });
  setFilter = vi.fn();
  getLayer = vi.fn((id: string) =>
    this.layerIds.has(id) ? { id } : undefined,
  );
  setLayoutProperty = vi.fn();
  removeLayer = vi.fn((id: string) => {
    this.layerIds.delete(id);
    this.layerOrder = this.layerOrder.filter((i) => i !== id);
  });
  removeSource = vi.fn();
  setFeatureState = vi.fn();
  getSource = vi.fn(() => ({}));
  getStyle = vi.fn(() => ({ layers: [] }));
  resize = vi.fn();
  remove = vi.fn();
  options: unknown;
  constructor(options?: unknown) {
    this.options = options;
    MockMap.instances.push(this);
  }
  on(name: string, handler: Handler) {
    this.handlers[name] = handler;
    return this;
  }
  getCanvas() {
    return this.canvas;
  }
  queryRenderedFeatures() {
    return this.hit ? [{ properties: { name: this.hit } }] : [];
  }
  async fire(name: string) {
    await this.handlers[name]?.({
      point: { x: 0, y: 0 },
      lngLat: [-0.07, 51.52],
      originalEvent: new MouseEvent(name),
    });
  }
}
export class MockPopup {
  element = document.createElement("div");
  openHandler: (() => void) | undefined;
  setDOMContent(node: HTMLElement) {
    this.element.className = "district-preview";
    this.element.append(node);
    return this;
  }
  setLngLat() {
    return this;
  }
  on(event: string, handler: () => void) {
    if (event === "open") this.openHandler = handler;
    return this;
  }
  getElement() {
    return this.element;
  }
  addTo() {
    document.body.append(this.element);
    this.openHandler?.();
    return this;
  }
  remove() {
    this.element.remove();
    return this;
  }
}
export const mockedMapLibre = {
  Map: MockMap,
  Popup: MockPopup,
  NavigationControl: class {},
  setWorkerUrl: vi.fn(),
};
