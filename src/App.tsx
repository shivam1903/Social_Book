import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { queryClient } from '@/lib/queryClient'
import { Placeholder } from '@/pages/Placeholder'

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route
              index
              element={<Placeholder title="Feed" note="Your friends' reading will show up here." />}
            />
            <Route
              path="for-you"
              element={<Placeholder title="For you" note="Books picked for your taste." />}
            />
            <Route
              path="log"
              element={<Placeholder title="Log reading" note="Log today's pages or minutes." />}
            />
            <Route
              path="shelves"
              element={<Placeholder title="Shelves" note="Want to read, Reading and Read." />}
            />
            <Route
              path="profile"
              element={<Placeholder title="Profile" note="Your stats and taste settings." />}
            />
            <Route path="*" element={<Placeholder title="Not found" note="That page does not exist." />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
