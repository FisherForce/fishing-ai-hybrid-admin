# Fishing AI — Hybride avec Admin

## Description
Prototype hybride : recommandations par règles, enrichissement OpenAI optionnel, et interface admin pour gérer sponsors.

## Installation
1. Dézippe le projet.
2. `cd fishing-ai-hybrid-admin`
3. `npm install`
4. Crée un fichier `.env` basé sur `.env.example` et renseigne `OPENAI_API_KEY` (si utilisé) et `ADMIN_PASSWORD`.
5. `npm start`
6. Ouvre `http://localhost:3000` et `http://localhost:3000/admin` pour l'admin.

## Admin
- L'admin utilise le header `x-admin-key` pour s'authentifier. Mets la valeur `ADMIN_PASSWORD` dans `.env`.
- Endpoints : GET /api/sponsors, POST /api/sponsors, DELETE /api/sponsors/:brand
