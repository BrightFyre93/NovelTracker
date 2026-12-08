import { onUnmounted, ref, watch } from 'vue'

/**
 * One clock shared by everything that shows a running time. It ticks once a
 * second, and only while at least one user of it says it is active, so a queue
 * with nothing downloading has no timer running at all.
 */
const now = ref(Date.now())
let subscribers = 0
let timer: ReturnType<typeof setInterval> | undefined

function start(): void {
  if (timer) return
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
}

function stop(): void {
  if (!timer) return
  clearInterval(timer)
  timer = undefined
}

/** Returns the current time in milliseconds, updating every second while `active()` is true. */
export function useSharedClock(active: () => boolean) {
  let subscribed = false

  function sync(isActive: boolean): void {
    if (isActive && !subscribed) {
      subscribed = true
      subscribers += 1
      start()
    } else if (!isActive && subscribed) {
      subscribed = false
      subscribers -= 1
      if (subscribers === 0) stop()
    }
  }

  watch(active, sync, { immediate: true })
  onUnmounted(() => sync(false))
  return now
}
