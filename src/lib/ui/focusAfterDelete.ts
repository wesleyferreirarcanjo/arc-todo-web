/** For `returnFocus`: a delete can remove the button that opened its dialog. */
export function focusAfterDelete(): HTMLElement | null {
  const parent = [...document.querySelectorAll('dialog[open]')].pop();
  return parent?.querySelector('button') ?? document.getElementById('app-main');
}
