import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, CheckCircle2, AlertTriangle, Info } from "lucide-react";

import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative w-full rounded-xl border-r-4 p-4 flex gap-3 items-start text-sm",
  {
    variants: {
      variant: {
        default:
          "bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 border-r-blue-500 text-blue-900 dark:text-blue-100",
        destructive:
          "bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 border-r-red-500 text-red-900 dark:text-red-100",
        success:
          "bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900/50 border-r-green-500 text-green-900 dark:text-green-100",
        warning:
          "bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 border-r-amber-500 text-amber-900 dark:text-amber-100",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

const variantIconMap = {
  default: <Info className="h-4 w-4 shrink-0 text-blue-500 mt-0.5" />,
  destructive: <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />,
  success: <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500 mt-0.5" />,
  warning: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />,
};

type AlertVariant = "default" | "destructive" | "success" | "warning";

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant = "default", children, ...props }, ref) => {
  const icon = variantIconMap[(variant as AlertVariant) ?? "default"];
  return (
    <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props}>
      {icon}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
});
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h5 ref={ref} className={cn("font-semibold leading-snug", className)} {...props} />
  ),
);
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("mt-0.5 text-xs opacity-85 leading-relaxed", className)} {...props} />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };
