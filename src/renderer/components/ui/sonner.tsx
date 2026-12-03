import { Toaster as Sonner, type ToasterProps } from "sonner";

// shadcn's sonner without next-themes: the app is always dark and styles toasts from its theme
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "!bg-lol-card !border-lol-border !text-lol-text-bright font-sans shadow-lg shadow-black/40",
          description: "!text-lol-text",
          actionButton: "!bg-lol-card-hover !text-lol-text-bright",
        },
      }}
      {...props}
    />
  );
}
