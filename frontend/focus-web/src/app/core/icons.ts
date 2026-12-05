/** Icon choices and "guess an icon from the title" for habits, lists and templates. */

/** How many icons the collapsed picker shows (one row); "⋯" opens the rest. */
export const COMMON_ICON_COUNT = 9;

// Most used first: the collapsed picker shows the first COMMON_ICON_COUNT.
export const HABIT_ICONS = [
  '✅', '💧', '🚶', '🏋️', '🧘', '📖', '😴', '🦷', '📵',
  '🛏️', '🏃', '🚴', '🏊', '🤸', '🥗', '🍎', '🥦', '🍳', '☕', '🍵', '🍬', '🍺', '🚭', '💊',
  '🧴', '🚿', '🪴', '✍️', '📓', '🧠', '🗣️', '🎸', '🎹', '🎨', '📷', '💻', '📧', '💰', '🧹', '🧺',
  '🐕', '🙏', '❤️', '📞', '🌞', '🌙', '⏰', '🎯',
];

export const LIST_ICONS = [
  '📋', '🛒', '💼', '🏠', '🧹', '🎁', '✈️', '📚', '💡',
  '🎬', '📺', '🎮', '🎵', '🧳', '🛠️', '🍳', '🍽️', '🌱', '💪', '❤️', '👶', '🐾', '🚗', '💰',
  '🏥', '🎓', '🎉', '📦', '🧾', '🗺️', '🏖️', '⭐', '🔖', '🧺', '🗑️', '💊', '💻', '📧', '📅', '🐕',
  '🪴', '🎨', '📖', '✍️', '🏋️', '🚿', '✂️', '💌',
];

export const TASK_ICONS = [
  '⭐', '🛒', '🧹', '🧺', '🍳', '📧', '📞', '💻', '🏋️',
  '🧘', '🚶', '📚', '💌', '🧾', '💰', '📅', '🌱', '🐕', '🚗', '🏠', '🛠️', '🎨', '🎸', '💊',
  '🦷', '✂️', '🎁', '🧳', '✈️', '🗑️', '🚿', '🧠',
];

/**
 * Word stems (German and English, lower case, umlauts written as ä/ö/ü) → icon. A word matches when it starts
 * with a stem, so "einkauf" also covers "Einkaufen" and "Einkaufsliste". Earlier entries win.
 */
