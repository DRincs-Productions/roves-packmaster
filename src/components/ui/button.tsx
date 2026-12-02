import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Every button is a chamfered cut-frame (index.css): its fill and edge are drawn by pseudo-
// element layers whose palette follows data-variant, so the variants below only set text
// colours, and focus/invalid/disabled frames come from the same CSS.
const buttonVariants = cva(
  "group/button cut-frame inline-flex shrink-0 items-center justify-center rounded-none border border-transparent text-sm font-medium whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 ease-out motion-reduce:transition-none outline-none select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-75 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "text-primary-foreground",
        outline: "hover:text-foreground aria-expanded:text-foreground",
        secondary: "text-secondary-foreground",
        ghost: "hover:text-foreground aria-expanded:text-foreground",
        destructive: "text-destructive",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 px-2 text-xs [--cut:5px] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1 px-2.5 [--cut:6px] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        lg: "h-10 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-9",
        "icon-xs": "size-6 [--cut:5px] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 [--cut:6px]",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
