'use strict';
/* CardMe – known brands: [key, name, category, background, text colour, lettering, text on the card if different, code type].
   The shops' own logos are in logo/ (they belong to their owners and only show whose card it is); a shop without one gets its name in letters. */
const CARD_CATS = [
  ['super', 'Supermarket', 'cumparaturi', '#E8650A'], ['farmacii', 'Farmacie', 'cross', '#2EB87A'], ['moda', 'Modă', 'shirt', '#E84D8A'],
  ['frumusete', 'Frumusețe', 'lipstick', '#D9467A'], ['casa', 'Casă și grădină', 'home', '#B7791F'], ['electro', 'Electronice', 'plug', '#3478F6'],
  ['benzinarii', 'Benzinărie', 'fuel', '#EB4240'], ['sport', 'Sport', 'dumbbell', '#1AA3B8'], ['copii', 'Copii și jucării', 'game', '#F2A51A'],
  ['carti', 'Cărți', 'book', '#7A5A3C'], ['mancare', 'Restaurant și cafenea', 'forkknife', '#C2571A'], ['timp', 'Timp liber', 'film', '#5F7286'],
  ['animale', 'Animale', 'paw', '#8A6D3B'], ['calatorii', 'Călătorii', 'vacante', '#2F80ED'], ['altele', 'Altele', 'carduri', '#5F7286'],
];
const BRANDS = [
  ['kaufland', 'Kaufland', 'super', '#E10915', '#fff', 'heavy', '', 'QRCode'], ['lidl', 'Lidl', 'super', '#0F3277', '#FFF000', 'heavy', '', 'QRCode'],
  ['auchan', 'Auchan', 'super', '#E01E26', '#fff', 'heavy'], ['mega', 'Mega Image', 'super', '#EB1400', '#fff', 'cond', 'MEGA IMAGE', 'EAN13'],
  ['penny', 'Penny', 'super', '#D41F21', '#fff', 'ital', 'PENNY.', 'EAN13'], ['carrefour', 'Carrefour', 'super', '#003E88', '#fff', 'serif', '', 'EAN13'],
  ['ladoipasi', 'La Doi Pași', 'super', '#6DB33F', '#fff', 'heavy', 'LaDoiPași'], ['profi', 'Profi', 'super', '#ED1C24', '#fff', 'heavy', 'PROFI'],
  ['metro', 'Metro', 'super', '#003B7E', '#FFED00', 'heavy', 'METRO'], ['selgros', 'Selgros', 'super', '#E2001A', '#fff', 'cond', 'SELGROS'],
  ['supeco', 'Supeco', 'super', '#FFD400', '#D8121B', 'heavy', 'supeco'], ['annabella', 'Annabella', 'super', '#C8102E', '#fff', 'serif'],
  ['catena', 'Catena', 'farmacii', '#3BB54A', '#fff', 'wide', 'CATENA', 'EAN13'], ['drmax', 'Dr. Max', 'farmacii', '#52C322', '#fff', 'heavy', 'Dr.Max+'],
  ['dona', 'Farmacia Dona', 'farmacii', '#005DB9', '#fff', 'cond', 'Farmaciile DONA', 'ITF'], ['helpnet', 'Help Net', 'farmacii', '#F58220', '#fff', 'cond'],
  ['sensiblu', 'Sensiblu', 'farmacii', '#0072BC', '#fff', 'heavy'], ['tei', 'Farmacia Tei', 'farmacii', '#00853F', '#fff', 'heavy'],
  ['ropharma', 'Ropharma', 'farmacii', '#E30613', '#fff', 'heavy'], ['minifarm', 'Minifarm', 'farmacii', '#00A19A', '#fff', 'heavy'],
  ['springfarma', 'Spring Farma', 'farmacii', '#7AB800', '#fff', 'heavy'],
  ['hm', 'H&M', 'moda', '#F0F0F0', '#CC071E', 'ital', '', 'Code128'], ['ca', 'C&A', 'moda', '#fff', '#E3000F', 'heavy'], ['waikiki', 'LC Waikiki', 'moda', '#0055A4', '#fff', 'heavy'],
  ['zara', 'Zara', 'moda', '#fff', '#111', 'serif', 'ZARA'], ['bershka', 'Bershka', 'moda', '#fff', '#111', 'heavy', 'BERSHKA'], ['pullbear', 'Pull&Bear', 'moda', '#fff', '#111', 'cond', 'PULL&BEAR'],
  ['stradivarius', 'Stradivarius', 'moda', '#fff', '#111', 'serif'], ['massimodutti', 'Massimo Dutti', 'moda', '#fff', '#111', 'serif'], ['mango', 'Mango', 'moda', '#fff', '#111', 'wide', 'MANGO'], ['sinsay', 'Sinsay', 'moda', '#fff', '#111', 'heavy', 'sinsay'],
  ['pepco', 'Pepco', 'moda', '#0A4DA2', '#fff', 'heavy', 'PEPCO'], ['newyorker', 'New Yorker', 'moda', '#111', '#fff', 'cond', 'NEW YORKER'],
  ['reserved', 'Reserved', 'moda', '#111', '#fff', 'wide', 'RESERVED'], ['ccc', 'CCC', 'moda', '#F47A00', '#fff', 'heavy'], ['deichmann', 'Deichmann', 'moda', '#00853E', '#fff', 'heavy', 'DEICHMANN'],
  ['humanic', 'Humanic', 'moda', '#D6001C', '#fff', 'heavy', 'HUMANIC'], ['takko', 'Takko', 'moda', '#E2001A', '#fff', 'heavy', 'TAKKO'], ['tezyo', 'Tezyo', 'moda', '#111', '#fff', 'wide', 'TEZYO'],
  ['otter', 'Otter', 'moda', '#1F1F1F', '#fff', 'wide', 'OTTER'], ['benvenuti', 'Benvenuti', 'moda', '#B5121B', '#fff', 'serif'], ['officeshoes', 'Office Shoes', 'moda', '#111', '#fff', 'cond', 'OFFICE SHOES'],
  ['calzedonia', 'Calzedonia', 'moda', '#0B2B5C', '#fff', 'wide', 'CALZEDONIA'], ['intimissimi', 'Intimissimi', 'moda', '#7B1E2B', '#fff', 'serif'], ['peekcloppenburg', 'Peek & Cloppenburg', 'moda', '#111', '#fff', 'serif'],
  ['dm', 'dm', 'frumusete', '#fff', '#002878', 'ital'], ['sephora', 'Sephora', 'frumusete', '#111', '#fff', 'wide', 'SEPHORA'], ['douglas', 'Douglas', 'frumusete', '#9BDCD2', '#10312D', 'serif'],
  ['yvesrocher', 'Yves Rocher', 'frumusete', '#00693C', '#fff', 'serif'], ['bodyshop', 'The Body Shop', 'frumusete', '#00483A', '#fff', 'heavy'], ['rituals', 'Rituals', 'frumusete', '#2B2B2B', '#fff', 'wide', 'RITUALS'],
  ['notino', 'Notino', 'frumusete', '#DC0069', '#fff', 'heavy', 'notino'],
  ['ikea', 'IKEA', 'casa', '#0058A3', '#FFDB00', 'heavy'], ['jysk', 'JYSK', 'casa', '#143C8A', '#fff', 'heavy'], ['dedeman', 'Dedeman', 'casa', '#F47B20', '#fff', 'heavy', 'DEDEMAN'],
  ['leroymerlin', 'Leroy Merlin', 'casa', '#66B32E', '#fff', 'heavy'], ['bricodepot', 'Brico Dépôt', 'casa', '#E2001A', '#FFED00', 'cond'], ['hornbach', 'Hornbach', 'casa', '#F7941D', '#1D1D1B', 'heavy', 'HORNBACH'],
  ['mobexpert', 'Mobexpert', 'casa', '#C8102E', '#fff', 'heavy'], ['xxxlutz', 'XXXLutz', 'casa', '#E2001A', '#fff', 'heavy'],
  ['altex', 'Altex', 'electro', '#E30613', '#fff', 'heavy', 'ALTEX'], ['mediagalaxy', 'Media Galaxy', 'electro', '#1B1464', '#fff', 'heavy'], ['flanco', 'Flanco', 'electro', '#E4002B', '#fff', 'heavy', 'flanco'], ['emag', 'eMAG', 'electro', '#005EB8', '#fff', 'heavy'],
  ['petrom', 'Petrom', 'benzinarii', '#003A70', '#FFD100', 'heavy', 'PETROM'], ['omv', 'OMV', 'benzinarii', '#002F6C', '#A4D233', 'heavy'], ['rompetrol', 'Rompetrol', 'benzinarii', '#D71920', '#fff', 'heavy', 'ROMPETROL'],
  ['mol', 'MOL', 'benzinarii', '#C8102E', '#fff', 'heavy'], ['lukoil', 'Lukoil', 'benzinarii', '#ED1B34', '#fff', 'heavy', 'LUKOIL'], ['socar', 'Socar', 'benzinarii', '#00529B', '#fff', 'heavy', 'SOCAR'],
  ['decathlon', 'Decathlon', 'sport', '#3643BA', '#fff', 'ital', 'DECATHLON'], ['sportbonus', 'Sport & Bonus', 'sport', '#111', '#fff', 'ital', 'SPORT & BONUS'], ['intersport', 'Intersport', 'sport', '#0033A0', '#fff', 'ital', 'INTERSPORT'],
  ['hervis', 'Hervis', 'sport', '#E2001A', '#fff', 'ital', 'HERVIS'], ['worldclass', 'World Class', 'sport', '#111', '#fff', 'wide', 'WORLD CLASS'],
  ['noriel', 'Noriel', 'copii', '#E30613', '#FFE600', 'heavy'], ['smyk', 'Smyk', 'copii', '#fff', '#E30613', 'heavy', 'smyk'], ['jumbo', 'Jumbo', 'copii', '#FFDD00', '#E30613', 'heavy', 'JUMBO'],
  ['carturesti', 'Cărturești', 'carti', '#F3EFE6', '#1F1F1F', 'serif'], ['humanitas', 'Humanitas', 'carti', '#8C1D18', '#fff', 'serif', 'HUMANITAS'], ['diverta', 'Diverta', 'carti', '#F58220', '#fff', 'heavy', 'diverta'],
  ['mcdonalds', 'McDonald’s', 'mancare', '#DA291C', '#FFC72C', 'heavy'], ['kfc', 'KFC', 'mancare', '#E4002B', '#fff', 'ital'], ['starbucks', 'Starbucks', 'mancare', '#00704A', '#fff', 'heavy'],
  ['5togo', '5 to go', 'mancare', '#111', '#fff', 'heavy'], ['burgerking', 'Burger King', 'mancare', '#D62300', '#F5EBDC', 'heavy'], ['tedscoffee', 'Ted’s Coffee', 'mancare', '#1F1F1F', '#fff', 'serif'],
  ['cinemacity', 'Cinema City', 'timp', '#F47A00', '#fff', 'heavy'], ['happycinema', 'Happy Cinema', 'timp', '#C8102E', '#fff', 'heavy'], ['cineplexx', 'Cineplexx', 'timp', '#002B5C', '#fff', 'heavy'],
  ['animax', 'Animax', 'animale', '#E2001A', '#fff', 'heavy', 'animax'], ['maxipet', 'Maxi Pet', 'animale', '#0072BC', '#fff', 'heavy'],
  ['flyingblue', 'Flying Blue', 'calatorii', '#0A1E5E', '#fff', 'heavy'], ['milesmore', 'Miles & More', 'calatorii', '#0B2341', '#fff', 'heavy'],
].map(([key, name, cat, bg, fg, st, mark, fmt]) => ({ key, name, cat, bg, fg, st, mark: mark || name, fmt: fmt || '' }));
// shops with a logo file; the colour is the tile behind it when it isn't white
const LOGOS = new Set('bershka mango massimodutti pullbear sinsay stradivarius zara 5togo altex animax annabella auchan bodyshop bricodepot burgerking ca calzedonia carrefour catena ccc cinemacity cineplexx decathlon dedeman deichmann diverta dm dona douglas drmax emag flanco helpnet hervis hm hornbach humanic humanitas ikea intersport intimissimi jumbo jysk kaufland kfc ladoipasi leroymerlin lidl lukoil mcdonalds mega metro milesmore minifarm mobexpert mol newyorker noriel notino officeshoes omv otter peekcloppenburg penny pepco petrom profi reserved rituals rompetrol ropharma selgros sephora smyk socar springfarma starbucks takko tedscoffee tei tezyo waikiki worldclass xxxlutz yvesrocher'.split(' '));
const LOGO_BG = { ikea: '#0058AB', jysk: '#034694', lidl: '#0050AA', metro: '#014171', officeshoes: '#000', penny: '#CD1414' };
const brandOf = k => BRANDS.find(b => b.key === k);