const KEYWORDS: [string[], string][] = [
  [['einkauf', 'lebensmittel', 'supermarkt', 'shopping', 'grocer', 'groceries', 'shop'], '🛒'],
  [['pflanze', 'gießen', 'giessen', 'garten', 'blumen', 'plant', 'garden', 'flower', 'water the'], '🪴'],
  [['hund', 'gassi', 'dog', 'walk the dog'], '🐕'],
  [['wasser', 'trinken', 'water', 'drink', 'hydrat'], '💧'],
  [['kaffee', 'coffee', 'espresso'], '☕'],
  [['tee ', 'tea '], '🍵'],
  [['bier', 'alkohol', 'wein', 'beer', 'alcohol', 'wine', 'booze'], '🍺'],
  [['rauchen', 'zigarett', 'smok', 'cigarett', 'nicotin', 'nikotin'], '🚭'],
  [['zucker', 'süß', 'suess', 'schokolade', 'sweets', 'sugar', 'candy', 'chocolate', 'snack'], '🍬'],
  [['handy', 'social media', 'doomscroll', 'scroll', 'instagram', 'tiktok', 'phone', 'screen time', 'bildschirm'], '📵'],
  [['schlaf', 'bett gehen', 'sleep', 'nap ', 'nickerchen'], '😴'],
  [['bett machen', 'make bed', 'bett'], '🛏️'],
  [['zähne', 'zahn', 'zahnseide', 'teeth', 'tooth', 'floss', 'zahnarzt', 'dentist'], '🦷'],
  [['medikament', 'tablette', 'pille', 'vitamin', 'medic', 'pill', 'supplement', 'apotheke', 'pharmacy'], '💊'],
  [['arzt', 'doktor', 'krankenhaus', 'doctor', 'hospital', 'health', 'gesundheit'], '🏥'],
  [['duschen', 'dusche', 'baden', 'shower', 'bath'], '🚿'],
  [['hautpflege', 'creme', 'skincare', 'skin care', 'eincremen'], '🧴'],
  [['meditat', 'achtsam', 'atem', 'mindful', 'breath', 'yoga'], '🧘'],
  [['dehnen', 'stretch', 'mobility', 'beweglich'], '🤸'],
  [['joggen', 'laufen', 'rennen', 'jogging', 'running', 'run ', 'marathon'], '🏃'],
  [['spazier', 'gehen', 'schritte', 'walk', 'steps', 'wander', 'hike', 'hiking'], '🚶'],
  [['fahrrad', 'radfahren', 'rad fahren', 'bike', 'cycling', 'biking'], '🚴'],
  [['schwimm', 'swim'], '🏊'],
  [['sport', 'training', 'workout', 'fitness', 'gym', 'krafttraining', 'gewicht', 'exercise', 'liegestütz', 'push-up', 'pushup'], '🏋️'],
  [['lesen', 'buch', 'bücher', 'read', 'book', 'novel', 'roman'], '📖'],
  [['schreiben', 'tagebuch', 'journal', 'writing', 'write', 'diary'], '✍️'],
  [['notiz', 'notes', 'note '], '📓'],
  [['lernen', 'studium', 'studier', 'uni ', 'schule', 'kurs', 'learn', 'study', 'course', 'school', 'exam', 'prüfung', 'klausur'], '🎓'],
  [['sprache', 'vokabel', 'englisch', 'spanisch', 'französisch', 'duolingo', 'language', 'vocab', 'spanish', 'french', 'german'], '🗣️'],
  [['gitarre', 'guitar'], '🎸'],
  [['klavier', 'piano', 'keyboard'], '🎹'],
  [['musik', 'song', 'playlist', 'music', 'album', 'spotify'], '🎵'],
  [['malen', 'zeichnen', 'kunst', 'paint', 'draw', 'sketch', 'art '], '🎨'],
  [['foto', 'photo', 'kamera', 'camera'], '📷'],
  [['film', 'kino', 'movie', 'cinema', 'watchlist'], '🎬'],
  [['serie', 'netflix', 'tv ', 'fernsehen', 'show'], '📺'],
  [['spiel', 'zocken', 'game', 'gaming', 'playstation', 'xbox', 'switch'], '🎮'],
  [['programmier', 'coden', 'coding', 'code', 'computer', 'laptop', 'software', 'website'], '💻'],
  [['email', 'e-mail', 'mail', 'inbox', 'posteingang'], '📧'],
  [['anruf', 'anrufen', 'telefon', 'call', 'ruf '], '📞'],
  [['brief', 'karte', 'postkarte', 'letter', 'card'], '💌'],
  [['geld', 'finanz', 'budget', 'sparen', 'konto', 'bank', 'money', 'finance', 'saving', 'invest'], '💰'],
  [['rechnung', 'steuer', 'quittung', 'beleg', 'bill ', 'bills', 'invoice', 'tax ', 'taxes', 'receipt'], '🧾'],
  [['termin', 'kalender', 'meeting', 'appointment', 'calendar', 'schedule'], '📅'],
  [['putzen', 'aufräumen', 'sauber', 'staubsaug', 'wischen', 'clean', 'tidy', 'vacuum', 'haushalt', 'chores'], '🧹'],
  [['wäsche', 'waschen', 'bügeln', 'laundry', 'washing', 'ironing'], '🧺'],
  [['müll', 'abfall', 'trash', 'garbage', 'rubbish', 'recycl'], '🗑️'],
  [['kochen', 'rezept', 'backen', 'cook', 'recipe', 'baking', 'bake', 'meal prep', 'mahlzeit'], '🍳'],
  [['essen', 'restaurant', 'dinner', 'lunch', 'abendessen', 'mittagessen', 'frühstück', 'breakfast', 'food'], '🍽️'],
  [['gemüse', 'salat', 'gesund essen', 'vegetable', 'veggie', 'salad', 'healthy eating'], '🥗'],
  [['obst', 'frucht', 'fruit', 'apfel', 'apple'], '🍎'],
  [['katze', 'haustier', 'tierarzt', 'cat ', 'pet ', 'pets', 'vet '], '🐾'],
  [['baby', 'kind ', 'kinder', 'kid', 'child'], '👶'],
  [['auto ', 'autos', 'tanken', 'werkstatt', 'car ', 'fuel', 'garage'], '🚗'],
  [['reise', 'urlaub', 'flug', 'travel', 'trip', 'vacation', 'holiday', 'flight'], '✈️'],
  [['packen', 'koffer', 'packing', 'luggage', 'suitcase'], '🧳'],
  [['strand', 'beach', 'meer', 'sea '], '🏖️'],
  [['geschenk', 'geburtstag', 'gift', 'present', 'birthday', 'weihnacht', 'christmas', 'wunschliste', 'wishlist'], '🎁'],
  [['party', 'feier', 'fest', 'celebrat', 'event'], '🎉'],
  [['reparier', 'werkzeug', 'heimwerk', 'repair', 'fix ', 'diy', 'tool'], '🛠️'],
  [['wohnung', 'haus', 'zuhause', 'umzug', 'home', 'house', 'apartment', 'moving'], '🏠'],
  [['paket', 'versand', 'package', 'parcel', 'shipping'], '📦'],
  [['arbeit', 'büro', 'projekt', 'job', 'work', 'office', 'project', 'business'], '💼'],
  [['idee', 'ideen', 'idea', 'brainstorm'], '💡'],
  [['friseur', 'haare', 'haircut', 'hair'], '✂️'],
  [['beten', 'gebet', 'dankbar', 'pray', 'gratitude', 'grateful'], '🙏'],
  [['familie', 'freunde', 'partner', 'liebe', 'family', 'friends', 'love', 'date '], '❤️'],
  [['morgen', 'aufstehen', 'morning', 'wake', 'sunrise', 'sonne'], '🌞'],
  [['abend', 'evening', 'night', 'nacht'], '🌙'],
  [['ziel', 'goal', 'fokus', 'focus'], '🎯'],
  [['denken', 'brain', 'gehirn', 'think', 'puzzle', 'rätsel'], '🧠'],
  [['landkarte', 'orte ', 'places', 'map '], '🗺️'],
];

