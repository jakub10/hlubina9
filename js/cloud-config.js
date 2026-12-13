// HLUBINA 9 – adresa Supabase a VEŘEJNÝ klíč (sb_publishable_…).
// Tenhle soubor vidí každý hráč. Tajný klíč (sb_secret_… nebo service_role)
// sem NIKDY nepatří. Data chrání pravidla v supabase/schema.sql.
// Když jsou hodnoty prázdné, účty jsou vypnuté a hráče spojuje PeerJS.
(function (root) {
  'use strict';
  const cloudConfig = {
    url: 'https://hqticlaxgxcffqtxafzo.supabase.co',
    key: 'sb_publishable_cSFTzE9hbUuztOvH9HRA3g_qGiqNPjJ',
    // Přihlášení přes Kamosféru (jiný Supabase projekt). Taky jen veřejné hodnoty:
    // adresa, veřejný klíč a jméno poskytovatele v Supabase hry (Auth → Providers).
    kamosfera: {
      url: 'https://zwgvspvgtfpjoolvvfxc.supabase.co',
      key: 'sb_publishable_7zdF9nTkiCl1bNGXOLnM4A_uJUtMvcC',
      provider: 'custom:kamosfera',
      site: 'https://kamosfera.online',
    },
  };
  root.H9 = Object.assign(root.H9 || {}, { cloudConfig });
  if (typeof module !== 'undefined' && module.exports) module.exports = cloudConfig;
})(typeof window !== 'undefined' ? window : globalThis);
