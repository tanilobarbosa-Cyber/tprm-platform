import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive: "border-destructive/40 bg-destructive/5 text-destructive",
        info: "border-primary/30 bg-primary/5 text-foreground",
        // Atenção: pede ação, mas nada foi perdido. Texto escuro sobre fundo do tom (contraste 4,5:1+).
        warning: "border-warning/40 bg-warning/10 text-warning-text dark:bg-warning/15",
        // Sucesso: confirma o que foi gravado. Use role="status" para o leitor de tela anunciar.
        success: "border-success/40 bg-success/10 text-success-text dark:bg-success/15",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div className={cn(alertVariants({ variant }), className)} {...props} />;
}
