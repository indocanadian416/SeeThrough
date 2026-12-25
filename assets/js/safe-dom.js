// Read pasted content only through the browser's own prototype getters and methods.
// A pasted element named "attributes", "body" or "querySelectorAll" can replace a
// property on its document or form, but it cannot change these captured functions.

const call = Reflect.apply;

function getter(proto, name) {
  const d = Object.getOwnPropertyDescriptor(proto, name);
  if (!d || typeof d.get !== 'function') throw new Error(`Browser feature missing: ${name}`);
  const g = d.get;
  return (o) => call(g, o, []);
}
function setter(proto, name) {
  const d = Object.getOwnPropertyDescriptor(proto, name);
  if (!d || typeof d.set !== 'function') throw new Error(`Browser feature missing: ${name}`);
  const s = d.set;
  return (o, v) => call(s, o, [v]);
}
function method(proto, name) {
  const d = Object.getOwnPropertyDescriptor(proto, name);
  if (!d || typeof d.value !== 'function') throw new Error(`Browser feature missing: ${name}`);
  const f = d.value;
  return (o, ...args) => call(f, o, args);
}

export const HTML_NS = 'http://www.w3.org/1999/xhtml';
export const ELEMENT = 1;
export const TEXT = 3;
export const CDATA = 4;
export const COMMENT = 8;
export const PI = 7;

export const nodeType = getter(Node.prototype, 'nodeType');
export const firstChild = getter(Node.prototype, 'firstChild');
export const nextSibling = getter(Node.prototype, 'nextSibling');
export const parentNode = getter(Node.prototype, 'parentNode');
export const charData = getter(CharacterData.prototype, 'data');
export const piTarget = getter(ProcessingInstruction.prototype, 'target');
export const localName = getter(Element.prototype, 'localName');
export const namespaceURI = getter(Element.prototype, 'namespaceURI');
export const attributes = getter(Element.prototype, 'attributes');
export const mapLength = getter(NamedNodeMap.prototype, 'length');
export const mapItem = method(NamedNodeMap.prototype, 'item');
export const attrName = getter(Attr.prototype, 'name');
export const attrValue = getter(Attr.prototype, 'value');
export const templateContent = getter(HTMLTemplateElement.prototype, 'content');
export const documentElement = getter(Document.prototype, 'documentElement');
export const docBody = getter(Document.prototype, 'body');
export const docHead = getter(Document.prototype, 'head');
export const getAttribute = method(Element.prototype, 'getAttribute');
export const setAttribute = method(Element.prototype, 'setAttribute');
export const removeAttribute = method(Element.prototype, 'removeAttribute');
export const getAttributeNames = method(Element.prototype, 'getAttributeNames');
export const createElement = method(Document.prototype, 'createElement');
export const createTextNode = method(Document.prototype, 'createTextNode');
export const createComment = method(Document.prototype, 'createComment');
export const createFragment = method(Document.prototype, 'createDocumentFragment');
export const createRange = method(Document.prototype, 'createRange');
export const querySelectorAll = method(Document.prototype, 'querySelectorAll');
export const elementFromPoint = method(Document.prototype, 'elementFromPoint');
export const elementsFromPoint = method(Document.prototype, 'elementsFromPoint');
export const adoptNode = method(Document.prototype, 'adoptNode');
export const appendChild = method(Node.prototype, 'appendChild');
export const insertBefore = method(Node.prototype, 'insertBefore');
export const removeChild = method(Node.prototype, 'removeChild');
export const replaceChildren = method(Element.prototype, 'replaceChildren');
export const contains = method(Node.prototype, 'contains');
export const getBoundingClientRect = method(Element.prototype, 'getBoundingClientRect');
export const selectNodeContents = method(Range.prototype, 'selectNodeContents');
export const rangeRects = method(Range.prototype, 'getClientRects');
export const textContentGet = getter(Node.prototype, 'textContent');
export const textContentSet = setter(Node.prototype, 'textContent');
export const setAdoptedSheets = setter(Document.prototype, 'adoptedStyleSheets');

// Collect the text inside a node (for scripts, templates and similar), with a limit.
export function collectText(root, budget) {
  let out = '';
  const stack = [firstChild(root)];
  while (stack.length) {
    const node = stack[stack.length - 1];
    if (!node) { stack.pop(); continue; }
    stack[stack.length - 1] = nextSibling(node);
    budget.count();
    const t = nodeType(node);
    if (t === TEXT || t === CDATA) {
      out += charData(node);
    } else if (t === ELEMENT) {
      if (stack.length > budget.maxDepth) budget.fail('nesting');
      if (localName(node) === 'template' && namespaceURI(node) === HTML_NS) stack.push(firstChild(templateContent(node)));
      else stack.push(firstChild(node));
      out += ' ';
    }
    if (out.length > 2000000) budget.fail('size');
  }
  return out;
}
