const fs = require('fs');
const path = require('path');

// --- NOUVEAUX TARIFS CHREOL EMPIRE ---
const TARIFS = [
  { valeur: 10, prix: 8500 },
  { valeur: 15, prix: 12800 },
  { valeur: 20, prix: 15800 },
  { valeur: 25, prix: 18500 },
  { valeur: 30, prix: 24000 },
  { valeur: 40, prix: 31400 },
  { valeur: 50, prix: 35800 },
  { valeur: 75, prix: 54000 },
  { valeur: 80, prix: 59800 },
  { valeur: 100, prix: 72500 },
  { valeur: 150, prix: 103800 },
  { valeur: 200, prix: 136000 },
  { valeur: 300, prix: 205000 },
  { valeur: 500, prix: 340000 },
];

// --- SERVICES SUPPORTÉS ---
const SERVICES = [
  { id: 'psn', nom: 'PlayStation Network (PSN)', slug: 'psn' },
  { id: 'itunes', nom: 'Apple iTunes / App Store', slug: 'itunes' },
  { id: 'roblox', nom: 'Roblox', slug: 'roblox' },
  { id: 'steam', nom: 'Steam', slug: 'steam' },
  { id: 'razer', nom: 'Razer Gold', slug: 'razer' },
  { id: 'nintendo', nom: 'Nintendo eShop', slug: 'nintendo' },
];

const SITE_URL = 'https://shop.chreolempire.com';
const BRAND = 'Chreol Empire';

function escapeCSV(str) {
  if (typeof str !== 'string') return str;
  return `"${str.replace(/"/g, '""')}"`;
}

function generateCSV() {
  const headers = [
    'id', 'title', 'description', 'link', 'image_link', 
    'availability', 'price', 'condition', 'google_product_category', 'brand', 'identifier_exists'
  ].join(',');

  const rows = [];

  for (const service of SERVICES) {
    for (const tarif of TARIFS) {
      const id = `CE-${service.id.toUpperCase()}-${tarif.valeur}`;
      const title = `Carte Cadeau ${service.nom} ${tarif.valeur} EUR/USD`;
      const description = `Service de livraison de code numérique ${service.nom} (${tarif.valeur} EUR/USD). Livraison rapide et sécurisée via WhatsApp. Paiement Mobile Money accepté.`;
      const link = `${SITE_URL}/produit/${service.slug}-${tarif.valeur}`;
      const imageLink = `${SITE_URL}/images/${service.id}.jpg`; // À adapter avec vos vrais chemins d'images
      const availability = 'in stock';
      const price = `${tarif.prix} XAF`;
      const condition = 'new';
      const category = 'Gift Cards > Digital Gift Cards';
      const brand = BRAND;
      const identifierExists = 'FALSE';

      const row = [
        id,
        escapeCSV(title),
        escapeCSV(description),
        link,
        imageLink,
        availability,
        price,
        condition,
        escapeCSV(category),
        brand,
        identifierExists
      ].join(',');

      rows.push(row);
    }
  }

  return [headers, ...rows].join('\n');
}

// --- EXÉCUTION ---
const outputDir = path.join(__dirname, '..', 'public');
const outputPath = path.join(outputDir, 'flux_produits_chreol.csv');

// Créer le dossier public s'il n'existe pas
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const csvContent = generateCSV();
fs.writeFileSync(outputPath, csvContent, 'utf8');

console.log(`✅ Flux Google Merchant généré avec succès !`);
console.log(`📁 Fichier sauvegardé : ${outputPath}`);
console.log(`🌐 URL publique cible : https://shop.chreolempire.com/flux_produits_chreol.csv`);
console.log(`📦 Nombre de produits générés : ${SERVICES.length * TARIFS.length}`);