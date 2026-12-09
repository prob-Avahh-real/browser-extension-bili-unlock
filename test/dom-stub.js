export function makeEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    id: '',
    children: [],
    isConnected: true,
    _listeners: {},
    _html: '',
    textContent: '',
    style: {},
    dataset: {},
    appendChild(child) {
      this.children.push(child);
      child.isConnected = true;
      return child;
    },
    remove() {
      this.isConnected = false;
    },
    addEventListener(type, fn) {
      (this._listeners[type] ??= []).push(fn);
    },
    fire(type, event = {}) {
      const results = [];
      for (const fn of this._listeners[type] || []) results.push(fn(event));
      return Promise.all(results);
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    getAttribute() {
      return null;
    },
    closest() {
      return null;
    },
    click() {},
    dispatchEvent() {
      return true;
    },
  };
  Object.defineProperty(el, 'innerHTML', {
    get() {
      return this._html;
    },
    set(v) {
      this._html = v;
    },
  });
  return el;
}
