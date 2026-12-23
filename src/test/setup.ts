import '@testing-library/jest-dom/vitest';

// jsdom has no HTMLDialogElement.showModal/close. Stub the open attribute so
// components built on native <dialog> can be tested.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    openers.set(this, document.activeElement);
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
    // In a browser nothing inside a closed dialog can hold focus. In jsdom it can, and
    // React puts it back there while it commits, so the opener gets it after that.
    const opener = openers.get(this);
    queueMicrotask(() => {
      if (this.contains(document.activeElement) && opener instanceof HTMLElement) opener.focus();
    });
  };
  // A browser turns Escape into a cancel event on the top modal dialog.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const top = [...document.querySelectorAll('dialog[open]')].pop();
    top?.dispatchEvent(new Event('cancel', { cancelable: true }));
  });
}

// jsdom has no popover API either. An attribute stands in for :popover-open, and a
// click on a popovertarget button toggles its popover, as a browser does.
if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.togglePopover) {
  const OPEN = 'data-test-popover-open';
  const toggle = (element: HTMLElement, open: boolean) => {
    if (element.hasAttribute(OPEN) === open) return;
    const states = { oldState: open ? 'closed' : 'open', newState: open ? 'open' : 'closed' };
    element.dispatchEvent(Object.assign(new Event('beforetoggle'), states));
    element.toggleAttribute(OPEN, open);
    element.dispatchEvent(Object.assign(new Event('toggle'), states));
  };
  HTMLElement.prototype.showPopover = function showPopover() {
    toggle(this, true);
  };
  HTMLElement.prototype.hidePopover = function hidePopover() {
    toggle(this, false);
  };
  HTMLElement.prototype.togglePopover = function togglePopover(force) {
    const open = typeof force === 'boolean' ? force : !this.hasAttribute(OPEN);
    toggle(this, open);
    return open;
  };
  const matches = Element.prototype.matches;
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ':popover-open' ? this.hasAttribute(OPEN) : matches.call(this, selector);
  } as typeof matches;
  const querySelector = Element.prototype.querySelector;
  Element.prototype.querySelector = function (this: Element, selector: string) {
    return querySelector.call(this, selector.replaceAll(':popover-open', `[${OPEN}]`));
  } as typeof querySelector;
  Element.prototype.scrollIntoView ??= () => undefined;
  document.addEventListener('click', (event) => {
    const target = (event.target as Element).closest('[popovertarget]')?.getAttribute('popovertarget');
    if (target && !event.defaultPrevented) document.getElementById(target)?.togglePopover();
  });
}
