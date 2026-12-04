// GET /api/names/ideas -> { names: [3 free made-up usernames] } for "Pick a name for me" (services/name-ideas.js).
// No session needed (the sign-up form is for people without an account); 30 a minute per address.
import { Router } from 'express';
import { rateLimit } from '../services/ratelimit.js';
import { nameIdeas } from '../services/name-ideas.js';

export const router = Router();
router.get('/api/names/ideas', rateLimit('name-ideas', 30, 60e3), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ names: await nameIdeas(3) });
});
