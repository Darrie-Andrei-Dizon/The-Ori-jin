// ORIJIN – shared Tailwind theme. Loaded right after the Tailwind CDN script on every page.
// Change a brand color or font here and every page follows.
tailwind.config = {
  theme: {
    extend: {
      colors: {
        'primary': '#084BAC',        // cobalt: text, buttons, outlines
        'primary-deep': '#06357A',   // pressed / hover
        'on-primary': '#FFFFFF',
        'secondary': '#FFF2A3',      // butter yellow
        'on-secondary': '#084BAC',
        'surface': '#FFFDF6',        // page cream
        'surface-variant': '#FFF8D6',
        'tint': '#E9F0FB',           // pale blue panels
        'danger': '#B3261E',
        'ok': '#1E7B4D'
      },
      fontFamily: {
        'display': ['"Boogaloo"', 'sans-serif'],
        'headline': ['"Boogaloo"', 'sans-serif'],
        'title': ['"Capriola"', 'sans-serif'],
        'body': ['"Capriola"', 'sans-serif']
      },
      fontSize: {
        'display-xl': ['64px', { lineHeight: '64px' }],
        'display-lg': ['44px', { lineHeight: '46px' }],
        'display-md': ['34px', { lineHeight: '38px' }],
        'headline-lg': ['28px', { lineHeight: '32px' }],
        'headline-md': ['22px', { lineHeight: '26px' }],
        'headline-sm': ['18px', { lineHeight: '22px' }],
        'title-lg': ['18px', { lineHeight: '24px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '22px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '26px' }],
        'body-md': ['14px', { lineHeight: '22px' }],
        'body-sm': ['13px', { lineHeight: '19px' }],
        'body-xs': ['12px', { lineHeight: '17px' }],
        'label-sm': ['11px', { lineHeight: '14px', fontWeight: '600' }]
      },
      borderRadius: { 'xl': '20px', '2xl': '24px', '3xl': '32px' },
      boxShadow: {
        'pop': '0 3px 0 0 #084BAC',          // the "sticker" offset shadow
        'pop-lg': '0 6px 0 0 #084BAC',
        'lift': '0 18px 40px -18px rgba(8,75,172,.45)'
      },
      maxWidth: { 'shop': '1180px' }
    }
  }
};
