import { Toaster as Sonner, type ToasterProps } from "sonner";

// shadcn's sonner without next-themes: toasts take their colours from the app's theme, dark and light
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      dir="ltr"
      theme="dark"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "!bg-lol-card !border-lol-border !text-lol-text-bright font-sans",
          title: "!text-body !font-semibold",
          description: "!text-caption !text-lol-text",
          actionButton: "!bg-card-active !text-label !text-lol-text-bright",
          // Its place comes from a transform, which the shared button hover would replace
          closeButton:
            "![transform:var(--toast-close-button-transform)] !border-lol-border !bg-lol-card !text-lol-text hover:!text-lol-text-bright",
        },
      }}
      {...props}
    />
  );
}
