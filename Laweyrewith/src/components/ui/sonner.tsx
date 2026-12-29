import { Toaster as Sonner, toast } from "sonner";
import { useTheme } from "@/hooks/useTheme";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-center"
      visibleToasts={2}
      duration={3000}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast: [
            "group toast flex items-start gap-3 !rounded-xl !border-s-4 !p-3 sm:!p-4 !shadow-lg",
            "!bg-white dark:!bg-slate-900",
            "!text-slate-800 dark:!text-slate-100",
            "!border !border-slate-100 dark:!border-slate-800",
            "!border-s-blue-500",
          ].join(" "),
          title: "!text-sm !font-semibold !leading-snug",
          description: "!mt-0.5 !text-xs !text-muted-foreground !leading-relaxed",
          success: "!border-s-green-500",
          error: "!border-s-red-500",
          warning: "!border-s-amber-500",
          info: "!border-s-blue-500",
          actionButton: "!bg-primary !text-primary-foreground !rounded-lg !text-xs !px-3 !py-1.5",
          cancelButton: "!bg-muted !text-muted-foreground !rounded-lg !text-xs !px-3 !py-1.5",
          closeButton: [
            "!absolute !end-1.5 !top-1.5 !rounded-md !p-1 !opacity-0 !transition-all",
            "group-hover:!opacity-100 hover:!bg-black/5 dark:hover:!bg-white/10",
          ].join(" "),
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
