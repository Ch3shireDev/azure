import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.querySelectorAll('.confetti').forEach((el) => el.remove())
  window.location.hash = ''
})

// jsdom does not implement scrolling
window.scrollTo = () => {}
