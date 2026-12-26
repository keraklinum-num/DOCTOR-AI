import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "accent" | "emergency" | "ghost";
  size?: "sm" | "md" | "lg";
  glow?: boolean;
}

export const PremiumButton = ({
  children,
  className,
  variant = "primary",
  size = "md",
  glow = false,
  ...props
}: ButtonProps) => {
  const baseStyles = "inline-flex items-center justify-center rounded-xl font-medium transition-all duration-300 active:scale-95 disabled:opacity-50 disabled:pointer-events-none";
  
  const variants = {
    primary: "bg-primary text-background hover:bg-primary/90",
    secondary: "bg-secondary text-white hover:bg-secondary/90",
    accent: "bg-accent text-background hover:bg-accent/90",
    emergency: "bg-emergency text-white hover:bg-emergency/90 shadow-[0_0_15px_rgba(255,23,68,0.4)]",
    ghost: "bg-white/5 text-white hover:bg-white/10 border border-white/10",
  };

  const sizes = {
    sm: "px-3 py-1.5 text-sm",
    md: "px-5 py-2.5 text-base",
    lg: "px-8 py-3 text-lg",
  };

  return (
    <button
      className={cn(
        baseStyles,
        variants[variant],
        sizes[size],
        glow && "animate-neon-glow",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};
