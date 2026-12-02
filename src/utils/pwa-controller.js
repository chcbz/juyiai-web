// First activation claims the already-current page. Only replacing its controller needs a reload.
export function watchControllerUpdates(workers, reload) {
  let current = workers.controller
  workers.addEventListener('controllerchange', () => {
    const next = workers.controller
    const replaced = current && next && current !== next
    current = next
    if (replaced) reload()
  })
}
