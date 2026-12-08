import { useEffect, useState } from 'react'

// Rutas por hash: funcionan en GitHub Pages y con el botón "atrás" del móvil.
export type Route =
  | { name: 'home' }
  | { name: 'import' }
  | { name: 'bank'; id: string }
  | { name: 'quiz'; id: string }
  | { name: 'result'; id: string }

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [name, id] = parts
  if (name === 'import') return { name: 'import' }
  if ((name === 'bank' || name === 'quiz' || name === 'result') && id) return { name, id: decodeURIComponent(id) }
  return { name: 'home' }
}

export function href(route: Route): string {
  if (route.name === 'home') return '#/'
  if (route.name === 'import') return '#/import'
  return `#/${route.name}/${encodeURIComponent(route.id)}`
}

export function navigate(route: Route, replace = false) {
  const url = href(route)
  if (replace) {
    history.replaceState(null, '', url)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    location.hash = url
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parse(location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
