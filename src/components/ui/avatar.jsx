
import * as React from "react";
import { toAppImageUrl } from "@/lib/imageUrl";
import { cn } from "@/lib/utils";

/* The letter sits underneath and the picture covers it. No address, or a picture that failed, shows the letter. */
const Avatar = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",
      className
    )}
    {...props}
  />
));
Avatar.displayName = "Avatar";

const AvatarImage = React.forwardRef(({ className, src, alt = "", onError, ...props }, ref) => {
  const [failedSrc, setFailedSrc] = React.useState(null);
  if (!src || failedSrc === src) return null;
  return (
    <img
      ref={ref}
      src={toAppImageUrl(src)}
      alt={alt}
      className={cn("absolute inset-0 aspect-square h-full w-full object-cover", className)}
      {...props}
      onError={event => { setFailedSrc(src); onError?.(event); }}
    />
  );
});
AvatarImage.displayName = "AvatarImage";

const AvatarFallback = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "flex h-full w-full items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800",
      className
    )}
    {...props}
  />
));
AvatarFallback.displayName = "AvatarFallback";

export { Avatar, AvatarImage, AvatarFallback };
