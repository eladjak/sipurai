import { ToastProvider } from "@/components/ui/toast"

export function Toaster({ children = null }) {
  return <ToastProvider>{children}</ToastProvider>
}