/** Lower case, ß → ss, and "ae/oe/ue" spellings folded to umlauts so "Gemuese" matches "gemüse". */
function normalize(text: string): string {
  return ` ${text.toLowerCase().replace(/ß/g, 'ss').replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/ue/g, 'ü')} `;
}

const PREPARED = KEYWORDS.map(([stems, icon]) => [stems.map((s) => normalize(s).trim() + (s.endsWith(' ') ? ' ' : '')), icon] as const);

/**
 * The picker's buttons. Collapsed: one row of the most used icons. Any of `extra` not shown otherwise, such as the
 * icon guessed from the title (kept even after another one is picked) or the selected one, goes up front, taking
 * the place of the last common ones so the row stays one row.
 */
export function iconChoices(icons: readonly string[], expanded: boolean, ...extra: (string | null)[]): readonly string[] {
  const wanted = [...new Set(extra.filter((i): i is string => !!i))];
  if (expanded) {
    const missing = wanted.filter((i) => !icons.includes(i));
    return missing.length ? [...missing, ...icons] : icons;
  }
  const common = icons.slice(0, COMMON_ICON_COUNT);
  const missing = wanted.filter((i) => !common.includes(i));
  return [...missing, ...common.slice(0, Math.max(0, COMMON_ICON_COUNT - missing.length))];
}

/**
 * Guesses an icon from what's typed ("Einkaufen" → 🛒, "Read 20 pages" → 📖), or null. Stems match at the start
 * of a word; a stem written with a trailing space (e.g. "tea ") must be the whole word.
 */
export function suggestIcon(title: string): string | null {
  const text = normalize(title).replace(/[^\p{L}\p{N}\- ]/gu, ' ');
  if (!text.trim()) return null;
  for (const [stems, icon] of PREPARED) {
    if (stems.some((stem) => text.includes(' ' + stem))) return icon;
  }
  return null;
}
