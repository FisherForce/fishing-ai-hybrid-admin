require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const bodyParser = require('body-parser');
const cors = require('cors');
const { enrichWithOpenAI } = require('./openai');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_PASSWORD || 'admin123';

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const SPONSORS_FILE = path.join(__dirname, 'sponsors.json');

function loadSponsors() {
  try {
    const data = fs.readFileSync(SPONSORS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    console.warn('Could not load sponsors.json, returning empty list.');
    return [];
  }
}

function saveSponsors(list) {
  try {
    fs.writeFileSync(SPONSORS_FILE, JSON.stringify(list, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error('Failed to save sponsors.json', e);
    return false;
  }
}

// Rules-based logic (same as before)
function suggestTimes(dateTime, pressure) {
  const result = [];
  try {
    const dt = dateTime ? new Date(dateTime) : new Date();
    const hour = dt.getHours();
    if (hour >= 5 && hour <= 9) result.push('Aube (5:00–9:00)');
    if ((hour >= 17 && hour <= 21) || result.length === 0) result.push('Soirée (17:00–21:00)');
    if (pressure === 'low') result.push('Milieu de journée envisageable si peu de monde');
  } catch (e) {
    result.push('Heures compatibles: Aube et Soirée (selon météo)');
  }
  return result;
}

function suggestLures(species, structure, conditions) {
  const list = [];
  if (species.includes('brochet') || species.includes('sandre')) {
    list.push('Leurres nageurs profilés (medium-large)');
    if (structure.includes('herbiers')) list.push('Spinnerbaits / leurres à armature pour éviter les accros');
    if (conditions.includes('clair')) list.push('Leurres naturels, vibrations légères');
  }
  if (species.includes('perche')) {
    list.push('Jigs et petits leurres souples (3–7 cm)');
    list.push('Poissons-nageurs légers en bordure');
  }
  if (species.includes('carpe')) {
    list.push('Montages coulissants, graines et bouillettes (approche calme)');
  }
  if (list.length === 0) {
    list.push('Variété: leurres souples, poissons-nageurs légers, cuillères selon profondeur');
  }
  return list;
}

function suggestAnimations(lureCategories) {
  const out = [];
  lureCategories.forEach(l => {
    if (l.includes('nageurs')) out.push('Récupération régulière avec pauses (stop-and-go)');
    if (l.includes('souples')) out.push('Twitchs courts puis laisser retomber');
    if (l.includes('Spinnerbaits') || l.includes('cuillères')) out.push('Récupération rapide en crête pour provoquer la réaction');
    if (l.includes('Montages')) out.push('Patience: poser, laisser travailler les appâts, petits rappels réguliers');
  });
  return Array.from(new Set(out));
}

function suggestColors(conditions) {
  const out = [];
  if (conditions.includes('clair') || conditions.includes('ensoleillé')) out.push('Teintes naturelles : perche, blanc cassé, vert olive');
  if (conditions.includes('pluie') || conditions.includes('trouble')) out.push('Contrastes forts : orange, chartreuse, noir/blanc');
  if (out.length === 0) out.push("Start: naturel, puis tester couleurs contrastées en cas d'inefficacité");
  return out;
}

// Advice endpoint with optional OpenAI enrichment
app.post('/api/advice', async (req, res) => {
  try {
    const input = req.body || {};
    const allowSponsors = !!input.allowSponsors;

    const species = (input.targetSpecies || '').toLowerCase();
    const structure = (input.structure || '').toLowerCase();
    const pressure = input.pressure || 'medium';
    const conditions = (input.conditions || '').toLowerCase();

    const times = suggestTimes(input.dateTime, pressure);
    const lureCategories = suggestLures(species, structure, conditions);
    const animations = suggestAnimations(lureCategories);
    const colors = suggestColors(conditions);

    let sponsorMatches = [];
    if (allowSponsors) {
      const sponsors = loadSponsors();
      sponsorMatches = sponsors.filter(s => s.species && s.species.map(x => x.toLowerCase()).includes(species))
        .map(s => ({ brand: s.brand, models: s.models }));
    }

    const baseAdvice = { times, lureCategories, animations, colors, sponsorMatches };

    let adviceText = '';
    if (process.env.OPENAI_API_KEY) {
      try {
        adviceText = await enrichWithOpenAI(input, baseAdvice);
      } catch (e) {
        console.error('OpenAI enrichment failed:', e.message);
        adviceText = localFormatAdvice(input, baseAdvice);
      }
    } else {
      adviceText = localFormatAdvice(input, baseAdvice);
    }

    res.json({ ...baseAdvice, adviceText });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Admin endpoints for sponsors CRUD (protected by x-admin-key header)
function checkAdmin(req, res) {
  const key = req.headers['x-admin-key'];
  if (!key || key !== ADMIN_KEY) {
    res.status(403).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

app.get('/api/sponsors', (req, res) => {
  if (!checkAdmin(req, res)) return;
  const sponsors = loadSponsors();
  res.json(sponsors);
});

app.post('/api/sponsors', (req, res) => {
  if (!checkAdmin(req, res)) return;
  const sponsors = loadSponsors();
  const item = req.body;
  if (!item || !item.brand) return res.status(400).json({ error: 'Missing sponsor.brand' });
  sponsors.push(item);
  const ok = saveSponsors(sponsors);
  if (!ok) return res.status(500).json({ error: 'Failed to save' });
  res.json({ success: true });
});

app.delete('/api/sponsors/:brand', (req, res) => {
  if (!checkAdmin(req, res)) return;
  const brand = req.params.brand;
  let sponsors = loadSponsors();
  sponsors = sponsors.filter(s => s.brand !== brand);
  const ok = saveSponsors(sponsors);
  if (!ok) return res.status(500).json({ error: 'Failed to save' });
  res.json({ success: true });
});

function localFormatAdvice(input, advice) {
  const lines = [];
  const spot = input.spotName ? `Sur le spot "${input.spotName}",` : 'Sur ce spot,';
  lines.push(`${spot} pour cibler ${input.targetSpecies || 'l\'espèce ciblée'}:`);
  lines.push(`Heures conseillées: ${advice.times.join(' / ')}.`);
  lines.push(`Leurres recommandés: ${advice.lureCategories.join(', ')}.`);
  lines.push(`Animations: ${advice.animations.join(', ')}.`);
  lines.push(`Couleurs conseillées: ${advice.colors.join(', ')}.`);
  if (advice.sponsorMatches?.length) {
    lines.push(`Références sponsorisées disponibles: ${advice.sponsorMatches.map(s=>s.brand + ' (' + s.models.join('/') + ')').join(', ')}.`);
  }
  lines.push('Bonne pêche !');
  return lines.join(' ');
}

// Serve admin UI as part of public
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Fishing AI hybrid-admin backend listening on port ${PORT}`);
});
