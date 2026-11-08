import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { BranchesProvider } from './branches/provider'
import { StoreProvider } from './store/store'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <BranchesProvider>
        <App />
      </BranchesProvider>
    </StoreProvider>
  </StrictMode>
)
