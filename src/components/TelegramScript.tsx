"use client";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready?: () => void;
        expand?: () => void;
        initDataUnsafe?: {
          user?: {
            id?: number;
            first_name?: string;
            last_name?: string;
          };
        };
      };
    };
  }
}

export const TelegramScript = () => {
  // Don't use hooks - just render nothing
  // Telegram script is loaded via Next.js Script component in layout
  return null;
};
