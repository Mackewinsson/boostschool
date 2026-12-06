"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  getNextLocale,
  LOCALE_COOKIE,
  type Locale,
} from "@/lib/locale";

type LanguageToggleProps = {
  locale: Locale;
  ariaLabel: string;
  onLocaleChange?: (next: Locale) => void;
};

export function LanguageToggle({
  locale,
  ariaLabel,
  onLocaleChange,
}: LanguageToggleProps) {
  const router = useRouter();
  const [override, setOverride] = useState<{
    base: Locale;
    value: Locale;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const optimisticLocale =
    override && override.base === locale ? override.value : locale;

  const toggle = () => {
    const next = getNextLocale(optimisticLocale);
    setOverride({ base: locale, value: next });
    localStorage.setItem(LOCALE_COOKIE, next);
    document.cookie = `${LOCALE_COOKIE}=${next};path=/;max-age=31536000;SameSite=Lax`;
    document.documentElement.lang = next;
    onLocaleChange?.(next);
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={ariaLabel}
      aria-busy={isPending}
      className="flex h-9 min-w-9 items-center justify-center rounded-lg border border-border-strong bg-card px-2 text-xs font-bold tracking-wide text-fg-muted transition-all duration-200 hover:bg-card-hover hover:text-fg"
    >
      {optimisticLocale.toUpperCase()}
    </button>
  );
}
