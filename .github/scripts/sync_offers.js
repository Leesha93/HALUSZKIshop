// Przy publikacji strony zapisuje świeżą kopię ofert (zapas na wypadek niedostępnego Supabase i źródło podglądów)
const fs = require('fs');
const path = require('path');
const { fetchOffers } = require('../../supabase_data.js');

(async () => {
    const rows = await fetchOffers(20000);
    if (!rows) {
        console.log('::warning::Brak danych z Supabase, publikuję kopię z repozytorium.');
        return;
    }
    const out = path.resolve(__dirname, '..', '..', 'shop_list_data.js');
    fs.writeFileSync(out, `// Kopia ofert z Supabase, tworzona przy publikacji strony. Ofert nie edytuje się tutaj.\nconst SHOP_LIST_DATA = ${JSON.stringify(rows, null, 2)};\n`);
    console.log(`Zapisano ${rows.length} ofert z Supabase.`);
})();
