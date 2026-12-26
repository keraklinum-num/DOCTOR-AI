"use client";
import React from 'react';
import { useLocale } from 'next-intl';
import { useRouter, usePathname } from '../i18n/routing';
import { Globe } from 'lucide-react';

export const LanguageSwitcher = () => {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const handleLanguageChange = (newLocale: string) => {
    router.replace(pathname, { locale: newLocale });
  };

  const languages = [
    { code: 'uz', label: 'UZ' },
    { code: 'ru', label: 'RU' },
    { code: 'en', label: 'EN' },
  ];

  return (
    <div className="flex items-center gap-2 bg-white/5 backdrop-blur-md border border-white/10 rounded-full px-2 py-1">
      <Globe size={14} className="text-primary/70 ml-1" />
      <div className="flex gap-1">
        {languages.map((lang) => (
          <button
            key={lang.code}
            onClick={() => handleLanguageChange(lang.code)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
              locale === lang.code
                ? 'bg-primary text-background'
                : 'text-white/50 hover:text-white/80'
            }`}
          >
            {lang.label}
          </button>
        ))}
      </div>
    </div>
  );
};
