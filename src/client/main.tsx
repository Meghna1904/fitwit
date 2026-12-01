import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import './theme.css'
import './illustrations/illustrations.css'

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.DEV && location.pathname === '/dev/illustrations') {
  void import('./illustrations/IllustrationGallery').then(({ IllustrationGallery }) => root.render(<IllustrationGallery />))
} else {
  root.render(<App />)
}
