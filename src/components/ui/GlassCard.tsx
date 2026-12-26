import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "blue" | "accent";
  hover?: boolean;
}

export const GlassCard = ({
  children,
  className,
  variant = "default",
  hover = false,
  ...props
}: GlassCardProps) => {
  const variants = {
    default: "glass",
    blue: "glass-blue",
    accent: "bg-secondary/10 backdrop-blur-md border border-secondary/20",
  };

  return (
    <div
      className={cn(
        "rounded-2xl p-4 transition-all duration-300",
        variants[variant],
        hover && "hover:translate-y-[-2px] hover:shadow-[0_0_20px_rgba(0,212,255,0.2)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};
