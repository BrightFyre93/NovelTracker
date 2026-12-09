import { nextTick, onMounted, watch, type Ref } from 'vue'

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Keyboard handling shared by the app's modal dialogs: focus moves into the
 * dialog when it opens (to `initialSelector`, or the first control), Tab and
 * Shift+Tab stay inside it, and focus goes back to the control that opened it.
 *
 * `trapTab` belongs on the dialog's keydown handler for Tab.
 */
export function useDialogFocus(
  isOpen: () => boolean,
  container: Ref<HTMLElement | null>,
  initialSelector = '[autofocus]'
) {
  // The control that had focus when the dialog opened.
  let opener: HTMLElement | null = null

  function focusableElements(): HTMLElement[] {
    return container.value ? [...container.value.querySelectorAll<HTMLElement>(FOCUSABLE)] : []
  }

  function focusInitialControl(): void {
    const initial =
      container.value?.querySelector<HTMLElement>(initialSelector) ?? focusableElements()[0]
    initial?.focus()
    if (initial instanceof HTMLInputElement && initial.type === 'text') initial.select()
  }

  function trapTab(event: KeyboardEvent): void {
    const controls = focusableElements()
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (!first || !last) return
    const active = document.activeElement
    const outside = !container.value?.contains(active)
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault()
      first.focus()
    }
  }

  watch(isOpen, async (open) => {
    if (open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()
      focusInitialControl()
      return
    }
    const target = opener
    opener = null
    await nextTick()
    // A control that is now disabled (busy with the action just taken) cannot take focus.
    if (target?.isConnected && !(target as HTMLButtonElement).disabled) target.focus()
  })

  onMounted(() => {
    if (isOpen()) void nextTick(focusInitialControl)
  })

  return { trapTab }
}
