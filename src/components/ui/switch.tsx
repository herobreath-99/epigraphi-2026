import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-[#D5A644]/35 transition-all duration-200 data-[state=checked]:bg-gradient-to-r data-[state=checked]:from-[#D5A644] data-[state=checked]:to-[#FFD36B] data-[state=checked]:shadow-[0_0_12px_rgba(255,211,107,0.35)] data-[state=unchecked]:bg-[#1B120D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD36B]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0908] disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-5 w-5 rounded-full bg-[#FFF8E9] shadow-lg ring-0 transition-transform duration-200 data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0",
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
