---
title: "The language picker translates the whole page with Google's website translator instead of our own dictionary"
author: Oliver
date: 2026-12-17
branch: feat/whole-page-translation
id: l-1cb48500
scope: repo
status: active
src: agent
touches:
  - app/(site)/HomeClient.tsx
  - app/(site)/globals.css
  - "app/(site)/market-insights/[slug]/page.tsx"
  - app/(site)/market-insights/page.tsx
  - app/(site)/properties/PropertiesClient.tsx
  - "app/(site)/properties/[slug]/PropertyDetailClient.tsx"
  - components/Footer.tsx
  - components/Navbar.tsx
  - components/SearchOverlay.tsx
  - components/site/CurrencyConverter.tsx
---

## Decided
- The public site is written in English. Picking French, Spanish, Arabic or Chinese loads Google's website translator, which translates everything on the page, including listing descriptions and page copy from the Studio. The old per-language dictionary only covered the interface chrome, so CMS copy stayed in English.
- `t(key)` still exists but always returns the English wording. Google translates it with the rest of the page.
- Numbers keep one format (`locale` is always en-KE), because Google rewords the text around a figure, not the figure itself.
- Arabic sets `<html dir="rtl">`. Maps, phone numbers, prices and the wordmark stay left to right.
- Swahili is deliberately not offered.

## Watch out
- Anything that must not be reworded (prices, currency codes, the wordmark, language names) needs `className="notranslate" translate="no"`. Use the `Price` component from the currency context for figures.
- Use logical classes (`ms-`, `ps-`, `start-`, `end-`, `text-start`, `border-s`) in public-site components, so the Arabic layout mirrors correctly.
- Google only translates what is painted on screen. A hidden or background browser tab stays in English, so test with a visible tab.
- The `googtrans` cookie is per host, not per port, so on localhost it carries over between projects running on different ports.

In the code: context/LanguageContext.tsx (loadTranslator, writeCookie, guardDomForTranslation, UNTRANSLATED_PATHS), context/CurrencyContext.tsx (Price), app/(site)/globals.css ("Whole-page translation" and the RTL block at the end).