// the supermarkets of the "Oferte" tab; card = what the offer needs
const STORES = [
  { key: 'kaufland', name: 'Kaufland', card: 'Cu Kaufland Card' }, { key: 'lidl', name: 'Lidl', card: 'Cu Lidl Plus' },
  { key: 'penny', name: 'Penny', card: 'Cu PENNY Card' }, { key: 'auchan', name: 'Auchan', card: '' },
  { key: 'mega', name: 'Mega Image', card: 'Cu cardul Connect' }, { key: 'carrefour', name: 'Carrefour', card: '', leaflet: true },
  { key: 'ladoipasi', name: 'La Doi Pași', card: 'Doar prin aplicația LaDoiPași' },
];
const storeOf = k => STORES.find(s => s.key === k);
const OFFER_CATS = [
  ['fructe', 'Fructe și legume', 'apple', '#2EB87A'], ['carne', 'Carne', 'meat', '#EB4240'], ['mezeluri', 'Mezeluri', 'sausage', '#C2571A'], ['peste', 'Pește', 'fish', '#1AA3B8'],
  ['lactate', 'Lactate și ouă', 'milk', '#3478F6'], ['paine', 'Pâine și patiserie', 'bread', '#D98A1F'], ['bacanie', 'Băcănie', 'jar', '#B7791F'], ['dulciuri', 'Dulciuri și gustări', 'chocolate', '#8A5A3C'],
  ['bauturi', 'Băuturi și cafea', 'cup', '#0F8FB3'], ['alcool', 'Vin, bere, spirtoase', 'wine', '#A6324A'], ['congelate', 'Congelate', 'snowflake', '#4A90D9'], ['curatenie', 'Curățenie', 'spray', '#17924F'],
  ['ingrijire', 'Îngrijire', 'soap', '#E84D8A'], ['copii', 'Copii', 'baby', '#F2A51A'], ['animale', 'Animale', 'paw', '#8A6D3B'], ['casa', 'Casă', 'home', '#5F7286'],
];
const offerCat = k => OFFER_CATS.find(c => c[0] === k) || OFFER_CATS[6];
