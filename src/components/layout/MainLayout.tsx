import React from "react";
import { Navigation } from "./Navigation";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { AIAssistant } from "../ai/AIAssistant";

interface MainLayoutProps {
  children: React.ReactNode;
}

export const MainLayout = ({ children }: MainLayoutProps) => {
  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground selection:bg-primary/30">
      {/* Background decoration */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-secondary/10 blur-[120px] rounded-full" />
      </div>

      <main className="relative z-10 flex-grow flex flex-col pt-4 pb-24 md:pb-8 px-4 md:px-8 max-w-7xl mx-auto w-full">
        <div className="flex justify-end mb-4">
          <LanguageSwitcher />
        </div>
        {children}
      </main>

      <Navigation />
      <AIAssistant />
    </div>
  );
};
